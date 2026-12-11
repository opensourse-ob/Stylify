import type { ReactNode } from "react";
import "./authShell.css";

export default function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="auth-shell">
      <section className="auth-shell__image" aria-hidden="true">
        <div className="auth-shell__shade" />
        <div className="auth-shell__brand">
          <div>
            <div className="auth-shell__star">✦</div>
            <div className="auth-shell__logo">STYLIFY</div>
            <div className="auth-shell__tagline">Your style.<br />Your identity.</div>
          </div>
          <p>“Style is a way to say who you are without having to speak.”</p>
        </div>
      </section>
      <section className="auth-shell__content">
        <div className="auth-shell__card">{children}</div>
      </section>
    </main>
  );
}
