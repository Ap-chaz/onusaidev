import { ChevronRight } from "lucide-react";
import {
  MATERIAL_CATEGORIES,
  type AcademicUnit,
  type LearningMaterial,
  type LibraryFilters,
} from "@/types/library";
import { MaterialCard } from "../shared/material-card";

export function UnitMaterials({
  unit,
  programmeName,
  yearLabel,
  semesterLabel,
  materials,
  total,
  filters,
  onFilterChange,
  savedIds,
  premiumUnlocked,
  onToggleSave,
  saving,
}: {
  unit: AcademicUnit;
  programmeName: string;
  yearLabel: string;
  semesterLabel: string;
  materials: LearningMaterial[];
  total: number;
  filters: LibraryFilters;
  onFilterChange: (patch: Partial<LibraryFilters>) => void;
  savedIds: string[];
  premiumUnlocked: boolean;
  onToggleSave: (id: string, saved: boolean) => void;
  saving: boolean;
}) {
  return (
    <div className="vault-unit">
      <nav className="vault-breadcrumbs" aria-label="Library location">
        <button className="vault-crumb" onClick={() => onFilterChange({ unitId: "all" })}>
          Academic Library
        </button>
        <ChevronRight size={12} aria-hidden="true" />
        <span>{programmeName}</span>
        <ChevronRight size={12} aria-hidden="true" />
        <span>{yearLabel}</span>
        <ChevronRight size={12} aria-hidden="true" />
        <span>{semesterLabel}</span>
        <ChevronRight size={12} aria-hidden="true" />
        <span aria-current="page" className="vault-crumb-active">
          {unit.name}
        </span>
      </nav>

      <header className="vault-unit-head">
        <span className="micro">{unit.code}</span>
        <h2>{unit.name}</h2>
        <p className="muted">{unit.description}</p>
        <p className="micro">
          {yearLabel} · {semesterLabel} · {total} material{total === 1 ? "" : "s"} · PDF documents
          {unit.sample ? " · sample unit" : ""}
        </p>
      </header>

      {(filters.category !== "all" || filters.access !== "all" || filters.q) && (
        <button className="ghost vault-clear" onClick={() => onFilterChange({ category: "all", access: "all", q: "" })}>
          Clear category, access and search filters
        </button>
      )}

      {materials.length === 0 ? (
        <div className="empty-state compact">
          <h2>No materials match yet</h2>
          <p>This unit has no published documents for the current filters.</p>
        </div>
      ) : (
        MATERIAL_CATEGORIES.map((category) => {
          const items = materials.filter((material) => material.category === category.id);
          if (!items.length) return null;
          return (
            <section className="vault-group" key={category.id} aria-label={category.label}>
              <h3 className="vault-group-title">
                {category.label} <span className="micro">{items.length}</span>
              </h3>
              <div className="material-grid">
                {items.map((material) => (
                  <MaterialCard
                    key={material.id}
                    material={material}
                    unitName={unit.name}
                    saved={savedIds.includes(material.id)}
                    locked={material.access === "premium" && !premiumUnlocked}
                    saving={saving}
                    onToggleSave={() => onToggleSave(material.id, savedIds.includes(material.id))}
                  />
                ))}
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
