import { APIError, APIConnectionError } from "openai/core/error";

const sdkClasses = new Set(["APIError", "APIConnectionError", "APIConnectionTimeoutError",
  "APIUserAbortError", "BadRequestError", "AuthenticationError", "PermissionDeniedError",
  "NotFoundError", "ConflictError", "UnprocessableEntityError", "RateLimitError", "InternalServerError"]);
const providerTypes = new Set(["invalid_request_error", "authentication_error", "permission_error",
  "rate_limit_error", "server_error", "insufficient_quota", "billing_error"]);
const providerCodes = new Set(["invalid_api_key", "insufficient_quota", "rate_limit_exceeded",
  "content_policy_violation", "moderation_blocked", "invalid_request", "invalid_value",
  "model_not_found", "billing_hard_limit_reached", "organization_deactivated", "account_deactivated"]);
const requestFields = new Set(["model", "image", "prompt", "size", "quality", "background",
  "output_format", "input_fidelity", "mask", "n", "response_format", "compression",
  "output_compression", "moderation", "stream", "partial_images", "user"]);
const networkCodes = new Set(["ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "ENOTFOUND",
  "EAI_AGAIN", "EADDRNOTAVAIL", "EPIPE", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_HEADERS_TIMEOUT",
  "CERT_HAS_EXPIRED", "UNABLE_TO_VERIFY_LEAF_SIGNATURE", "DEPTH_ZERO_SELF_SIGNED_CERT"]);

// Only explicitly selected metadata is returned. Never inspect message, stack, body,
// request payload, authorization, or arbitrary headers. Unknown values become null.
export function classifyOpenAIError(error: unknown) {
  const sdk = error instanceof APIError ? error : null;
  const constructorName = sdk?.constructor.name;
  const sdkErrorClass = constructorName && sdkClasses.has(constructorName) ? constructorName : null;
  const httpStatus = typeof sdk?.status === "number" && Number.isInteger(sdk.status)
    && sdk.status >= 100 && sdk.status <= 599 ? sdk.status : null;
  const providerErrorType = typeof sdk?.type === "string" && providerTypes.has(sdk.type) ? sdk.type : null;
  const providerErrorCode = typeof sdk?.code === "string" && providerCodes.has(sdk.code) ? sdk.code : null;
  const providerErrorParam = typeof sdk?.param === "string" && requestFields.has(sdk.param) ? sdk.param : null;
  const id = sdk?.requestID ?? sdk?.headers?.get("x-request-id");
  const providerRequestId = typeof id === "string" && /^req_[A-Za-z0-9_-]{1,128}$/.test(id) ? id : null;
  // Numeric delay only; no untrusted header text or date strings enter logs.
  const retry = sdk?.headers?.get("retry-after");
  const milliseconds = sdk?.headers?.get("retry-after-ms");
  function delay(value: string | null | undefined, divisor: number) {
    if (!value || !/^\d+(?:\.\d+)?$/.test(value)) return null;
    const seconds = Number(value) / divisor;
    return Number.isFinite(seconds) && seconds >= 0 && seconds <= 86400 ? seconds : null;
  }
  const retryAfterSeconds = delay(retry, 1) ?? delay(milliseconds, 1000);
  let networkErrorCode: string | null = null;
  let cause: unknown = error;
  // Node/undici errors may be nested under the SDK transport error's cause.
  for (let depth = 0; depth < 4 && cause && typeof cause === "object"; depth++) {
    const item = cause as { code?: unknown; cause?: unknown };
    if (typeof item.code === "string" && networkCodes.has(item.code)) {
      networkErrorCode = item.code; break;
    }
    cause = item.cause;
  }
  let openaiClassification = "OPENAI_UNKNOWN_ERROR";
  if (providerErrorCode === "content_policy_violation" || providerErrorCode === "moderation_blocked")
    openaiClassification = "OPENAI_CONTENT_POLICY_ERROR";
  else if (httpStatus === 401 || httpStatus === 403) openaiClassification = "OPENAI_AUTHENTICATION_ERROR";
  else if (httpStatus === 429) openaiClassification = "OPENAI_RATE_LIMIT_ERROR";
  else if (httpStatus !== null && httpStatus >= 500) openaiClassification = "OPENAI_SERVER_ERROR";
  else if (httpStatus !== null && httpStatus >= 400) openaiClassification = "OPENAI_INVALID_REQUEST_ERROR";
  else if (error instanceof APIConnectionError || networkErrorCode) openaiClassification = "OPENAI_NETWORK_ERROR";
  return { openaiClassification, sdkErrorClass, httpStatus, providerErrorType,
    providerErrorCode, providerErrorParam, providerRequestId, retryAfterSeconds, networkErrorCode };
}
