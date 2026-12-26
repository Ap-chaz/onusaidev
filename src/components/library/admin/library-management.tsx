import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { LayoutDashboard, LibraryBig, ShieldCheck } from "lucide-react";
import { Tabs } from "@/components/layout/tabs";
import { USE_MOCK_LIBRARY } from "@/services/library-api";
import type { LearningMaterial } from "@/types/library";
import { VaultDashboard } from "./vault-dashboard";
import { ManageMaterials } from "./manage-materials";
import { ReviewQueue } from "./review-queue";
import { UploadMaterial } from "./upload-material";

type AdminLibraryTab = "overview" | "review" | "materials";

export function LibraryManagement() {
  const [tab, setTab] = useState<AdminLibraryTab>("overview");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const client = useQueryClient();

  async function afterUpload(material: LearningMaterial) {
    setUploadOpen(false);
    setNotice(
      `“${material.title}” was ${material.status === "published" ? "published to the library" : "saved as a draft"}.${USE_MOCK_LIBRARY ? " Demo record only — no file was uploaded to a server." : ""}`,
    );
    setTab("materials");
    for (const key of ["library-admin-materials", "library-materials", "library-overview"])
      await client.invalidateQueries({ queryKey: [key] });
  }

  return (
    <section aria-label="Academic Library management">
      <Tabs<AdminLibraryTab>
        label="Academic Library sections"
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "overview", label: (<><LayoutDashboard size={14} /> Overview</>) },
          { id: "review", label: (<><ShieldCheck size={14} /> Review queue</>) },
          { id: "materials", label: (<><LibraryBig size={14} /> Manage materials</>) },
        ]}
      />
      <div className="tab-body">
        {notice && (
          <p role="status" className="form-notice vault-notice">
            {notice}
          </p>
        )}
        {USE_MOCK_LIBRARY && (
          <p className="micro vault-demo-caption">
            Demo data: academic structure and downloads are samples. Files are not uploaded or
            stored.
          </p>
        )}
        {tab === "overview" && <VaultDashboard onUpload={() => setUploadOpen(true)} />}
        {tab === "review" && <ReviewQueue />}
        {tab === "materials" && <ManageMaterials onUpload={() => setUploadOpen(true)} />}
      </div>
      {uploadOpen && (
        <UploadMaterial onClose={() => setUploadOpen(false)} onUploaded={afterUpload} />
      )}
    </section>
  );
}
