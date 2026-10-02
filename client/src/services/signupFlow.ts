import type { Session } from "@supabase/supabase-js";

export function getSignupNextStep(session: Session | null) {
  return session ? "authenticated" : "email-confirmation";
}

export const SIGNUP_PRIVATE_NEXT_STEP_MESSAGE =
  "If this email can be registered, check your inbox for the next step.";

export function getSignupNextStepMessage(session: Session | null) {
  return getSignupNextStep(session) === "email-confirmation"
    ? SIGNUP_PRIVATE_NEXT_STEP_MESSAGE
    : "Account created. Preparing your style profile...";
}
