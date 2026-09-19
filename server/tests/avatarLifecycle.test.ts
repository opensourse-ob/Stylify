import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import type { NextFunction, Request, Response } from "express";
import { runAvatarGenerationAttempt } from "../services/avatarGenerationLifecycle";
import { removeFileWithinDirectory, removeManagedFile } from "../services/managedFile";
import { createAvatarPhotoUploadHandler } from "../controllers/avatarPhotoUploadHandler";

const USER_ID = "33333333-3333-4333-8333-333333333333";

function generation(status: "pending" | "processing" | "ready" | "failed") {
  return { id: 7, status, image_url: status === "ready" ? "/generated-avatars/avatar-7.png" : null };
}

function lifecycleHarness(initialStatus: "pending" | "processing" | "ready" | "failed") {
  let current = generation(initialStatus);
  let openAiCalls = 0;
  let removed = 0;
  const dependencies = {
    async find() { return { ...current }; },
    async claim() {
      if (current.status !== "pending") return null;
      current = generation("processing");
      return { ...current };
    },
    async getSourceImagePath() { return "/managed/reference.png"; },
    async generate() {
      openAiCalls += 1;
      return {
        imageUrl: "/generated-avatars/avatar-7.png",
        outputPath: "/managed/avatar-7.png",
        skinToneHex: null,
      };
    },
    async persistReady() {
      current = generation("ready");
      return { ...current };
    },
    async markFailed() { current = generation("failed"); },
    async removeGeneratedFile() { removed += 1; },
  };
  return {
    dependencies,
    get openAiCalls() { return openAiCalls; },
    get removed() { return removed; },
  };
}

test("two concurrent generation requests cause exactly one OpenAI call", async () => {
  const harness = lifecycleHarness("pending");
  const results = await Promise.all([
    runAvatarGenerationAttempt(7, USER_ID, "rectangle", harness.dependencies),
    runAvatarGenerationAttempt(7, USER_ID, "rectangle", harness.dependencies),
  ]);
  assert.equal(harness.openAiCalls, 1);
  assert.deepEqual(results.map((result) => result.kind).sort(), ["processing", "ready"]);
});

test("replaying ready, processing, and failed generations never calls OpenAI", async () => {
  for (const status of ["ready", "processing", "failed"] as const) {
    const harness = lifecycleHarness(status);
    const result = await runAvatarGenerationAttempt(7, USER_ID, "rectangle", harness.dependencies);
    assert.equal(result.kind, status);
    assert.equal(harness.openAiCalls, 0);
  }
});

test("repeated calls to one generation ID cannot create extra paid attempts", async () => {
  const harness = lifecycleHarness("pending");
  await runAvatarGenerationAttempt(7, USER_ID, "rectangle", harness.dependencies);
  await runAvatarGenerationAttempt(7, USER_ID, "rectangle", harness.dependencies);
  await runAvatarGenerationAttempt(7, USER_ID, "rectangle", harness.dependencies);
  assert.equal(harness.openAiCalls, 1);
});

test("persistence failure removes the newly generated file and marks the row failed", async () => {
  const harness = lifecycleHarness("pending");
  harness.dependencies.persistReady = async () => { throw new Error("database unavailable"); };
  await assert.rejects(
    runAvatarGenerationAttempt(7, USER_ID, "rectangle", harness.dependencies),
    /database unavailable/
  );
  assert.equal(harness.openAiCalls, 1);
  assert.equal(harness.removed, 1);
  const replay = await runAvatarGenerationAttempt(7, USER_ID, "rectangle", harness.dependencies);
  assert.equal(replay.kind, "failed");
  assert.equal(harness.openAiCalls, 1);
});

function responseRecorder() {
  const result = { statusCode: 200, body: undefined as unknown };
  const response = {
    status(code: number) { result.statusCode = code; return this; },
    json(body: unknown) { result.body = body; return this; },
  } as unknown as Response;
  return { response, result };
}

test("failed profile update removes the newly uploaded file", async () => {
  const removed: string[] = [];
  const database = {
    async query(text: string) {
      if (text.includes("SELECT reference_photo_url")) {
        return { rows: [{ reference_photo_url: null }] };
      }
      if (text.includes("UPDATE profiles")) throw new Error("update failed");
      return { rows: [] };
    },
  };
  const handler = createAvatarPhotoUploadHandler(database, {
    async removeNewFile(filePath) { removed.push(filePath); },
  });
  const { response } = responseRecorder();
  let nextError: unknown;
  await handler(
    { authUserId: USER_ID, file: { filename: "new.png", path: "/uploads/new.png" } } as Request,
    response,
    ((error: unknown) => { nextError = error; }) as NextFunction
  );
  assert.deepEqual(removed, ["/uploads/new.png"]);
  assert.ok(nextError);
});

test("successful photo replacement removes the previous managed photo", async () => {
  const oldFiles: string[] = [];
  const database = {
    async query(text: string) {
      if (text.includes("SELECT reference_photo_url")) {
        return { rows: [{ reference_photo_url: "/uploads/old.png" }] };
      }
      if (text.includes("UPDATE profiles")) return { rows: [{ id: USER_ID }] };
      return { rows: [] };
    },
  };
  const handler = createAvatarPhotoUploadHandler(database, {
    async removeOldFile(storedPath) { oldFiles.push(storedPath); },
  });
  const { response, result } = responseRecorder();
  await handler(
    { authUserId: USER_ID, file: { filename: "new.png", path: "/uploads/new.png" } } as Request,
    response,
    (() => {}) as NextFunction
  );
  assert.equal(result.statusCode, 201);
  assert.deepEqual(oldFiles, ["/uploads/old.png"]);
});

test("unsafe or external paths are never deleted", async () => {
  const deleted: string[] = [];
  const root = path.resolve("/managed/uploads");
  const unlink = async (filePath: string) => { deleted.push(filePath); };
  assert.equal(await removeManagedFile("/etc/passwd", root, "/uploads", unlink), false);
  assert.equal(await removeManagedFile("/uploads/../../etc/passwd", root, "/uploads", unlink), false);
  assert.equal(await removeFileWithinDirectory("/tmp/external.png", root, unlink), false);
  assert.deepEqual(deleted, []);
});
