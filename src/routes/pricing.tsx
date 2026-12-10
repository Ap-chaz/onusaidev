import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { pageHead } from "@/lib/onus";
import { useAuth } from "@/components/auth";
import { Disclaimer, Mark } from "@/components/common";
import { PricingView } from "@/components/pricing-view";

export const Route = createFileRoute("/pricing")({
  head: () => pageHead("Plans & Pricing"),
  component: PublicPricing,
});

function PublicPricing() {
  const { user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className="landing">
      <header className="landing-nav scrolled">
        <Link to="/" className="landing-brand">
          <Mark size={26} />
          <span>Onus AI</span>
        </Link>
        <nav aria-label="Main navigation">
          <Link to="/">Home</Link>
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
        <Link to="/" onClick={() => setMenuOpen(false)}>Home</Link>
        <Link to="/pricing" onClick={() => setMenuOpen(false)}>Pricing</Link>
        <Link to={user ? "/app" : "/login"} search={{ q: "" }} onClick={() => setMenuOpen(false)}>
          {user ? "Workspace" : "Log in"}
        </Link>
      </nav>
      <main className="public-pricing-main">
        <PricingView />
      </main>
      <footer className="app-footer">
        <Disclaimer />
        <span className="micro">
          <a href="tel:+254714637437">+254 714 637 437</a> ·{" "}
          <a href="mailto:onusai.dev@gmail.com">onusai.dev@gmail.com</a> · Made with ❤️ by{" "}
          <a href="https://www.alvaninc.co.ke" target="_blank" rel="noopener noreferrer">
            AlvanInc
          </a>
        </span>
      </footer>
    </div>
  );
}
