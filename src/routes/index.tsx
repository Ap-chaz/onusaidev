import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  BookOpen,
  Scale,
  ShieldCheck,
  ChevronDown,
} from "lucide-react";
import botanical from "@/assets/onus-conservatory.asset.json";
import { Mark, Disclaimer } from "@/components/common";
import { useAuth } from "@/components/auth";
import { pageHead } from "@/lib/onus";
export const Route = createFileRoute("/")({
  head: () => ({
    ...pageHead(
      "Kenyan Law, Verified.",
      "A calmer way to study Kenyan law. Source-grounded explanations and case briefs for LLB and KSL students.",
    ),
    meta: [
      ...pageHead("Kenyan Law, Verified.").meta,
      { property: "og:image", content: botanical.url },
      { name: "twitter:image", content: botanical.url },
    ],
  }),
  component: Landing,
});
function Landing() {
  const [scrolled, setScrolled] = useState(false);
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
        </nav>
        <div className="nav-actions">
          <Link to={user ? "/app" : "/login"} search={{ q: "" }} className="login-link">
            {user ? "Workspace" : "Log in"}
          </Link>
          <Link to="/app" search={{ q: "" }} className="pill-cta">
            Try Onus AI
            <ArrowUpRight size={15} />
          </Link>
        </div>
      </header>
      <section className="botanical-hero">
        <img
          className="hero-photo"
          src={botanical.url}
          width={1672}
          height={941}
          fetchPriority="high"
          alt="Sunlight filtering through a lush botanical conservatory"
        />
        <div className="botanical-wash" />
        <div className="hero-content">
          <div className="hero-eyebrow">
            <span />
            ROOTED IN KENYAN LAW. BUILT FOR UNDERSTANDING.
          </div>
          <h1>
            Kenyan Law,
            <br />
            Verified.
          </h1>
          <p>
            A little less searching. A lot more understanding.
            <br />
            Your source-grounded study tutor for Kenyan LLB & KSL.
          </p>
          <div className="hero-buttons">
            <Link to="/app" search={{ q: "" }} className="pill-cta">
              Open Tutor
              <ArrowUpRight size={17} />
            </Link>
            <Link
              to="/app/briefs"
              search={{ unit: "all", q: "", case: "" }}
              className="frosted-cta"
            >
              Explore Sample Briefs
              <ArrowRight size={16} />
            </Link>
          </div>
          <div className="citation-preview">
            <div className="preview-top">
              <span className="mono">/ source-grounded learning</span>
              <span className="preview-verified">
                <Check size={11} /> /verified
              </span>
            </div>
            <div className="preview-source">
              <div className="preview-icon">
                <Scale size={20} />
              </div>
              <div>
                <h3>Constitution of Kenya, 2010</h3>
                <p className="mono">Article 50(1) · Right to a fair hearing</p>
              </div>
              <ArrowUpRight size={17} />
            </div>
            <div className="preview-bottom">
              <span className="status-dot" />
              Every claim has a source. Every source, a place to start.
              <span className="mono">DEMO PREVIEW</span>
            </div>
          </div>
          <Disclaimer />
        </div>
        <a href="#understanding" className="hero-scroll">
          <span className="mono">A STRONGER FOUNDATION</span>
          <ChevronDown size={16} />
        </a>
        <div className="hero-edge-label mono">01 / THE ART OF UNDERSTANDING</div>
      </section>
      <section className="landing-section problem" id="understanding">
        <div className="section-heading">
          <span className="eyebrow">LESS NOISE. MORE KNOWING.</span>
          <h2>
            Make sense of the law.
            <br />
            Not just notes.
          </h2>
          <p>
            From a difficult principle to a clear explanation.
            <br />A study companion that shows its working.
          </p>
        </div>
        <div className="feature-grid">
          {[
            {
              icon: BookOpen,
              n: "01",
              title: "Go beyond the lecture.",
              text: "Start with a simple explanation. Move to an exam-ready structure. Learn the principle, not just the paragraph.",
              tag: "EXPLAIN → UNDERSTAND",
            },
            {
              icon: Scale,
              n: "02",
              title: "Follow the source.",
              text: "No more scattered tabs and second-hand citations. Find the statute, judgment, and passage behind the answer.",
              tag: "KENYAN LAW, IN CONTEXT",
            },
            {
              icon: ShieldCheck,
              n: "03",
              title: "Trust the boundaries.",
              text: "An answer without a source is not an answer. When the corpus doesn’t support a claim, Onus tells you honestly.",
              tag: "NO SOURCE. NO GUESS.",
            },
          ].map((f) => (
            <article className="feature-card" key={f.n}>
              <div className="feature-top">
                <f.icon size={24} />
                <span className="mono">/{f.n}</span>
              </div>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
              <span className="feature-tag mono">{f.tag}</span>
            </article>
          ))}
        </div>
      </section>
      <section className="workflow-section" id="how-it-works">
        <img src={botanical.url} alt="" width={1672} height={941} loading="lazy" />
        <div className="workflow-wash" />
        <div className="workflow-content">
          <span className="eyebrow">THE BURDEN OF PROOF IS ON THE SOURCE.</span>
          <h2>Understanding, with roots.</h2>
          <p>Four thoughtful steps. One grounded answer.</p>
          <div className="workflow-grid">
            {[
              {
                n: "01",
                tag: "/query",
                title: "Ask your question.",
                text: "Pick a launch unit. Bring a case, a concept, or a question.",
              },
              {
                n: "02",
                tag: "/retrieve",
                title: "Find the foundation.",
                text: "The connected service retrieves relevant statutes and judgment passages.",
              },
              {
                n: "03",
                tag: "/tutor",
                title: "Make it make sense.",
                text: "An explanation grounded in the passages, in the mode you need.",
              },
              {
                n: "04",
                tag: "/verify",
                title: "Check every citation.",
                text: "Only supported citations make it through. No match? No invention.",
              },
            ].map((s) => (
              <article key={s.n}>
                <div className="mono">
                  {s.n}
                  <span>{s.tag}</span>
                </div>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </article>
            ))}
          </div>
          <p className="workflow-demo mono">
            FRONTEND DEMO · LIVE RETRIEVAL & VERIFICATION REQUIRE YOUR CONNECTED SERVICE
          </p>
        </div>
      </section>
      <section className="landing-section curriculum" id="units">
        <div className="curriculum-intro">
          <span className="eyebrow">A FOCUSED BEGINNING</span>
          <h2>
            Two units.
            <br />
            Deeper understanding.
          </h2>
          <p>
            Our pilot begins with the foundations.
            <br />
            Carefully scoped. Thoughtfully structured.
          </p>
          <span className="mono launch-label">V1 / LAUNCH CURRICULUM</span>
        </div>
        <div className="unit-cards">
          <Link
            to="/app"
            search={{ q: "Explain the principles of offer and acceptance" }}
            className="landing-unit"
          >
            <div className="unit-card-top">
              <Scale size={22} />
              <span className="mono">01 / CONTRACT</span>
              <ArrowUpRight size={20} />
            </div>
            <h3>Law of Contract</h3>
            <p>
              What makes a promise enforceable? Explore the principles that turn agreements into
              obligations.
            </p>
            <div className="topic-chips">
              <span>Cap. 23</span>
              <span>Offer & Acceptance</span>
              <span>Consideration</span>
            </div>
          </Link>
          <Link
            to="/app"
            search={{ q: "Explain Article 50 fair hearing" }}
            className="landing-unit"
          >
            <div className="unit-card-top">
              <BookOpen size={22} />
              <span className="mono">02 / CONSTITUTION</span>
              <ArrowUpRight size={20} />
            </div>
            <h3>Constitutional Law</h3>
            <p>
              The architecture of our rights. Read the Constitution with clarity, context, and care.
            </p>
            <div className="topic-chips">
              <span>Art. 50</span>
              <span>Bill of Rights</span>
              <span>Constitution 2010</span>
            </div>
          </Link>
        </div>
      </section>
      <section className="integrity-section" id="trust">
        <span className="eyebrow">A STUDY COMPANION. NOT A SHORTCUT.</span>
        <h2>
          Your thinking matters.
          <br />
          We’re here to strengthen it.
        </h2>
        <p>
          Onus AI helps you read, question, and understand. It doesn’t replace your lecturers, your
          own research, or professional legal advice. Always read the original authority.
        </p>
        <div className="integrity-notes">
          <span>
            <Check size={15} />
            Source-first, never citation guesswork
          </span>
          <span>
            <Check size={15} />
            Designed with Kenya’s Data Protection Act 2019 in mind
          </span>
          <span>
            <Check size={15} />
            Corpus licensing must be confirmed before live launch
          </span>
        </div>
        <Link to="/app" search={{ q: "" }} className="pill-cta">
          Find your clarity
          <ArrowUpRight size={16} />
        </Link>
        <Disclaimer />
      </section>
      <footer className="landing-footer">
        <div className="footer-upper">
          <Link to="/" className="landing-brand">
            <Mark size={28} />
            Onus AI
          </Link>
          <p>
            The burden of proof
            <br />
            is on the source.
          </p>
          <div>
            <Link to="/app" search={{ q: "" }}>
              Workspace
              <ArrowUpRight size={13} />
            </Link>
            <Link to="/app/briefs" search={{ unit: "all", q: "", case: "" }}>
              Case Briefs
              <ArrowUpRight size={13} />
            </Link>
          </div>
          <div>
            <Link to="/privacy">Privacy & Data Notice</Link>
            <Link to="/terms">Terms — Study Aid Only</Link>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© 2026 Onus AI</span>
          <Disclaimer />
          <span className="mono">BUILT FOR THE CURIOUS.</span>
        </div>
      </footer>
    </div>
  );
}
