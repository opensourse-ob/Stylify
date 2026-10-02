import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { authErrorMessage } from "../services/authRecovery";
import { getSignupNextStep, getSignupNextStepMessage } from "../services/signupFlow";
import AuthShell from "../shared/ui/AuthShell";

export default function SignupPage() {
  const { signUp } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSuccessMessage("");
    setErrorMessage("");
    setLoading(true);
    try {
      const session = await signUp(email, password);
      setEmail("");
      setPassword("");
      setSuccessMessage(getSignupNextStepMessage(session));
      if (getSignupNextStep(session) === "authenticated") {
        navigate("/onboarding", { replace: true });
      }
    } catch (error) {
      setErrorMessage(authErrorMessage(error, "We couldn’t create your account. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell>
      <h1>Create account</h1>
      <p className="auth-shell__subtitle">Create your Stylify account.</p>
      <form onSubmit={handleSubmit}>
        <div className="auth-shell__field">
          <label className="auth-shell__label" htmlFor="signup-email">Email</label>
          <input id="signup-email" className="auth-shell__input" type="email" required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Enter your email" />
        </div>
        <div className="auth-shell__field">
          <label className="auth-shell__label" htmlFor="signup-password">Password</label>
          <input id="signup-password" className="auth-shell__input" type="password" required autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Create a password" />
        </div>
        <button className="auth-shell__button" type="submit" disabled={loading}>{loading ? "Creating account..." : "Create account"}</button>
      </form>
      {errorMessage && <p className="auth-shell__message auth-shell__message--error" role="alert">{errorMessage}</p>}
      {successMessage && <p className="auth-shell__message auth-shell__message--success" role="status">{successMessage}</p>}
      <p className="auth-shell__footer">Already have an account? <Link to="/login">Sign in</Link></p>
    </AuthShell>
  );
}
