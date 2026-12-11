import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, BookOpen, Building2, Check, ChevronRight, FileText, Gavel, GraduationCap, Landmark, Menu, Scale, X } from "lucide-react";
import botanical from "@/assets/onus-conservatory.asset.json";
import { Mark, Disclaimer } from "@/components/common";
import { useAuth } from "@/components/auth";
import { pageHead } from "@/lib/onus";
/** The conservatory art is a Lovable-hosted asset that only resolves inside Lovable. Elsewhere
 * (Vercel, local) it 404s, so fall back to the bundled botanical illustration. */
function BotanicalImg({ loading, fetchPriority, fallback = true }: { loading?: "lazy"; fetchPriority?: "high"; fallback?: boolean }) {
  const ref = useRef<HTMLImageElement>(null);
  const [src, setSrc] = useState(botanical.url);
  useEffect(() => {
    const el = ref.current;
    if (el && el.complete && el.naturalWidth === 0) setSrc("/onus-botanical.svg");
  }, []);
  const failed = src !== botanical.url;
  if (failed && !fallback) return null;
  return (
    <img
      ref={ref}
      className={failed ? "is-fallback" : undefined}
      src={src}
      alt=""
      width={1672}
      height={941}
      loading={loading}
      fetchPriority={fetchPriority}
      onError={() => setSrc("/onus-botanical.svg")}
    />
  );
}

const COVERAGE = [
  { label: "Constitution of Kenya 2010", Icon: Scale },
  { label: "Law of Contract Act (Cap. 23)", Icon: FileText },
  { label: "Supreme Court", Icon: Landmark },
  { label: "Court of Appeal", Icon: Gavel },
  { label: "High Court", Icon: Building2 },
  { label: "Kenya Law Reports", Icon: BookOpen },
  { label: "KSL Syllabus", Icon: GraduationCap },
];

