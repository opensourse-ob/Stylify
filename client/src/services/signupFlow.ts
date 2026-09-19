import type { Session } from "@supabase/supabase-js";

export function getSignupNextStep(session: Session | null) {
  return session ? "authenticated" : "email-confirmation";
}
