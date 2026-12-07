import { useEffect, useRef, type ReactNode } from "react";
import { X, Loader2, ArrowUpRight } from "lucide-react";
import { Link } from "@tanstack/react-router";
export function Mark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path
        d="M16 5v21M7 10h18M10 10 5 20h10L10 10Zm12 0-5 10h10L22 10ZM10 27h12"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx="16" cy="5" r="1.5" fill="currentColor" />
    </svg>
  );
}
export function Disclaimer() {
  return <p className="disclaimer">Study aid for Kenyan law students — not legal advice.</p>;
}
export function Loading({ label = "Loading your study space…" }: { label?: string }) {
  return (
    <div className="loading" role="status">
      <Loader2 size={20} className="spin" />
      {label}
    </div>
  );
}
export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div className="empty-state">
      <h2>We couldn’t load this.</h2>
      <p>{error instanceof Error ? error.message : "Please try again."}</p>
      {retry && (
        <button className="ghost" onClick={retry}>
          Try again
        </button>
      )}
      <Link className="ghost" to="/app" search={{ q: "" }}>
        New study query
      </Link>
    </div>
  );
}
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="modal"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-heading">
        <h2>{title}</h2>
        <button className="icon-button" aria-label="Close dialog" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function External({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="source-link">
      {children}
      <ArrowUpRight size={14} />
    </a>
  );
}
