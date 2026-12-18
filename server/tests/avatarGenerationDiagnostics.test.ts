import path from "node:path";
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createGenerationDiagnostics, classifyGenerationError, generationFailureResponse } from "../services/avatarGenerationDiagnostics";
import { runAvatarGenerationAttempt } from "../services/avatarGenerationLifecycle";

function fixture() {
  const records: Record<string, unknown>[] = [];
  const diagnostics = createGenerationDiagnostics(101, record => records.push(record));
  const dependencies = {
    async find() { return { id: 101, status: "pending" as const }; },
    async claim() { return { id: 101, status: "processing" as const }; },
    async getSourceImagePath() { return "/private/reference.png"; },
    async generate(input: { diagnostics?: typeof diagnostics }) {
      assert.equal(input.diagnostics, diagnostics);
      diagnostics.stage("openai_request_started");
      diagnostics.stage("openai_response_received");
      diagnostics.stage("image_decoded");
      diagnostics.stage("png_persisted");
      return { imageUrl: "/generated/image.png", outputPath: "/private/image.png", skinToneHex: null };
    },
    async persistReady() { return { id: 101, status: "ready" as const }; },
    async markFailed() {},
    async removeGeneratedFile() {},
  };
  return { records, diagnostics, dependencies };
}

test("correlation context propagates across lifecycle and generator", async () => {
  const { records, diagnostics, dependencies } = fixture();
  diagnostics.stage("request_received");
  assert.equal((await runAvatarGenerationAttempt(101, "owner", "pear", dependencies, diagnostics)).kind, "ready");
  assert.equal(new Set(records.map(r => r.correlationId)).size, 1);
  assert.ok(records.every(r => r.generationId === 101 && Number.isFinite(r.durationMs) && typeof r.timestamp === "string"));
  assert.equal(records[records.length - 1]?.stage, "generation_completed");
});

test("stage-specific failures preserve original cause and cleanup behavior", async () => {
  for (const stage of ["reference_photo_resolving", "openai_request_started", "png_persisting", "ready_transaction_started"] as const) {
    const { records, diagnostics, dependencies } = fixture();
    const original = Object.assign(new Error("SYNTHETIC_PRIVATE_PAYLOAD"), { code: "XX000" });
    const fail = async () => { diagnostics.stage(stage); throw original; };
    if (stage === "reference_photo_resolving") dependencies.getSourceImagePath = fail;
    else if (stage === "ready_transaction_started") dependencies.persistReady = fail;
    else dependencies.generate = fail;
    dependencies.markFailed = async () => { throw new Error("private cleanup details"); };
    await assert.rejects(runAvatarGenerationAttempt(101, "owner", "pear", dependencies, diagnostics), e => e === original);
    diagnostics.fail(original);
    const failures = records.filter(r => r.stage === "generation_failed" && !r.secondaryFailure);
    assert.equal(failures.length, 1);
    assert.equal(failures[0].failedStage, stage);
    assert.equal(failures[0].errorCode, "XX000");
    assert.ok(records.some(r => r.secondaryFailure && r.failedStage === "mark_failed"));
    assert.ok(!JSON.stringify(records).includes("SYNTHETIC_PRIVATE_PAYLOAD"));
  }
});

test("database lookup failure is logged by controller context without mutations", async () => {
  const { records, diagnostics, dependencies } = fixture();
  let mutations = 0;
  const original = Object.assign(new Error("private URL"), { code: "EMAXCONNSESSION" });
  dependencies.find = async () => { throw original; };
  dependencies.markFailed = async () => { mutations++; };
  await assert.rejects(runAvatarGenerationAttempt(101, "owner", "pear", dependencies, diagnostics), e => { diagnostics.fail(e); return e === original; });
  assert.equal(mutations, 0);
  assert.equal(records[records.length - 1]?.failedStage, "database_generation_lookup");
  assert.equal(records[records.length - 1]?.errorCode, "EMAXCONNSESSION");
});

test("safe classification excludes arbitrary messages, payloads and secrets", () => {
  const secret = "SYNTHETIC_PRIVATE_SENTINEL";
  const original = Object.assign(new Error(secret), { name: "APIConnectionError", code: "ECONNRESET", authorization: secret, response: { body: secret }, stack: secret });
  assert.deepEqual(classifyGenerationError(original), { errorClass: "APIConnectionError", errorCode: "ECONNRESET", errorMessage: "Generation operation failed (ECONNRESET)." });
  const { records, diagnostics } = fixture(); diagnostics.fail(original);
  assert.ok(!JSON.stringify(records).includes(secret));
  assert.equal(classifyGenerationError({ name: secret, code: secret }).errorCode, null);
  assert.equal(classifyGenerationError({ name: secret }).errorClass, "UnknownError");
  const brokenSink = createGenerationDiagnostics(101, () => { throw original; });
  assert.doesNotThrow(() => { brokenSink.stage("request_received"); brokenSink.fail(original); });
});

test("controller response uses client error field and logs original classification first", () => {
  assert.deepEqual(Object.keys(generationFailureResponse), ["error"]);
  const controller = readFileSync(path.resolve(__dirname, "../controllers/avatarGenerationController.ts"), "utf8");
  const client = readFileSync(path.resolve(__dirname, "../../client/src/api/client.ts"), "utf8");
  const handler = controller.slice(controller.indexOf("avatarGenerationController.generateAvatarFromPhoto ="), controller.indexOf("avatarGenerationController.getAvatarById ="));
  assert.ok(handler.includes("message: generationFailureResponse"));
  assert.ok(handler.includes("diagnostics.fail(error)"));
  assert.ok(client.includes("errorData?.error"));
});
