import { useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import {
  passwordResetErrorMessage,
  requestPasswordReset,
} from "../services/authRecovery";
import AuthShell from "../shared/ui/AuthShell";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    setErrorMessage("");
    setLoading(true);
    try {
      setMessage(await requestPasswordReset(
        email,
        window.location.origin,
        (address, options) => supabase.auth.resetPasswordForEmail(address, options)
      ));
    } catch (error) {
      setErrorMessage(passwordResetErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell>
      <h1>Reset password</h1>
      <p className="auth-shell__subtitle">Enter your email and we’ll send you a secure link to reset your password.</p>
      <form onSubmit={handleSubmit}>
        <div className="auth-shell__field">
          <label className="auth-shell__label" htmlFor="recovery-email">Email</label>
          <input id="recovery-email" className="auth-shell__input" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
        </div>
        <button className="auth-shell__button" type="submit" disabled={loading}>
          {loading ? "Sending..." : "Send reset link"}
        </button>
      </form>
      {message && <p className="auth-shell__message auth-shell__message--success" role="status">{message}</p>}
      {errorMessage && <p className="auth-shell__message auth-shell__message--error" role="alert">{errorMessage}</p>}
      <p className="auth-shell__footer"><Link to="/login">Back to Sign in</Link></p>
    </AuthShell>
  );
}
