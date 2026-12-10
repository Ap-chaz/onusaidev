import { useState } from "react";
import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Disclaimer, Mark } from "@/components/common";
import { PasswordInput } from "@/components/auth";
import { pageHead } from "@/lib/onus";
import { api } from "@/services/api";

export const Route = createFileRoute("/reset-password")({
  validateSearch: (search: Record<string, unknown>) => ({
    token: typeof search["token"] === "string" ? search["token"] : "",
  }),
  head: () => pageHead("Reset Password"),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const hydrated = useHydrated();
  const { token } = Route.useSearch();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token) {
      setError("The password reset link is missing its token.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api.resetPassword(token, password);
      setDone(true);
    } catch (er) {
      setError(er instanceof Error ? er.message : "Could not reset password.");
    } finally {
      setBusy(false);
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
        <span className="eyebrow">A FRESH START</span>
        <h1>{done ? "Password updated." : "Choose a new password."}</h1>
        {done ? (
          <>
            <p className="muted">
              Your password has been reset and previous sessions were signed out.
            </p>
            <Link to="/login" className="ink-button">
              Log in <ArrowRight size={16} />
            </Link>
          </>
        ) : (
          <form onSubmit={submit}>
            <label>
              New password
              <PasswordInput
                minLength={12}
                maxLength={128}
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 12 characters"
              />
            </label>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <button className="ink-button" disabled={!hydrated || busy}>
              {!hydrated ? "Preparing…" : busy ? "Updating…" : "Update password"}
              <ArrowRight size={16} />
            </button>
          </form>
        )}
      </div>
      <Disclaimer />
    </div>
  );
}
