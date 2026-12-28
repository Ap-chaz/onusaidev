import { createContext, useContext, useEffect, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { Link, useHydrated, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, ArrowLeft, Check, Copy, Eye, EyeOff } from "lucide-react";
import { api, AUTH_API_LIVE, USE_MOCK_API } from "@/services/api";
import { getDeviceHash } from "@/lib/device-fingerprint";
import { onUnauthorized } from "@/services/http";
import { syncLiveSessionUser } from "@/mocks/legalData";
import type { UserProfile, UserRole, StudyLevel } from "@/types/api";
import { Mark, Disclaimer, Loading } from "./common";
const AuthContext = createContext<{
  user: UserProfile | null;
  loading: boolean;
  setUser: (user: UserProfile | null) => void;
}>({ user: null, loading: true, setUser: () => {} });
export function AuthProvider({ children }: { children: ReactNode }) {
  const hydrated = useHydrated();
  const query = useQuery({
    queryKey: ["me"],
    queryFn: api.me,
    enabled: hydrated,
    retry: false,
    staleTime: Infinity,
  });
  const client = useQueryClient();
  useEffect(() => {
    if (!AUTH_API_LIVE) return;
    return onUnauthorized(() => {
      if (USE_MOCK_API) syncLiveSessionUser(null);
      client.setQueryData(["me"], null);
    });
  }, [client]);
  return (
    <AuthContext.Provider
      value={{
        user: query.data ?? null,
        loading: !hydrated || query.isLoading,
        setUser: (user) => {
          if (AUTH_API_LIVE && USE_MOCK_API) syncLiveSessionUser(user);
          client.removeQueries({
            predicate: (q) =>
              q.queryKey[0] !== "me" && q.queryKey[0] !== "units" && q.queryKey[0] !== "briefs",
          });
          client.setQueryData(["me"], user);
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
export const useAuth = () => useContext(AuthContext);

export function PasswordInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="password-field">
      <input {...props} type={visible ? "text" : "password"} />
      <button
        type="button"
        className="password-toggle"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        title={visible ? "Hide password" : "Show password"}
      >
        {visible ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
      </button>
    </div>
  );
}

export function AuthScreen({
  kind,
  embedded = false,
}: {
  kind: "login" | "signup" | "forgot";
  embedded?: boolean;
}) {
  const hydrated = useHydrated();
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function demo(role: UserRole) {
    setBusy(true);
    setError("");
    try {
      setUser(await api.demoLogin(role));
      await navigate({ to: "/app", search: { q: "" } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      const email = String(data.get("email"));
      if (kind === "forgot") {
        const res = await api.forgotPassword(email);
        setNotice(res.message);
      } else {
        const user =
          kind === "signup"
            ? await api.register({
                fullName: String(data.get("name")),
                email,
                password: String(data.get("password")),
                phoneNumber: String(data.get("phoneNumber")),
                deviceHash: getDeviceHash(),
                institution: String(data.get("institution")),
                studyLevel: String(data.get("level")) as StudyLevel,
              })
            : await api.login({ email, password: String(data.get("password")) });
        setUser(user);
        if (AUTH_API_LIVE && (kind === "signup" || !user.emailVerified)) {
          await navigate({ to: "/verify-email", search: { email: user.email } });
        } else {
          await navigate({ to: "/app", search: { q: "" } });
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={`auth-screen ${embedded ? "embedded" : ""}`}>
      <Link to="/" className="auth-back">
        <ArrowLeft size={16} /> Back to Onus AI
      </Link>
      <Link to="/" className="auth-brand">
        <Mark size={28} />
        onus
      </Link>
      <div className="auth-card">
        <span className="eyebrow">YOUR QUIET PLACE TO STUDY</span>
        <h1>
          {kind === "signup"
            ? "Make room for understanding."
            : kind === "forgot"
              ? "A fresh start."
              : "Welcome back."}
        </h1>
        <p className="muted">
          {kind === "signup"
            ? "Create your Onus AI study profile."
            : kind === "forgot"
              ? "Enter your email to request a password reset."
              : "The law is complex. Studying it doesn’t have to be."}
        </p>
        {USE_MOCK_API && !AUTH_API_LIVE && <span className="demo-badge">Demo Corpus Active</span>}
        <form onSubmit={submit}>
          {kind === "signup" && (
            <>
              <label>
                Full name
                <input name="name" autoComplete="name" required placeholder="Your full name" />
              </label>
              <label>
                Mobile number (for M-Pesa & alerts)
                <input
                  name="phoneNumber"
                  type="tel"
                  autoComplete="tel"
                  required
                  placeholder="07XX XXX XXX or 01XX XXX XXX"
                />
              </label>
            </>
          )}
          <label>
            Email Address
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              placeholder="name@gmail.com"
            />
          </label>
          {kind !== "forgot" && (
            <label>
              Password
              <PasswordInput
                name="password"
                minLength={kind === "signup" ? 12 : 8}
                autoComplete={kind === "signup" ? "new-password" : "current-password"}
                required
                placeholder={kind === "signup" ? "At least 12 characters" : "Your password"}
              />
            </label>
          )}
          {kind === "signup" && (
            <>
              <label>
                School
                <select name="institution" defaultValue="JKUAT Karen Campus">
                  <option value="JKUAT Karen Campus">JKUAT Karen Campus</option>
                  <option value="UoN Parklands">UoN Parklands</option>
                  <option value="Strathmore Law">Strathmore Law</option>
                  <option value="Kenyatta University">Kenyatta University</option>
                  <option value="Riara Law">Riara Law</option>
                  <option value="Moi University">Moi University</option>
                  <option value="Kabarak Law">Kabarak Law</option>
                  <option value="CUEA">CUEA</option>
                  <option value="Mount Kenya University">Mount Kenya University</option>
                  <option value="Umma University">Umma University</option>
                  <option value="Africa Nazarene University">Africa Nazarene University</option>
                  <option value="Chuka University">Chuka University</option>
                  <option value="Daystar University">Daystar University</option>
                  <option value="Egerton University">Egerton University</option>
                  <option value="Kisii University">Kisii University</option>
                  <option value="Maseno University">Maseno University</option>
                  <option value="SEKU">South Eastern Kenya University (SEKU)</option>
                  <option value="Tharaka University">Tharaka University</option>
                  <option value="Tom Mboya University">Tom Mboya University</option>
                  <option value="University of Embu">University of Embu</option>
                  <option value="Zetech University">Zetech University</option>
                  <option value="Kenya School of Law (KSL)">Kenya School of Law (KSL)</option>
                  <option value="Other Kenyan Law School">Other Law School</option>
                </select>
              </label>
              <label>
                Study level
                <select name="level" defaultValue="LLB_1">
                  <option value="LLB_1">LLB 1</option>
                  <option value="LLB_2">LLB 2</option>
                  <option value="LLB_3">LLB 3</option>
                  <option value="LLB_4">LLB 4</option>
                  <option value="KSL_ATP">KSL ATP</option>
                </select>
              </label>
              <div className="checkbox-label">
                <input id="dpa-consent" type="checkbox" name="dpa" required />{" "}
                <span>
                  <label htmlFor="dpa-consent">
                    I consent to my study data being processed as described in the{" "}
                  </label>
                  <Link to="/privacy">Kenya Data Protection Act 2019 Privacy Notice</Link>.
                </span>
              </div>
              <label className="checkbox-label">
                <input type="checkbox" name="aid" required />{" "}
                <span>I acknowledge that Onus AI is a study aid, not legal advice.</span>
              </label>
            </>
          )}
          {error && (
            <div role="alert" className="form-error">
              <p>{error}</p>
              {kind === "login" && (
                <p className="micro" style={{ marginTop: 4 }}>
                  New to Onus AI? <Link to="/signup">Create a free account →</Link>
                </p>
              )}
            </div>
          )}
          {notice && (
            <p role="status" className="form-notice">
              {notice}
            </p>
          )}
          <button className="ink-button" disabled={!hydrated || busy}>
            {!hydrated
              ? "Preparing…"
              : busy
                ? "Please wait…"
                : kind === "signup"
                  ? "Create account"
                  : kind === "forgot"
                    ? "Request reset"
                    : "Log in"}
            <ArrowRight size={16} />
          </button>
        </form>
        {kind === "login" && (
          <>
            <Link className="auth-small-link" to="/forgot-password">
              Forgot password?
            </Link>
            {USE_MOCK_API && !AUTH_API_LIVE && (
              <div className="demo-options">
                <div className="separator-label">OR EXPLORE THE DEMO</div>
                <button className="ghost" disabled={busy} onClick={() => demo("student")}>
                  Demo Student
                </button>
                <button className="ghost" disabled={busy} onClick={() => demo("lecturer")}>
                  Demo Lecturer
                </button>
                <button className="ghost" disabled={busy} onClick={() => demo("admin")}>
                  Demo Admin
                </button>
                <p className="micro">
                  Demo profiles, notes and flashcards are kept only in this browser. No real account
                  is created.
                </p>
              </div>
            )}
            <p className="auth-switch">
              New to Onus AI? <Link to="/signup">Create an account</Link>
            </p>
            <p className="auth-switch micro">
              Having trouble signing in?{" "}
              <a
                href="https://wa.me/254714637437?text=Hi%20Onus%2C%20I%20need%20help%20signing%20in%20or%20creating%20my%20account."
                target="_blank"
                rel="noopener noreferrer"
              >
                Message us on WhatsApp
              </a>
            </p>
          </>
        )}
        {kind === "signup" && (
          <>
            <p className="auth-switch">
              Already have an account? <Link to="/login">Log in</Link>
            </p>
            <p className="auth-switch micro">
              Having trouble signing up?{" "}
              <a
                href="https://wa.me/254714637437?text=Hi%20Onus%2C%20I%20need%20help%20creating%20my%20account."
                target="_blank"
                rel="noopener noreferrer"
              >
                Message us on WhatsApp
              </a>
            </p>
          </>
        )}
        {kind === "forgot" && (
          <Link to="/login" className="auth-small-link">
            Back to log in
          </Link>
        )}
        <p className="micro" style={{ marginTop: 14, textAlign: "center" }}>
          Need help? Call / WhatsApp{" "}
          <a href="tel:+254714637437">+254 714 637 437</a> ·{" "}
          <a href="mailto:onusai.dev@gmail.com">onusai.dev@gmail.com</a>
        </p>
      </div>
      <Disclaimer />
    </div>
  );
}
function MfaGateScreen({ user }: { user: UserProfile }) {
  const hydrated = useHydrated();
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [verifiedProfile, setVerifiedProfile] = useState<UserProfile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState<"" | "key" | "codes">("");
  const enrolled = Boolean(user.mfaEnrolled ?? user.mfaEnabled);

  async function copyText(kind: "key" | "codes", text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      setTimeout(() => setCopied((prev) => (prev === kind ? "" : prev)), 2000);
    } catch {
      /* clipboard permission optional */
    }
  }

  async function beginSetup() {
    setBusy(true);
    setError("");
    try {
      setSetup(await api.setupMfa());
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Could not start two-step setup.";
      if (msg.toLowerCase().includes("already enabled")) {
        setUser({ ...user, mfaEnabled: true, mfaEnrolled: true });
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  }

  async function submitCode(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (!enrolled && setup) {
        const res = await api.enableMfa(code);
        const nextUser = await api.verifyMfa(code);
        setVerifiedProfile(nextUser);
        setRecoveryCodes(res.recoveryCodes);
      } else {
        setUser(await api.verifyMfa(code));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Verification failed.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    try {
      await api.logout();
      setUser(null);
      await navigate({ to: "/login" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not sign out.");
      setBusy(false);
    }
  }

  return (
    <div className="auth-screen embedded">
      <Link to="/" className="auth-brand">
        <Mark size={28} />
        onus
      </Link>
      <div className="auth-card">
        <span className="eyebrow">ADMINISTRATOR SECURITY</span>
        <h1>{enrolled ? "Two-step verification" : "Set up two-step verification"}</h1>
        <p className="muted">
          {recoveryCodes
            ? "Save these single-use recovery codes somewhere safe before continuing."
            : enrolled
              ? `Enter the 6-digit authenticator code or a recovery code for ${user.email}.`
              : "Administrator accounts require an authenticator app before entering the workspace."}
        </p>
        {recoveryCodes && verifiedProfile ? (
          <div className="mfa-block">
            <ul className="mfa-recovery-grid" aria-label="Recovery codes">
              {recoveryCodes.map((item) => (
                <li key={item} className="mono">
                  {item}
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="ghost auth-full-ghost"
              onClick={() => void copyText("codes", recoveryCodes.join("\n"))}
            >
              {copied === "codes" ? <Check size={14} /> : <Copy size={14} />}
              {copied === "codes" ? "Recovery codes copied" : "Copy recovery codes"}
            </button>
            <button className="ink-button" onClick={() => setUser(verifiedProfile)}>
              I saved these codes — Continue
              <ArrowRight size={16} />
            </button>
          </div>
        ) : !enrolled && !setup ? (
          <div className="mfa-block">
            <button className="ink-button" disabled={busy} onClick={beginSetup}>
              {busy ? "Preparing…" : "Generate authenticator key"}
              <ArrowRight size={16} />
            </button>
          </div>
        ) : (
          <form onSubmit={submitCode}>
            {setup && (
              <div className="admin-notice mfa-key-box">
                <div className="mfa-key-inner">
                  <div className="mfa-key-head">
                    <p>Add this key in your authenticator app:</p>
                    <button
                      type="button"
                      className="ghost mfa-copy"
                      onClick={() => void copyText("key", setup.secret)}
                    >
                      {copied === "key" ? <Check size={13} /> : <Copy size={13} />}
                      {copied === "key" ? "Copied" : "Copy key"}
                    </button>
                  </div>
                  <code className="mono mfa-secret">{setup.secret}</code>
                </div>
              </div>
            )}
            <label>
              Verification code
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                autoComplete="one-time-code"
                inputMode={enrolled ? "text" : "numeric"}
                required
                placeholder={enrolled ? "6-digit code or recovery code" : "6-digit code"}
              />
            </label>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <button className="ink-button" disabled={!hydrated || busy}>
              {!hydrated
                ? "Preparing…"
                : busy
                  ? "Verifying…"
                  : enrolled
                    ? "Verify and continue"
                    : "Enable two-step verification"}
              <ArrowRight size={16} />
            </button>
          </form>
        )}
        {error && !enrolled && !setup && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <div className="auth-secondary-actions">
          <button type="button" className="ghost auth-full-ghost" disabled={busy} onClick={signOut}>
            Sign out
          </button>
        </div>
      </div>
      <Disclaimer />
    </div>
  );
}

function VerifyEmailGateScreen({ user }: { user: UserProfile }) {
  const hydrated = useHydrated();
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function submitOtp(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const verified = await api.verifyEmail(otp, user.email);
      setUser(verified);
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

  async function signOut() {
    setBusy(true);
    try {
      await api.logout();
    } catch {
      /* session may not exist yet */
    } finally {
      setUser(null);
      setBusy(false);
      await navigate({ to: "/login" });
    }
  }

  return (
    <div className="auth-screen embedded">
      <Link to="/" className="auth-back">
        <ArrowLeft size={16} /> Back to Onus AI
      </Link>
      <Link to="/" className="auth-brand">
        <Mark size={28} />
        onus
      </Link>
      <div className="auth-card">
        <span className="eyebrow">ACCOUNT VERIFICATION</span>
        <h1>Verify your email to continue.</h1>
        <p className="muted">
          Only verified accounts can access the Onus AI dashboard. Enter the 6-digit code sent to{" "}
          <strong>{user.email}</strong>.
        </p>
        <form onSubmit={submitOtp}>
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
            {!hydrated ? "Preparing…" : busy ? "Verifying…" : "Verify and continue"}
            <ArrowRight size={16} />
          </button>
        </form>
        <div className="auth-secondary-actions">
          <button
            type="button"
            className="ghost auth-full-ghost"
            disabled={!hydrated || resending}
            onClick={resend}
          >
            {resending ? "Sending…" : "Resend verification code"}
          </button>
          <button
            type="button"
            className="ghost auth-full-ghost"
            disabled={busy}
            onClick={signOut}
          >
            Sign out
          </button>
        </div>
      </div>
      <Disclaimer />
    </div>
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  if (!user) return <AuthScreen kind="login" embedded />;
  if (AUTH_API_LIVE && !user.emailVerified) return <VerifyEmailGateScreen user={user} />;
  if (user.mfaPending) return <MfaGateScreen user={user} />;
  return children;
}
