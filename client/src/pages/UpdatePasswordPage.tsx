import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";
import {
  PASSWORD_UPDATED_MESSAGE,
  PASSWORD_UPDATED_SIGN_OUT_FAILED_MESSAGE,
  updateRecoveryPassword,
  validateNewPassword,
} from "../services/authRecovery";
import AuthShell from "../shared/ui/AuthShell";

export default function UpdatePasswordPage() {
  const navigate = useNavigate();
  const { recoveryStatus, clearPasswordRecovery } = useAuth();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [partialSuccess, setPartialSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const validationError = validateNewPassword(password, confirmation);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }
    setErrorMessage("");
    setLoading(true);
    try {
      const result = await updateRecoveryPassword(password, confirmation, {
        updatePassword: (nextPassword) => supabase.auth.updateUser({ password: nextPassword }),
        signOut: () => supabase.auth.signOut(),
      });
      clearPasswordRecovery();
      if (result.status === "password-updated-sign-out-failed") {
        setPartialSuccess(true);
        setErrorMessage(result.message);
        return;
      }
      navigate("/login", { replace: true, state: { message: PASSWORD_UPDATED_MESSAGE } });
    } catch {
      setErrorMessage("We couldn’t update your password. Request a new recovery link and try again.");
    } finally {
      setLoading(false);
    }
  }

  async function retrySignOut() {
    setLoading(true);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        setErrorMessage(PASSWORD_UPDATED_SIGN_OUT_FAILED_MESSAGE);
        return;
      }
      navigate("/login", { replace: true, state: { message: PASSWORD_UPDATED_MESSAGE } });
    } catch {
      setErrorMessage(PASSWORD_UPDATED_SIGN_OUT_FAILED_MESSAGE);
    } finally {
      setLoading(false);
    }
  }

  if (partialSuccess) {
    return (
      <AuthShell>
        <h1>Password updated</h1>
        <p className="auth-shell__message auth-shell__message--error" role="alert">{errorMessage}</p>
        <button className="auth-shell__button" type="button" disabled={loading} onClick={retrySignOut}>
          {loading ? "Signing out..." : "Try signing out again"}
        </button>
      </AuthShell>
    );
  }

  if (recoveryStatus === "checking") {
    return <AuthShell><h1>Checking link</h1><p className="auth-shell__subtitle">Preparing password recovery...</p></AuthShell>;
  }

  if (recoveryStatus !== "ready") {
    return (
      <AuthShell>
        <h1>Link unavailable</h1>
        <p className="auth-shell__subtitle">This recovery link is invalid or expired.</p>
        <button className="auth-shell__button" type="button" onClick={() => navigate("/forgot-password", { replace: true })}>Request a new link</button>
        <p className="auth-shell__footer"><button className="auth-shell__text-button" type="button" onClick={() => navigate("/login", { replace: true })}>Return to Sign in</button></p>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <h1>Choose a new password</h1>
      <p className="auth-shell__subtitle">Choose a secure password with at least 8 characters.</p>
      <form onSubmit={handleSubmit}>
        <div className="auth-shell__field">
          <label className="auth-shell__label" htmlFor="new-password">New password</label>
          <input id="new-password" className="auth-shell__input" type="password" required autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
        </div>
        <div className="auth-shell__field">
          <label className="auth-shell__label" htmlFor="confirm-password">Confirm password</label>
          <input id="confirm-password" className="auth-shell__input" type="password" required autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
        </div>
        <button className="auth-shell__button" type="submit" disabled={loading}>{loading ? "Updating..." : "Update password"}</button>
      </form>
      {errorMessage && <p className="auth-shell__message auth-shell__message--error" role="alert">{errorMessage}</p>}
    </AuthShell>
  );
}