export const Route = createFileRoute("/")({
  head: () => ({
    ...pageHead(
      "Kenyan Law, Verified.",
      "A calmer way to study Kenyan law. Source-grounded explanations and case briefs for LLB and KSL students.",
      "/",
    ),
    links: [{ rel: "canonical", href: "https://onusai.dpdns.org/" }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: "Onus AI",
          alternateName: ["Onus", "OnusAi"],
          url: "https://onusai.dpdns.org/",
        }),
      },
    ],
  }),
  component: Landing,
});
function Landing() {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const { user } = useAuth();
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 60);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  return (
    <div className="landing">
      <header className={`landing-nav ${scrolled ? "scrolled" : ""}`}>
        <Link to="/" className="landing-brand">
          <Mark size={26} />
          <span>Onus AI</span>
        </Link>
        <nav aria-label="Main navigation">
          <a href="#how-it-works">How It Works</a>
          <a href="#units">Units</a>
          <a href="#trust">Trust</a>
          <Link to="/pricing">Pricing</Link>
        </nav>
        <div className="nav-actions">
          <Link to={user ? "/app" : "/login"} search={{ q: "" }} className="login-link">
            {user ? "Workspace" : "Log in"}
          </Link>
          <Link to="/app" search={{ q: "" }} className="pill-cta">
            Try Onus AI
            <ArrowUpRight size={15} />
          </Link>
          <button
            type="button"
            className="landing-menu-btn"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </header>
      <nav
        aria-label="Mobile navigation"
        className={`landing-mobile-menu ${menuOpen ? "open" : ""}`}
        aria-hidden={!menuOpen}
      >
        <a href="#how-it-works" onClick={() => setMenuOpen(false)}>How It Works</a>
        <a href="#units" onClick={() => setMenuOpen(false)}>Units</a>
        <a href="#trust" onClick={() => setMenuOpen(false)}>Trust</a>
        <Link to="/pricing" onClick={() => setMenuOpen(false)}>Pricing</Link>
        <Link to={user ? "/app" : "/login"} search={{ q: "" }} onClick={() => setMenuOpen(false)}>
          {user ? "Workspace" : "Log in"}
        </Link>
      </nav>
      <main>
        {/* 1. Hero */}
        <section className="hp-hero">
          <div className="hp-wrap hp-hero-top">
            <p className="hp-eyebrow">KENYAN LAW STUDY TUTOR</p>
            <h1>Verified Kenyan law for every student.</h1>
          </div>
          <div className="hp-band" aria-hidden="true">
            <BotanicalImg fetchPriority="high" fallback={false} />
            <div className="hp-band-fade" />
          </div>
          <div className="hp-wrap hp-hero-bottom">
            <div>
              <p className="hp-lede">
                Ask, read, and revise with verified Kenyan statutes and case law.{" "}
                <span>Every citation checked before you see it.</span>
              </p>
              <div className="hp-actions">
                <Link to="/app" search={{ q: "" }} className="pill-cta">
                  Open Onus AI
                  <ChevronRight size={15} />
                </Link>
                <Link
                  to="/app/briefs"
                  search={{ tab: "lists", unit: "all", q: "", case: "", node: "" }}
                  className="hp-ghost-pill"
                >
                  Browse Case Briefs
                </Link>
              </div>
            </div>
            <Link to="/app" search={{ q: "" }} className="hp-announce">
              <span className="hp-badge">NEW</span>
              <span>V1 Launch Corpus</span>
              <span className="hp-announce-link">
                Contract &amp; Constitutional Law
                <ChevronRight size={14} />
              </span>
            </Link>
          </div>
        </section>

        {/* 2. Coverage marquee */}
        <section className="hp-coverage" aria-label="Sources covered in the corpus">
          <div className="hp-marquee">
            <ul className="hp-marquee-track">
              {[0, 1].flatMap((copy) =>
                COVERAGE.map(({ label, Icon }) => (
                  <li key={`${copy}-${label}`} aria-hidden={copy === 1 ? true : undefined}>
                    <Icon size={19} strokeWidth={1.5} />
                    {label}
                  </li>
                )),
              )}
            </ul>
          </div>
        </section>

        {/* 3. Feature row */}
        <section className="hp-section" id="how-it-works">
          <div className="hp-wrap">
            <p className="hp-eyebrow">Onus, for legal study</p>
            <h2 className="hp-h2">Built for how law is actually learned.</h2>
            <div className="hp-grid-4">
              {[
                {
                  k: "EXPLAIN",
                  tag: "Clarity",
                  text: "Turn dense judgments and statutory sections into plain-English reasoning without losing accuracy.",
                  cta: "Try Explain Mode",
                  to: "app",
                  q: "Explain Article 50 fair hearing simply",
                },
                {
                  k: "EXAM",
                  tag: "IRAC",
                  text: "Structure revision answers around Issue, Rule, Application, and Conclusion with authority.",
                  cta: "Try Exam Mode",
                  to: "app",
                  q: "Give an exam answer on offer and acceptance in Kenyan contract law",
                },
                {
                  k: "BRIEFS",
                  tag: "Cases",
                  text: "Read clean facts, issues, holdings, and ratio decidendi linked straight to the judgment.",
                  cta: "Explore Briefs",
                  to: "briefs",
                  q: "",
                },
                {
                  k: "VERIFY",
                  tag: "Zero Guesses",
                  text: "Every cited case and section is checked against our database—or marked ‘Not Found’.",
                  cta: "Test Verifier",
                  to: "app",
                  q: "Is Article 50 of the Constitution of Kenya 2010 about a fair hearing?",
                },
              ].map((c) => (
                <article className="hp-card hp-feature" key={c.k}>
                  <header>
                    <span className="hp-mono-ink">{c.k}</span>
                    <span className="hp-muted">{c.tag}</span>
                  </header>
                  <p>{c.text}</p>
                  {c.to === "briefs" ? (
                    <Link
                      to="/app/briefs"
                      search={{ tab: "lists", unit: "all", q: "", case: "", node: "" }}
                      className="hp-link"
                    >
                      {c.cta}
                      <ChevronRight size={14} />
                    </Link>
                  ) : (
                    <Link to="/app" search={{ q: c.q }} className="hp-link">
                      {c.cta}
                      <ChevronRight size={14} />
                    </Link>
                  )}
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 4. Corpus highlights */}
        <section className="hp-section" id="units">
          <div className="hp-wrap">
            <div className="hp-head-row">
              <div>
                <p className="hp-eyebrow">Pilot curriculum</p>
                <h2 className="hp-h2">Grounded in verified units.</h2>
              </div>
              <Link
                to="/app/briefs"
                search={{ tab: "lists", unit: "all", q: "", case: "", node: "" }}
                className="hp-ghost-pill"
              >
                All case briefs
                <ChevronRight size={14} />
              </Link>
            </div>
            <div className="hp-bento">
              <article className="hp-card hp-banner">
                <div className="hp-banner-copy">
                  <h3>How Citation Verification Works</h3>
                  <p>
                    Each case and section in an answer is matched to the corpus before it is
                    shown. No match means ‘Not Found’.
                  </p>
                  <Link to="/app" search={{ q: "" }} className="hp-link">
                    Open Tutor
                    <ChevronRight size={14} />
                  </Link>
                </div>
                <div className="hp-banner-visual" aria-hidden="true">
                  <BotanicalImg loading="lazy" />
                  <div className="hp-banner-fade" />
                </div>
              </article>
              <article className="hp-card hp-unit">
                <span className="hp-mono-muted">UNIT 01 • PILOT</span>
                <h3>Law of Contract (Cap. 23 &amp; Leading Precedents)</h3>
                <Link to="/app" search={{ q: "Explain the principles of offer and acceptance" }} className="hp-link">
                  Start unit
                  <ChevronRight size={14} />
                </Link>
              </article>
              <article className="hp-card hp-unit">
                <span className="hp-mono-muted">UNIT 02 • PILOT</span>
                <h3>Constitutional Law (Constitution 2010 &amp; Bill of Rights)</h3>
                <Link to="/app" search={{ q: "Explain Article 50 fair hearing" }} className="hp-link">
                  Start unit
                  <ChevronRight size={14} />
                </Link>
              </article>
            </div>
          </div>
        </section>

        {/* 5. Engine + metrics */}
        <section className="hp-section" id="trust">
          <div className="hp-wrap">
            <div className="hp-card hp-engine">
              <div className="hp-engine-copy">
                <span className="hp-mono-ink">ONUS VERIFICATION ENGINE</span>
                <p>
                  Answers are generated strictly from retrieved Kenyan legal passages and checked
                  before display.
                </p>
                <Link to="/app" search={{ q: "" }} className="hp-link">
                  Ask a question
                  <ChevronRight size={14} />
                </Link>
              </div>
              <dl className="hp-metrics">
                {[
                  ["5", "LLB Pilot Units at Launch"],
                  ["100%", "Citations Checked Pre-Reply"],
                  ["0", "Invented Cases Permitted"],
                ].map(([n, l]) => (
                  <div key={l}>
                    <dt>{n}</dt>
                    <dd>{l}</dd>
                  </div>
                ))}
              </dl>
              <svg className="hp-wave" viewBox="0 0 1200 24" preserveAspectRatio="none" aria-hidden="true">
                <path
                  d="M0 12 Q 50 0 100 12 T 200 12 T 300 12 T 400 12 T 500 12 T 600 12 T 700 12 T 800 12 T 900 12 T 1000 12 T 1100 12 T 1200 12"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1"
                  strokeDasharray="1 7"
                  strokeLinecap="round"
                />
              </svg>
            </div>
          </div>
        </section>

        {/* 6. Audience */}
        <section className="hp-section">
          <div className="hp-wrap">
            <p className="hp-eyebrow">Academic tracks</p>
            <h2 className="hp-h2">Onus for your stage of study.</h2>
            <div className="hp-grid-2">
              {[
                {
                  h: "LLB Students",
                  p: "Build real understanding beyond shallow lecture notes with grounded explanations and linked cases.",
                  cta: "Start LLB Study",
                  briefs: false,
                },
                {
                  h: "Kenya School of Law",
                  p: "Revise statutory provisions, pinpoint paragraph citations, and crisp case briefs faster.",
                  cta: "Browse KSL Briefs",
                  briefs: true,
                },
              ].map((a) => (
                <article className="hp-card hp-audience" key={a.h}>
                  <div>
                    <h3>{a.h}</h3>
                    <p>{a.p}</p>
                    {a.briefs ? (
                      <Link
                        to="/app/briefs"
                        search={{ tab: "lists", unit: "all", q: "", case: "", node: "" }}
                        className="hp-link"
                      >
                        {a.cta}
                        <ChevronRight size={14} />
                      </Link>
                    ) : (
                      <Link to="/app" search={{ q: "" }} className="hp-link">
                        {a.cta}
                        <ChevronRight size={14} />
                      </Link>
                    )}
                  </div>
                  <svg className="hp-lineart" viewBox="0 0 200 160" fill="none" aria-hidden="true">
                    <g stroke="currentColor" strokeWidth="1" strokeLinejoin="round">
                      <path d="M20 54 100 14l80 40Z" />
                      <path d="M30 62h140M30 142h140M20 150h160" />
                      <path d="M44 62v80M72 62v80M100 62v80M128 62v80M156 62v80" />
                    </g>
                  </svg>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 7. Get started */}
        <section className="hp-section">
          <div className="hp-wrap">
            <p className="hp-eyebrow">Get started</p>
            <h2 className="hp-h2">Choose how to get started.</h2>
            <div className="hp-stack">
              {[
                {
                  h: "Study with Onus AI today.",
                  sub: "Ask a question, pick a mode, and follow every source.",
                  cta: "Open Tutor",
                  admin: false,
                  label: "Included in the V1 student launch:",
                  items: [
                    "Grounded Q&A with clickable Kenyan source cards",
                    "Explain Simply, Exam Answer, and Case Brief modes",
                    "Automatic citation check & honest “Not Found” boundary",
                    "Saved study history & Data Protection Act 2019 notice",
                  ],
                },
                {
                  h: "Help verify legal accuracy.",
                  sub: "Review flagged answers and keep the corpus honest.",
                  cta: "Review Flagged Answers",
                  admin: true,
                  label: "For lecturers, advocates, and pilot reviewers:",
                  items: [
                    "One-click flagging on any questionable answer",
                    "Source corpus registry with explicit license notes",
                    "Reviewer queue to log corrections and improve ground truth",
                    "Transparent study-aid disclaimer on every screen",
                  ],
                },
              ].map((r) => (
                <article className="hp-card hp-panel" key={r.h}>
                  <div className="hp-panel-main">
                    <h3>{r.h}</h3>
                    <p>{r.sub}</p>
                    {r.admin ? (
                      <Link
                        {...(user?.role === "admin"
                          ? { to: "/app/admin" as const, search: { tab: "documents" as const } }
                          : { to: "/login" as const })}
                        className="hp-link"
                      >
                        {r.cta}
                        <ChevronRight size={14} />
                      </Link>
                    ) : (
                      <Link to="/app" search={{ q: "" }} className="hp-link">
                        {r.cta}
                        <ChevronRight size={14} />
                      </Link>
                    )}
                  </div>
                  <div className="hp-panel-list">
                    <p className="hp-muted">{r.label}</p>
                    <ul>
                      {r.items.map((i) => (
                        <li key={i}>
                          <Check size={15} />
                          {i}
                        </li>
                      ))}
                    </ul>
                  </div>
                </article>
              ))}
            </div>
            <Disclaimer />
          </div>
        </section>
      </main>

      {/* 8. Terminal footer */}
      <footer className="hp-footer">
        <div className="hp-wrap hp-footer-grid">
          <div className="hp-footer-brand">
            <Link to="/" className="landing-brand">
              <Mark size={28} />
              Onus AI
            </Link>
            <p>
              Study aid for Kenyan law students — grounded in verified sources, not legal advice.
            </p>
            <div className="hp-footer-contact">
              <a href="tel:+254714637437">+254 714 637 437</a>
              <a href="mailto:onusai.dev@gmail.com">onusai.dev@gmail.com</a>
            </div>
          </div>
          <nav aria-label="Footer">
            <div>
              <h4>Tutor</h4>
              <Link to="/app" search={{ q: "" }}>Workspace</Link>
              <Link to="/app/library" search={{ tab: "browse", unit: "", q: "" }}>Academic Library</Link>
              <Link to="/app/briefs" search={{ tab: "lists", unit: "all", q: "", case: "", node: "" }}>Case Briefs</Link>
              <Link to="/pricing">Pricing</Link>
            </div>
            <div>
              <h4>LLB 1.1 Corpus</h4>
              <Link to="/app" search={{ q: "Explain the duty of care in negligence" }}>Law of Torts</Link>
              <Link to="/app" search={{ q: "Explain the principles of offer and acceptance" }}>Law of Contract</Link>
              <Link to="/app" search={{ q: "" }}>Social Foundations of Law</Link>
              <Link to="/app" search={{ q: "Explain Article 50 fair hearing" }}>Constitutional Law</Link>
              <Link to="/app" search={{ q: "" }}>Legal Systems and Methods</Link>
            </div>
            <div>
              <h4>Trust &amp; Legal</h4>
              <Link to="/privacy">Privacy Notice</Link>
              <Link to="/terms">Study-Aid Disclaimer</Link>
            </div>
            <div>
              <h4>Account</h4>
              <Link to="/pricing">Plans &amp; Pricing</Link>
              <Link to="/login">Log in</Link>
              <Link to="/signup">Sign up</Link>
            </div>
          </nav>
        </div>
        <div className="hp-wrap hp-footer-bottom">
          <span>© 2026 Onus AI</span>
          <span>
            Made with ❤️ by{" "}
            <a href="https://www.alvaninc.co.ke" target="_blank" rel="noopener noreferrer">
              AlvanInc
            </a>
          </span>
          <Link to="/privacy">Privacy Notice</Link>
          <Link to="/terms">Study-Aid Disclaimer</Link>
        </div>
      </footer>
    </div>
  );
}
