import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

export function Tabs<T extends string>({
  tabs,
  active,
  onChange,
  label,
}: {
  tabs: { id: T; label: ReactNode }[];
  active: T;
  onChange: (id: T) => void;
  label: string;
}) {
  return (
    <div className="segmented tabs" role="tablist" aria-label={label}>
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={active === t.id} className={active === t.id ? "selected" : ""} onClick={() => onChange(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function UnitSelector({
  units,
  value,
  onChange,
  allLabel = "All units",
  label = "Filter by unit",
  inlineCount = 3,
  variant = "segmented",
}: {
  units: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
  allLabel?: string;
  label?: string;
  inlineCount?: number;
  variant?: "segmented" | "pills";
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const primary = units.slice(0, inlineCount);
  const surplus = units.slice(inlineCount);
  const activeUnit = units.find((u) => u.id === value);
  const activeIsSurplus = surplus.some((u) => u.id === value);

  const pick = (id: string) => {
    onChange(id);
    setOpen(false);
  };

  return (
    <div
      ref={rootRef}
      className={`unit-selector ${variant === "pills" ? "unit-selector-pills" : "segmented unit-seg"}`}
      role="group"
      aria-label={label}
    >
      <div className="unit-selector-dropdown">
        <button
          type="button"
          className={`unit-selector-trigger ${value === "all" || activeIsSurplus ? "selected" : ""}`}
          aria-expanded={open}
          aria-haspopup="listbox"
          onClick={() => setOpen((prev) => !prev)}
        >
          <span>{activeUnit ? activeUnit.label : allLabel}</span>
          <ChevronDown size={14} className={open ? "unit-chevron open" : "unit-chevron"} />
        </button>
      </div>
      <div className="unit-selector-inline">
        <button
          type="button"
          className={value === "all" ? "selected" : ""}
          onClick={() => pick("all")}
        >
          {allLabel}
        </button>
        {primary.map((u) => (
          <button
            type="button"
            key={u.id}
            className={value === u.id ? "selected" : ""}
            onClick={() => pick(u.id)}
          >
            {u.label}
          </button>
        ))}
        {surplus.length > 0 && (
          <div className="unit-selector-surplus">
            <button
              type="button"
              className={activeIsSurplus ? "selected" : ""}
              aria-expanded={open}
              aria-haspopup="listbox"
              onClick={() => setOpen((prev) => !prev)}
            >
              <span>{activeIsSurplus && activeUnit ? activeUnit.label : `More (${surplus.length})`}</span>
              <ChevronDown size={14} className={open ? "unit-chevron open" : "unit-chevron"} />
            </button>
          </div>
        )}
      </div>
      {open && (
        <div className="unit-selector-menu" role="listbox" aria-label={label}>
          <button
            type="button"
            role="option"
            aria-selected={value === "all"}
            className={value === "all" ? "unit-menu-item unit-menu-mobile-only selected" : "unit-menu-item unit-menu-mobile-only"}
            onClick={() => pick("all")}
          >
            {allLabel}
          </button>
          {primary.map((u) => (
            <button
              type="button"
              key={u.id}
              role="option"
              aria-selected={value === u.id}
              className={value === u.id ? "unit-menu-item unit-menu-mobile-only selected" : "unit-menu-item unit-menu-mobile-only"}
              onClick={() => pick(u.id)}
            >
              {u.label}
            </button>
          ))}
          {surplus.map((u) => (
            <button
              type="button"
              key={u.id}
              role="option"
              aria-selected={value === u.id}
              className={value === u.id ? "unit-menu-item selected" : "unit-menu-item"}
              onClick={() => pick(u.id)}
            >
              {u.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
export function PageHead({ eyebrow, title, desc, right }: { eyebrow: string; title: string; desc?: string; right?: ReactNode }) {
  return (
    <>
      <span className="eyebrow">{eyebrow}</span>
      <div className="admin-title">
        <div>
          <h1>{title}</h1>
          {desc && <p className="muted page-description">{desc}</p>}
        </div>
        {right}
      </div>
    </>
  );
}
