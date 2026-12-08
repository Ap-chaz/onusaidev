import type { ReactNode } from "react";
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
