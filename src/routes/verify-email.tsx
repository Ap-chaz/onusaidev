import { useEffect, useState } from "react";
import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Disclaimer, Mark } from "@/components/common";
import { useAuth } from "@/components/auth";
import { pageHead } from "@/lib/onus";
import { api } from "@/services/api";

export const Route = createFileRoute("/verify-email")({
  validateSearch: (search: Record<string, unknown>) => ({
    email: typeof search["email"] === "string" ? search["email"] : "",
  }),
  head: () => pageHead("Verify Email"),
  component: VerifyEmailPage,
});

function VerifyEmailPage() {
  const { email: searchEmail } = Route.useSearch();
  const hydrated = useHydrated();
  const { user, setUser } = useAuth();
  const [email, setEmail] = useState(searchEmail || user?.email || "");
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [done, setDone] = useState(Boolean(user?.emailVerified));
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (user?.email && !email) setEmail(user.email);
    if (user?.emailVerified) setDone(true);
  }, [user?.email, user?.emailVerified, email]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const verified = await api.verifyEmail(otp, email);
      setUser(verified);
      setDone(true);
    } catch (er) {
      setError(er instanceof Error ? er.message : "Could not verify code.");
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setResending(true);
    setError("");
    setNotice("");
    try {
      await api.resendVerification();
      setNotice("A new 6-digit verification code has been sent to your email.");
    } catch (er) {
      setError(er instanceof Error ? er.message : "Could not resend verification code.");
    } finally {
      setResending(false);
    }
  }

  return (
    <div className="auth-screen">
      <Link to="/" className="auth-back">
        <ArrowLeft size={16} /> Back to Onus AI
      </Link>
      <Link to="/" className="auth-brand">
        <Mark size={28} />
        onus
      </Link>
      <div className="auth-card">
        <span className="eyebrow">ACCOUNT VERIFICATION</span>
        <h1>{done ? "Email verified." : "Enter your 6-digit code."}</h1>
        {done ? (
          <>
            <p className="muted">Your account is active. You can continue to your study space.</p>
            <Link to="/app" search={{ q: "" }} className="ink-button">
              Open Onus AI <ArrowRight size={16} />
            </Link>
          </>
        ) : (
          <form onSubmit={submit}>
            <p className="muted">
              We sent a 6-digit verification code to{" "}
              <strong>{email || "your email address"}</strong>. It expires in 15 minutes.
            </p>
            {!user && (
              <label>
                Email address
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@university.ac.ke"
                />
              </label>
            )}
            <label>
              Verification code (OTP)
              <input
                type="text"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                autoComplete="one-time-code"
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="6-digit code"
              />
            </label>
            {notice && <p className="muted">{notice}</p>}
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <button className="ink-button" disabled={!hydrated || busy || otp.length !== 6}>
              {!hydrated ? "Preparing…" : busy ? "Verifying…" : "Verify email"}
              <ArrowRight size={16} />
            </button>
            {user && (
              <div className="auth-secondary-actions">
                <button
                  type="button"
                  className="ghost auth-full-ghost"
                  disabled={resending}
                  onClick={resend}
                >
                  {resending ? "Sending…" : "Resend verification code"}
                </button>
              </div>
            )}
          </form>
        )}
      </div>
      <Disclaimer />
    </div>
  );
}
