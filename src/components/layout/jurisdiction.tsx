import { useState } from "react";
import { Globe } from "lucide-react";

const OTHERS = ["Uganda", "Tanzania", "Ghana", "Nigeria"];
/** Country-agnostic jurisdiction selector: Kenya is live, others reuse the same engine later. */
export function JurisdictionPill() {
  const [open, setOpen] = useState(false);
  return (
    <div className="jurisdiction">
      <button
        className="jurisdiction-pill"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen(!open)}
      >
        <Globe size={13} />
        Kenya <span className="status-chip">Active</span>
      </button>
      {open && (
        <ul className="jurisdiction-menu" role="listbox" aria-label="Jurisdiction">
          <li role="option" aria-selected="true">
            Kenya <span className="status-chip">Active</span>
          </li>
          {OTHERS.map((c) => (
            <li key={c} role="option" aria-selected="false" aria-disabled="true">
              {c}
              <small>Coming Soon — Same Engine, Local Corpus</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
