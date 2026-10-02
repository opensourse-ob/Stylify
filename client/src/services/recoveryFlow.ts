export const RECOVERY_GRANT_LIFETIME_MS = 15 * 60 * 1000;

export type RecoveryFlowState =
  | { status: "checking" }
  | { status: "ready"; expiresAt: number }
  | { status: "invalid" };

export type RecoveryFlowAction =
  | { type: "password-recovery"; hasSession: boolean; now: number }
  | { type: "auth-initialized" }
  | { type: "clear" }
  | { type: "expire"; now: number };

export function transitionRecoveryFlow(
  state: RecoveryFlowState,
  action: RecoveryFlowAction
): RecoveryFlowState {
  if (action.type === "password-recovery") {
    return action.hasSession
      ? { status: "ready", expiresAt: action.now + RECOVERY_GRANT_LIFETIME_MS }
      : { status: "invalid" };
  }
  if (action.type === "auth-initialized") {
    return state.status === "checking" ? { status: "invalid" } : state;
  }
  if (action.type === "expire") {
    return state.status === "ready" && action.now >= state.expiresAt
      ? { status: "invalid" }
      : state;
  }
  return { status: "invalid" };
}

let currentState: RecoveryFlowState = { status: "checking" };
const listeners = new Set<(state: RecoveryFlowState) => void>();

function apply(action: RecoveryFlowAction) {
  currentState = transitionRecoveryFlow(currentState, action);
  listeners.forEach((listener) => listener(currentState));
}

export function observeRecoveryAuthEvent(
  event: string,
  hasSession: boolean,
  now = Date.now()
) {
  if (event === "PASSWORD_RECOVERY") {
    apply({ type: "password-recovery", hasSession, now });
  } else if (event === "SIGNED_OUT") {
    apply({ type: "clear" });
  }
}

export function markRecoveryAuthInitialized() {
  apply({ type: "auth-initialized" });
}

export function clearRecoveryFlow() {
  apply({ type: "clear" });
}

export function expireRecoveryFlow(now = Date.now()) {
  apply({ type: "expire", now });
}

export function getRecoveryFlowState() {
  return currentState;
}

export function subscribeToRecoveryFlow(
  listener: (state: RecoveryFlowState) => void
) {
  listeners.add(listener);
  listener(currentState);
  return () => {
    listeners.delete(listener);
  };
}
