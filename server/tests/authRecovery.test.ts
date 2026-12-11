import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import test from "node:test";
import {
  PASSWORD_RESET_SENT_MESSAGE,
  PASSWORD_RESET_ERROR_MESSAGE,
  PASSWORD_RESET_RATE_LIMIT_MESSAGE,
  PASSWORD_UPDATED_MESSAGE,
  PASSWORD_UPDATED_SIGN_OUT_FAILED_MESSAGE,
  passwordResetRedirectUrl,
  passwordResetErrorMessage,
  requestPasswordReset,
  updateRecoveryPassword,
  validateNewPassword,
} from "../../client/src/services/authRecovery";
import {
  getSignupNextStepMessage,
  SIGNUP_PRIVATE_NEXT_STEP_MESSAGE,
} from "../../client/src/services/signupFlow";
import {
  RECOVERY_GRANT_LIFETIME_MS,
  transitionRecoveryFlow,
  type RecoveryFlowState,
} from "../../client/src/services/recoveryFlow";

test("forgot-password request uses the update route and generic success copy", async () => {
  let received: { email: string; redirectTo: string } | undefined;
  const message = await requestPasswordReset(
    "person@example.test",
    "https://stylify.example/",
    async (email, options) => {
      received = { email, redirectTo: options.redirectTo };
      return { error: null };
    }
  );

  assert.deepEqual(received, {
    email: "person@example.test",
    redirectTo: "https://stylify.example/update-password",
  });
  assert.equal(passwordResetRedirectUrl("http://localhost:5173"), "http://localhost:5173/update-password");
  assert.equal(message, PASSWORD_RESET_SENT_MESSAGE);
  assert.equal(message.includes("exists"), true);
});

test("forgot-password rate-limit errors use approved safe copy", () => {
  assert.equal(
    passwordResetErrorMessage({
      code: "over_email_send_rate_limit",
      message: "provider text must not escape",
    }),
    PASSWORD_RESET_RATE_LIMIT_MESSAGE
  );
  assert.equal(
    passwordResetErrorMessage({
      status: 429,
      message: "email rate limit exceeded",
    }),
    PASSWORD_RESET_RATE_LIMIT_MESSAGE
  );
});

test("unexpected forgot-password errors use generic safe copy", () => {
  const rawMessage = "unexpected provider diagnostics";
  const message = passwordResetErrorMessage({ code: "provider_failure", message: rawMessage });
  assert.equal(message, PASSWORD_RESET_ERROR_MESSAGE);
  assert.notEqual(message, rawMessage);
  assert.doesNotMatch(message, /provider|diagnostics/i);
});

test("new-password validation rejects short and mismatched values", () => {
  assert.equal(validateNewPassword("short", "short"), "Password must be at least 8 characters.");
  assert.equal(validateNewPassword("long-enough", "different"), "Passwords do not match.");
  assert.equal(validateNewPassword("long-enough", "long-enough"), null);
});

test("successful password update updates first, signs out, and returns login copy", async () => {
  const operations: string[] = [];
  const result = await updateRecoveryPassword("new-password", "new-password", {
    updatePassword: async (password) => {
      operations.push(`update:${password}`);
      return { error: null };
    },
    signOut: async () => {
      operations.push("sign-out");
      return { error: null };
    },
  });

  assert.deepEqual(operations, ["update:new-password", "sign-out"]);
  assert.deepEqual(result, { status: "complete", message: PASSWORD_UPDATED_MESSAGE });
});

test("only PASSWORD_RECOVERY with a session unlocks the recovery form", () => {
  const checking: RecoveryFlowState = { status: "checking" };
  const recovered = transitionRecoveryFlow(checking, {
    type: "password-recovery",
    hasSession: true,
    now: 1_000,
  });
  assert.deepEqual(recovered, {
    status: "ready",
    expiresAt: 1_000 + RECOVERY_GRANT_LIFETIME_MS,
  });
});

test("auth initialization cannot overwrite an already observed recovery event", () => {
  const recovered = transitionRecoveryFlow(
    { status: "checking" },
    { type: "password-recovery", hasSession: true, now: 1_000 }
  );
  assert.deepEqual(
    transitionRecoveryFlow(recovered, { type: "auth-initialized" }),
    recovered
  );
});

