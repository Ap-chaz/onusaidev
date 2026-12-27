import { useQuery } from "@tanstack/react-query";
import { BookOpenCheck, Download, FileClock, FileText, Plus, Upload } from "lucide-react";
import { libraryApi, USE_MOCK_LIBRARY } from "@/services/library-api";
import { ErrorState, Loading } from "@/components/common";
import { formatDate } from "../shared/format";

const when = (iso: string) => formatDate(iso);

export function VaultDashboard({ onUpload }: { onUpload: () => void }) {
  const overview = useQuery({ queryKey: ["library-overview"], queryFn: libraryApi.getVaultOverview });
  const units = useQuery({ queryKey: ["library-units"], queryFn: libraryApi.getAcademicUnits });
  if (overview.isLoading) return <Loading label="Loading library overview…" />;
  if (overview.isError)
    return <ErrorState error={overview.error} retry={() => overview.refetch()} />;
  if (!overview.data) return null;
  const data = overview.data;
  const unitName = (id: string) => units.data?.find((u) => u.id === id)?.name ?? id;
  return (
    <div>
      <div className="vault-admin-head">
        <div>
          <h2 className="section-title">Academic Library overview</h2>
          <p className="muted">
            Upload, organise and publish lecture notes and learning materials by academic unit.
          </p>
        </div>
        <button className="ink-button" onClick={onUpload}>
          <Plus size={16} /> Upload Learning Material
        </button>
      </div>
      {USE_MOCK_LIBRARY && (
        <div className="admin-notice">
          <Upload size={16} aria-hidden="true" />
          <span>
            Demo phase: uploads record PDF metadata in this browser only. No file leaves your
            device, nothing is stored on a server, and the sample PDF under <code>/library</code>{" "}
            is the only previewable file. Real storage, virus scanning and access control are
            backend work.
          </span>
        </div>
      )}
      <div className="kpi-strip vault-kpis">
        <div className="kpi">
          <span className="micro">TOTAL MATERIALS</span>
          <strong>{data.totalMaterials}</strong>
        </div>
        <div className="kpi">
          <span className="micro">ACADEMIC UNITS</span>
          <div className="kpi-value">
            <strong>{data.unitsWithMaterials}</strong>
            <span className="kpi-sub">of {data.totalUnits} with materials</span>
          </div>
        </div>
        <div className="kpi">
          <span className="micro">PUBLISHED</span>
          <strong>{data.published}</strong>
        </div>
        <div className="kpi">
          <span className="micro">DRAFTS</span>
          <strong>{data.drafts}</strong>
        </div>
        <div className="kpi">
          <span className="micro">TOTAL DOWNLOADS</span>
          <strong>{data.totalDownloads}</strong>
        </div>
      </div>
      <h3 className="section-title">
        <FileClock size={15} aria-hidden="true" /> Recently uploaded
      </h3>
      {data.recentUploads.length === 0 ? (
        <p className="muted">No materials yet. Upload the first PDF to get started.</p>
      ) : (
        <ul className="vault-recent">
          {data.recentUploads.map((material) => (
            <li key={material.id}>
              <FileText size={15} aria-hidden="true" />
              <span className="vault-recent-title">{material.title}</span>
              <span className="micro">{unitName(material.unitId)}</span>
              <span className="micro">{when(material.uploadedAt)}</span>
              <span className={`tag ${material.status === "published" ? "tag-published" : "tag-draft"}`}>
                {material.status === "published" ? "Published" : "Draft"}
              </span>
              <span className="micro vault-downloads">
                <Download size={11} aria-hidden="true" /> {material.downloads}
              </span>
            </li>
          ))}
        </ul>
      )}
      {USE_MOCK_LIBRARY && (
        <p className="micro vault-footnote">
          <BookOpenCheck size={12} aria-hidden="true" /> Downloads are demo figures. A real service
          will count them server-side.
        </p>
      )}
    </div>
  );
}
