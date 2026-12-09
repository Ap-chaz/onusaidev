import { Bookmark } from "lucide-react";
import type { LearningMaterial } from "@/types/library";
import { MaterialCard } from "../shared/material-card";

export function SavedMaterials({
  materials,
  unitName,
  savedIds,
  premiumUnlocked,
  onToggleSave,
  saving,
}: {
  materials: LearningMaterial[];
  unitName: (unitId: string) => string;
  savedIds: string[];
  premiumUnlocked: boolean;
  onToggleSave: (id: string, saved: boolean) => void;
  saving: boolean;
}) {
  if (!materials.length)
    return (
      <div className="empty-state compact">
        <Bookmark size={26} />
        <h2>No saved materials yet</h2>
        <p>Use Save on any document to keep it on your shelf. Saves stay in this browser for the demo.</p>
      </div>
    );
  return (
    <div className="material-grid">
      {materials.map((material) => (
        <MaterialCard
          key={material.id}
          material={material}
          unitName={unitName(material.unitId)}
          saved={savedIds.includes(material.id)}
          locked={material.access === "premium" && !premiumUnlocked}
          saving={saving}
          onToggleSave={() => onToggleSave(material.id, true)}
        />
      ))}
    </div>
  );
}