test("ordinary or absent sessions do not unlock password recovery", () => {
  const checking: RecoveryFlowState = { status: "checking" };
  assert.deepEqual(
    transitionRecoveryFlow(checking, { type: "auth-initialized" }),
    { status: "invalid" }
  );
  assert.deepEqual(
    transitionRecoveryFlow(checking, {
      type: "password-recovery",
      hasSession: false,
      now: 1_000,
    }),
    { status: "invalid" }
  );
});

test("expired recovery remains invalid even when ordinary auth initializes", () => {
  const ready: RecoveryFlowState = { status: "ready", expiresAt: 2_000 };
  const expired = transitionRecoveryFlow(ready, { type: "expire", now: 2_000 });
  assert.deepEqual(expired, { status: "invalid" });
  assert.deepEqual(
    transitionRecoveryFlow(expired, { type: "auth-initialized" }),
    { status: "invalid" }
  );
});

test("recovery authorization is consumed after completion", () => {
  const ready: RecoveryFlowState = { status: "ready", expiresAt: 2_000 };
  assert.deepEqual(transitionRecoveryFlow(ready, { type: "clear" }), { status: "invalid" });
});

test("update failure never attempts sign-out", async () => {
  let signOutCalls = 0;
  await assert.rejects(
    updateRecoveryPassword("new-password", "new-password", {
      updatePassword: async () => ({ error: new Error("update failed") }),
      signOut: async () => {
        signOutCalls += 1;
        return { error: null };
      },
    }),
    /update failed/
  );
  assert.equal(signOutCalls, 0);
});

test("sign-out failure is reported as partial success", async () => {
  const operations: string[] = [];
  const result = await updateRecoveryPassword("new-password", "new-password", {
    updatePassword: async () => {
      operations.push("update");
      return { error: null };
    },
    signOut: async () => {
      operations.push("sign-out");
      return { error: new Error("sign-out failed") };
    },
  });
  assert.deepEqual(operations, ["update", "sign-out"]);
  assert.deepEqual(result, {
    status: "password-updated-sign-out-failed",
    message: PASSWORD_UPDATED_SIGN_OUT_FAILED_MESSAGE,
  });
});

test("null-session signup copy does not claim that email delivery occurred", () => {
  assert.equal(getSignupNextStepMessage(null), SIGNUP_PRIVATE_NEXT_STEP_MESSAGE);
  assert.equal(SIGNUP_PRIVATE_NEXT_STEP_MESSAGE, "If this email can be registered, check your inbox for the next step.");
  assert.doesNotMatch(SIGNUP_PRIVATE_NEXT_STEP_MESSAGE, /sent|delivered/i);
});

test("login omits unsupported social controls and links to password recovery", async () => {
  const source = await readFile(resolve(process.cwd(), "../client/src/pages/LoginPage.tsx"), "utf8");
  assert.doesNotMatch(source, /Continue with Google|Continue with Apple/);
  assert.match(source, /to="\/forgot-password"/);
});

test("authenticated wrapper gates mounting before the stateful app hooks", async () => {
  const source = await readFile(resolve(process.cwd(), "../client/src/app/StylifyApp.tsx"), "utf8");
  const wrapperStart = source.indexOf("export default function App()");
  const childStart = source.indexOf("function StylifyAppContent");
  assert.ok(wrapperStart >= 0 && childStart > wrapperStart);
  const wrapper = source.slice(wrapperStart, childStart);
  assert.match(wrapper, /if \(!user\?\.id\)/);
  assert.match(wrapper, /return <StylifyAppContent/);
  assert.doesNotMatch(wrapper, /useState|useEffect|useRef/);
  assert.match(source.slice(childStart), /useState/);
});

test("update-password route is direct rather than wrapped in PublicRoute", async () => {
  const source = await readFile(resolve(process.cwd(), "../client/src/app/App.tsx"), "utf8");
  assert.match(source, /path="\/update-password" element={<UpdatePasswordPage \/>}/);
});
