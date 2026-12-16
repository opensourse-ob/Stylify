import { classifyOpenAIError } from "./openaiErrorDiagnostics";
import { randomUUID } from "node:crypto";

export const generationFailureResponse = {
  error: "Avatar generation failed. Create a new generation to try again.",
};

export type GenerationStage =
  | "request_received" | "database_generation_lookup" | "database_processing_started"
  | "reference_photo_resolving" | "reference_photo_resolved" | "reference_image_preparing"
  | "openai_request_started" | "openai_response_received" | "image_decoding"
  | "image_decoded" | "png_persisting" | "png_persisted"
  | "ready_transaction_started" | "generation_completed" | "generation_failed";

// Never forward arbitrary exception text, stack, request, response, or file paths.
// Fixed summaries retain useful classification without trying to redact unknown payloads.
export function classifyGenerationError(error: unknown) {
  const value = error as { name?: unknown; code?: unknown } | null;
  const names = new Set(["Error", "TypeError", "RangeError", "APIError", "APIConnectionError",
    "APIConnectionTimeoutError", "RateLimitError", "AuthenticationError", "BadRequestError",
    "InternalServerError", "PermissionDeniedError", "NotFoundError", "UnprocessableEntityError"]);
  const codes = new Set(["XX000", "EMAXCONNSESSION", "EADDRNOTAVAIL", "ECONNRESET",
    "ECONNREFUSED", "ETIMEDOUT", "ENOTFOUND", "ENOENT", "EACCES", "ENOSPC",
    "ENOTDIR", "EISDIR", "23505", "08006", "53300", "57014", "rate_limit_exceeded",
    "insufficient_quota", "invalid_api_key", "content_policy_violation"]);
  const errorClass = typeof value?.name === "string" && names.has(value.name) ? value.name : "UnknownError";
  const errorCode = typeof value?.code === "string" && codes.has(value.code) ? value.code : null;
  return { errorClass, errorCode, errorMessage: errorCode
    ? `Generation operation failed (${errorCode}).` : `Generation operation failed (${errorClass}).` };
}

export function createGenerationDiagnostics(
  generationId: number | null,
  emit: (record: Record<string, unknown>) => void = (record) => console.info(JSON.stringify(record)),
) {
  const correlationId = randomUUID();
  const started = performance.now();
  let stage: GenerationStage = "request_received";
  let stageStarted = started;
  let failed = false;
  function write(fields: Record<string, unknown>) {
    // Observability must never alter generation or cleanup behavior, even if a sink fails.
    try { emit({ generationId, correlationId, timestamp: new Date().toISOString(),
      durationMs: performance.now() - started, ...fields }); } catch { /* diagnostic sink only */ }
  }
  return {
    stage(next: GenerationStage) {
      const previousStageDurationMs = performance.now() - stageStarted;
      stage = next; stageStarted = performance.now();
      write({ stage, previousStageDurationMs });
    },
    fail(error: unknown) {
      if (failed) return;
      failed = true;
      write({ stage: "generation_failed", failedStage: stage,
        stageDurationMs: performance.now() - stageStarted, ...classifyGenerationError(error),
        ...(stage === "openai_request_started" ? classifyOpenAIError(error) : {}) });
    },
    cleanupFailure(operation: "png_cleanup" | "mark_failed", error: unknown) {
      write({ stage: "generation_failed", failedStage: operation, secondaryFailure: true,
        ...classifyGenerationError(error) });
    },
  };
}
export type GenerationDiagnostics = ReturnType<typeof createGenerationDiagnostics>;
