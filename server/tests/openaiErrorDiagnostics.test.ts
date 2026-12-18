import test from "node:test";
import assert from "node:assert/strict";
import { APIError, APIConnectionError } from "openai/core/error";
import { classifyOpenAIError } from "../services/openaiErrorDiagnostics";
import { createGenerationDiagnostics, generationFailureResponse } from "../services/avatarGenerationDiagnostics";

function sdkError(status: number, code: string, type: string, headers: Record<string, string> = {}) {
  return APIError.generate(status, { error: { code, type, message: "SYNTHETIC_PRIVATE_MESSAGE" } }, undefined, new Headers(headers));
}

test("SDK authentication subclass is retained even when name is Error", () => {
  const error = sdkError(401, "invalid_api_key", "invalid_request_error");
  const value = classifyOpenAIError(error);
  assert.equal(value.sdkErrorClass, "AuthenticationError");
  assert.equal(value.httpStatus, 401);
  assert.equal(value.providerErrorCode, "invalid_api_key");
  assert.equal(value.openaiClassification, "OPENAI_AUTHENTICATION_ERROR");
});

test("rate limit retains safe delay and status without arbitrary header values", () => {
  const error = sdkError(429, "rate_limit_exceeded", "rate_limit_error", { "retry-after": "12.5" });
  assert.equal(classifyOpenAIError(error).retryAfterSeconds, 12.5);
  assert.equal(classifyOpenAIError(error).openaiClassification, "OPENAI_RATE_LIMIT_ERROR");
  assert.equal(classifyOpenAIError(error).httpStatus, 429);
  error.headers?.set("retry-after", "SYNTHETIC_PRIVATE_HEADER");
  assert.equal(classifyOpenAIError(error).retryAfterSeconds, null);
  error.headers?.set("retry-after-ms", "1500");
  assert.equal(classifyOpenAIError(error).retryAfterSeconds, 1.5);
});

test("request ID is preserved from SDK metadata or the selected header only", () => {
  const error = sdkError(500, "unknown", "server_error", { "x-request-id": "req_fixture_123", authorization: "SYNTHETIC_PRIVATE_AUTH", "set-cookie": "SYNTHETIC_PRIVATE_COOKIE" });
  assert.equal(classifyOpenAIError(error).providerRequestId, "req_fixture_123");
  assert.equal(classifyOpenAIError(error).openaiClassification, "OPENAI_SERVER_ERROR");
  const fallback = sdkError(500, "unknown", "server_error");
  fallback.headers?.set("x-request-id", "req_header_fallback");
  assert.equal(classifyOpenAIError(fallback).providerRequestId, "req_header_fallback");
});

test("transport cause is allowlisted and classified without message or stack", () => {
  const error = new APIConnectionError({ cause: Object.assign(new Error("SYNTHETIC_PRIVATE_URL"), { code: "ECONNRESET" }) });
  const value = classifyOpenAIError(error);
  assert.equal(value.sdkErrorClass, "APIConnectionError");
  assert.equal(value.networkErrorCode, "ECONNRESET");
  assert.equal(value.openaiClassification, "OPENAI_NETWORK_ERROR");
});

test("logs omit arbitrary bodies, messages, stacks, headers and unrecognized codes", () => {
  const records: Record<string, unknown>[] = [];
  const error = sdkError(400, "SYNTHETIC_PRIVATE_CODE", "SYNTHETIC_PRIVATE_TYPE", { "x-request-id": "Bearer SYNTHETIC_PRIVATE_TOKEN" });
  error.stack = "SYNTHETIC_PRIVATE_STACK";
  const diagnostics = createGenerationDiagnostics(101, r => records.push(r));
  diagnostics.stage("openai_request_started"); diagnostics.fail(error);
  const output = JSON.stringify(records);
  assert.ok(!output.includes("SYNTHETIC_PRIVATE"));
  assert.equal(records[records.length - 1]?.openaiClassification, "OPENAI_INVALID_REQUEST_ERROR");
  assert.equal(new Set(records.map(r => r.correlationId)).size, 1);
  assert.equal(classifyOpenAIError(sdkError(400, "content_policy_violation", "invalid_request_error")).openaiClassification, "OPENAI_CONTENT_POLICY_ERROR");
  assert.equal(classifyOpenAIError(new Error("private")).openaiClassification, "OPENAI_UNKNOWN_ERROR");
});

test("public response remains generic and contains no diagnostic metadata", () => {
  assert.deepEqual(generationFailureResponse, { error: "Avatar generation failed. Create a new generation to try again." });
});


test("allowlisted parameter names are preserved without changing classification", () => {
  for (const param of ["model", "image", "prompt", "size", "quality", "background",
    "output_format", "input_fidelity", "mask", "n", "response_format", "compression",
    "output_compression", "moderation", "stream", "partial_images", "user"]) {
    const error = APIError.generate(400, { error: { code: "invalid_value", param,
      type: "invalid_request_error", message: "SYNTHETIC_PRIVATE_MESSAGE" } }, undefined, new Headers());
    const result = classifyOpenAIError(error);
    assert.equal(result.providerErrorParam, param);
    assert.equal(result.openaiClassification, "OPENAI_INVALID_REQUEST_ERROR");
    assert.equal(result.providerErrorCode, "invalid_value");
  }
});

test("missing, unknown and secret parameter values are null and never emitted", () => {
  for (const param of [undefined, null, "unknown_field", "image[0]", "SYNTHETIC_PRIVATE_SECRET", { value: "SYNTHETIC_PRIVATE_SECRET" }]) {
    const error = APIError.generate(400, { error: { code: "invalid_value", param,
      message: "SYNTHETIC_PRIVATE_MESSAGE" } }, undefined, new Headers());
    error.stack = "SYNTHETIC_PRIVATE_STACK";
    const records: Record<string, unknown>[] = [];
    const diagnostics = createGenerationDiagnostics(101, record => records.push(record));
    diagnostics.stage("openai_request_started"); diagnostics.fail(error);
    assert.equal(records[records.length - 1]?.providerErrorParam, null);
    assert.equal(records[records.length - 1]?.openaiClassification, "OPENAI_INVALID_REQUEST_ERROR");
    assert.ok(!JSON.stringify(records).includes("SYNTHETIC_PRIVATE"));
    assert.ok(!JSON.stringify(records).includes("unknown_field"));
  }
});
