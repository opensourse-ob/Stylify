export const PASSWORD_RESET_SENT_MESSAGE =
  "If an account exists for this email, a password reset link has been sent.";

export const PASSWORD_UPDATED_MESSAGE =
  "Your password has been updated. Sign in with your new password.";

export const PASSWORD_UPDATED_SIGN_OUT_FAILED_MESSAGE =
  "Your password was updated, but we couldn’t sign you out. Try signing out again before continuing.";

export const PASSWORD_RESET_RATE_LIMIT_MESSAGE =
  "For security, please wait a few minutes before requesting another reset link.";

export const PASSWORD_RESET_ERROR_MESSAGE =
  "We couldn’t send a reset link right now. Please try again later.";

export const MIN_PASSWORD_LENGTH = 8;

export function passwordResetRedirectUrl(origin: string) {
  return `${origin.replace(/\/$/, "")}/update-password`;
}

export async function requestPasswordReset(
  email: string,
  origin: string,
  resetPasswordForEmail: (
    email: string,
    options: { redirectTo: string }
  ) => Promise<{ error: unknown | null }>
) {
  const { error } = await resetPasswordForEmail(email, {
    redirectTo: passwordResetRedirectUrl(origin),
  });
  if (error) throw error;
  return PASSWORD_RESET_SENT_MESSAGE;
}

export function passwordResetErrorMessage(error: unknown) {
  if (typeof error === "object" && error !== null) {
    const { code, status } = error as { code?: unknown; status?: unknown };
    if (code === "over_email_send_rate_limit" || status === 429) {
      return PASSWORD_RESET_RATE_LIMIT_MESSAGE;
    }
  }
  return PASSWORD_RESET_ERROR_MESSAGE;
}

export function validateNewPassword(password: string, confirmation: string) {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (password !== confirmation) return "Passwords do not match.";
  return null;
}

export async function updateRecoveryPassword(
  password: string,
  confirmation: string,
  operations: {
    updatePassword: (password: string) => Promise<{ error: unknown | null }>;
    signOut: () => Promise<{ error: unknown | null }>;
  }
) {
  const validationError = validateNewPassword(password, confirmation);
  if (validationError) return { ok: false as const, error: validationError };

  const updated = await operations.updatePassword(password);
  if (updated.error) throw updated.error;
  const signedOut = await operations.signOut();
  if (signedOut.error) {
    return {
      status: "password-updated-sign-out-failed" as const,
      message: PASSWORD_UPDATED_SIGN_OUT_FAILED_MESSAGE,
    };
  }
  return { status: "complete" as const, message: PASSWORD_UPDATED_MESSAGE };
}

export function authErrorMessage(error: unknown, fallback: string) {
  if (
    error instanceof Error &&
    "__isAuthError" in error &&
    (error as Error & { __isAuthError?: boolean }).__isAuthError
  ) {
    return error.message;
  }
  return fallback;
}
