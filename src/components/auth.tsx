import { createContext, useContext, useState, type ReactNode } from "react";
import { Link, useHydrated, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, ArrowLeft } from "lucide-react";
import { api, USE_MOCK_API } from "@/services/api";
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
  return (
    <AuthContext.Provider
      value={{
        user: query.data ?? null,
        loading: !hydrated || query.isLoading,
        setUser: (user) => {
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
export function AuthScreen({
  kind,
  embedded = false,
}: {
  kind: "login" | "signup" | "forgot";
  embedded?: boolean;
}) {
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
                institution: String(data.get("institution")),
                studyLevel: String(data.get("level")) as StudyLevel,
              })
            : await api.login({ email, password: String(data.get("password")) });
        setUser(user);
        await navigate({ to: "/app", search: { q: "" } });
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
        {USE_MOCK_API && <span className="demo-badge">Demo Corpus Active</span>}
        <form onSubmit={submit}>
          {kind === "signup" && (
            <label>
              Full name
              <input name="name" autoComplete="name" required placeholder="Your full name" />
            </label>
          )}
          <label>
            Email address
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              placeholder="you@university.ac.ke"
            />
          </label>
          {kind !== "forgot" && (
            <label>
              Password
              <input
                name="password"
                type="password"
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
                University / campus
                <select name="institution" defaultValue="University of Nairobi">
                  {[
                    "University of Nairobi",
                    "Kenyatta University",
                    "Strathmore Law School",
                    "Moi University",
                    "Kabarak University",
                    "Kenya School of Law",
                    "Other",
                  ].map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </select>
              </label>
              <label>
                Study level
                <select name="level">
                  <option value="LLB_1">LLB Year 1</option>
                  <option value="LLB_2">LLB Year 2</option>
                  <option value="LLB_3">LLB Year 3</option>
                  <option value="LLB_4">LLB Year 4</option>
                  <option value="KSL_ATP">KSL ATP</option>
                </select>
              </label>
              <label className="checkbox-label">
                <input type="checkbox" name="dpa" required />{" "}
                <span>
                  I consent to my study data being processed as described in the{" "}
                  <Link to="/privacy">Kenya Data Protection Act 2019 Privacy Notice</Link>.
                </span>
              </label>
              <label className="checkbox-label">
                <input type="checkbox" name="aid" required />{" "}
                <span>I acknowledge that Onus AI is a study aid, not legal advice.</span>
              </label>
            </>
          )}
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="form-notice">
              {notice}
            </p>
          )}
          <button className="ink-button" disabled={busy}>
            {busy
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
            {USE_MOCK_API && (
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
          </>
        )}
        {kind === "signup" && (
          <p className="auth-switch">
            Already have an account? <Link to="/login">Log in</Link>
          </p>
        )}
        {kind === "forgot" && (
          <Link to="/login" className="auth-small-link">
            Back to log in
          </Link>
        )}
      </div>
      <Disclaimer />
    </div>
  );
}
export function AuthGate({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  if (!user) return <AuthScreen kind="login" embedded />;
  return children;
}
