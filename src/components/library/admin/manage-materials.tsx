import { useCallback, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  Lock,
  Pencil,
  SearchX,
  Trash2,
  Upload,
  UploadCloud,
} from "lucide-react";
import { ErrorState, Loading, Modal } from "@/components/common";
import { libraryApi, USE_MOCK_LIBRARY, validatePdfFile } from "@/services/library-api";
import {
  MATERIAL_CATEGORIES,
  categoryLabel,
  emptyFilters,
  type LearningMaterial,
  type LibraryFilters,
  type MaterialAccess,
  type MaterialCategory,
} from "@/types/library";
import { formatBytes, formatDate } from "../shared/format";
import { getYearDisplayLabel, MaterialFiltersBar } from "../shared/material-filters";
import { MaterialSearch } from "../shared/material-search";
import { matchesSharedUnitCode } from "../shared/unit-codes";

const PAGE_SIZE = 8;

export function ManageMaterials({ onUpload }: { onUpload: () => void }) {
  const client = useQueryClient();
  const materials = useQuery({
    queryKey: ["library-admin-materials"],
    queryFn: () => libraryApi.getMaterials({ includeDrafts: true }),
  });
  const units = useQuery({ queryKey: ["library-units"], queryFn: libraryApi.getAcademicUnits });
  const years = useQuery({ queryKey: ["library-years"], queryFn: () => libraryApi.getYears() });
  const programmes = useQuery({
    queryKey: ["library-programmes"],
    queryFn: libraryApi.getProgrammes,
  });
  const semesters = useQuery({
    queryKey: ["library-semesters"],
    queryFn: () => libraryApi.getSemesters(),
  });
  const [filters, setFilters] = useState<LibraryFilters>(emptyFilters);
  const [page, setPage] = useState(0);
  const [details, setDetails] = useState<LearningMaterial | null>(null);
  const [editing, setEditing] = useState<LearningMaterial | null>(null);
  const [deleting, setDeleting] = useState<LearningMaterial | null>(null);

  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ["library-admin-materials"] });
    await client.invalidateQueries({ queryKey: ["library-materials"] });
    await client.invalidateQueries({ queryKey: ["library-overview"] });
    await client.invalidateQueries({ queryKey: ["library-saved"] });
  };
  const publish = useMutation({ mutationFn: libraryApi.publishMaterial, onSuccess: refresh });
  const unpublish = useMutation({ mutationFn: libraryApi.unpublishMaterial, onSuccess: refresh });
  const remove = useMutation({
    mutationFn: libraryApi.deleteMaterial,
    onSuccess: async () => {
      setDeleting(null);
      await refresh();
    },
  });

  const unitOf = useCallback(
    (id: string) => units.data?.find((unit) => unit.id === id),
    [units.data],
  );
  const yearLabel = (id: string) => years.data?.find((year) => year.id === id)?.label ?? id;
  const semesterLabel = (id: string) =>
    semesters.data?.find((semester) => semester.id === id)?.label ?? id;

  const filtered = useMemo(() => {
    const list = materials.data ?? [];
    const q = filters.q.trim().toLowerCase();
    const allYears = years.data ?? [];
    const allSemesters = semesters.data ?? [];
    const allProgs = programmes.data ?? [];

    let matchingYearIds: Set<string> | null = null;
    if (filters.yearId !== "all") {
      if (filters.programmeId !== "all") {
        matchingYearIds = new Set([filters.yearId]);
      } else {
        const selectedYear = allYears.find((y) => y.id === filters.yearId);
        if (selectedYear) {
          const label = getYearDisplayLabel(selectedYear, allProgs, true);
          matchingYearIds = new Set(
            allYears
              .filter((y) => getYearDisplayLabel(y, allProgs, true) === label)
              .map((y) => y.id),
          );
        }
      }
    }

    let matchingSemesterIds: Set<string> | null = null;
    if (filters.semesterId !== "all") {
      if (filters.programmeId !== "all") {
        matchingSemesterIds = new Set([filters.semesterId]);
      } else {
        const selectedSem = allSemesters.find((s) => s.id === filters.semesterId);
        if (selectedSem) {
          const keyOf = (s: { yearId: string; label: string }) => {
            const y = allYears.find((cand) => cand.id === s.yearId);
            const yLabel = y ? getYearDisplayLabel(y, allProgs, true) : s.yearId;
            return `${yLabel}::${s.label}`;
          };
          const targetKey = keyOf(selectedSem);
          matchingSemesterIds = new Set(
            allSemesters.filter((s) => keyOf(s) === targetKey).map((s) => s.id),
          );
        }
      }
    }

    const selectedUnit = filters.unitId !== "all" ? unitOf(filters.unitId) : undefined;

    return list.filter((material) => {
      const unit = unitOf(material.unitId);
      if (
        q &&
        !`${material.title} ${unit?.name ?? ""} ${categoryLabel(material.category)} ${material.lectureDate ?? ""}`
          .toLowerCase()
          .includes(q)
      )
        return false;
      if (filters.unitId !== "all") {
        const sameUnit =
          material.unitId === filters.unitId ||
          (filters.programmeId === "all" &&
            Boolean(selectedUnit?.code && unit?.code === selectedUnit.code)) ||
          Boolean(
            selectedUnit?.code && matchesSharedUnitCode(material.sharedUnitCode, selectedUnit.code),
          );
        if (!sameUnit) return false;
      }
      if (matchingYearIds && !matchingYearIds.has(material.yearId)) return false;
      if (matchingSemesterIds && !matchingSemesterIds.has(material.semesterId)) return false;
      if (filters.category !== "all" && material.category !== filters.category) return false;
      if (filters.access !== "all" && material.access !== filters.access) return false;
      if (filters.status !== "all" && material.status !== filters.status) return false;
      return true;
    });
  }, [materials.data, filters, unitOf, years.data, semesters.data, programmes.data]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const visible = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  if (materials.isLoading || units.isLoading || years.isLoading || semesters.isLoading)
    return <Loading label="Loading materials…" />;
  if (materials.isError)
    return <ErrorState error={materials.error} retry={() => materials.refetch()} />;

  const actionError = publish.error ?? unpublish.error ?? remove.error;
  return (
    <div>
      <div className="vault-admin-head">
        <div>
          <h2 className="section-title">Manage materials</h2>
          <p className="muted">
            {filtered.length} of {materials.data?.length ?? 0} records
            {USE_MOCK_LIBRARY ? " in this demo library." : "."}
          </p>
        </div>
        <button className="ink-button" onClick={onUpload}>
          <Upload size={16} /> Upload Learning Material
        </button>
      </div>

      <div className="vault-toolbar">
        <MaterialSearch
          value={filters.q}
          label="Search learning materials"
          onChange={(q) => {
            setPage(0);
            setFilters((prev) => ({ ...prev, q }));
          }}
        />
      </div>
      <MaterialFiltersBar
        filters={filters}
        onChange={(patch) => {
          setPage(0);
          setFilters((prev) => ({ ...prev, ...patch }));
        }}
        years={years.data ?? []}
        semesters={semesters.data ?? []}
        units={units.data ?? []}
        programmes={programmes.data ?? []}
        showStatus
        idPrefix="admin-library"
      />

      {actionError && (
        <p role="alert" className="form-error">
          {actionError.message}
        </p>
      )}

      {filtered.length === 0 ? (
        <div className="empty-state compact">
          <SearchX size={26} />
          <h2>No materials match these filters</h2>
          <p>Clear the filters or upload a new document.</p>
        </div>
      ) : (
        <div className="document-list">
          {visible.map((material) => {
            const unit = unitOf(material.unitId);
            return (
              <article className="document-card" key={material.id}>
                <span className="document-icon" aria-hidden="true">
                  <FileText size={19} />
                </span>
                <div className="document-details">
                  <div className="document-heading">
                    <h2>{material.title}</h2>
                    <span
                      className={`tag ${material.status === "published" ? "tag-published" : "tag-draft"}`}
                    >
                      {material.status === "published" ? "Published" : "Draft"}
                    </span>
                  </div>
                  <p className="document-metadata">
                    <span>{unit?.name ?? material.unitId}</span>
                    <span>{yearLabel(material.yearId)}</span>
                    <span>{semesterLabel(material.semesterId)}</span>
                    <span>{categoryLabel(material.category)}</span>
                    <span className={material.access === "premium" ? "tag tag-premium" : ""}>
                      {material.access === "premium" && <Lock size={10} aria-hidden="true" />}
                      {material.access === "premium" ? "Premium" : "Free"}
                    </span>
                  </p>
                  <p className="micro">
                    Uploaded {formatDate(material.uploadedAt)} · {material.file.name} ·{" "}
                    {formatBytes(material.file.sizeBytes)} · {material.downloads} downloads
                    {material.lectureDate ? ` · Lecture ${formatDate(material.lectureDate)}` : ""}
                  </p>
                  <div className="vault-row-actions">
                    <button className="ghost" onClick={() => setDetails(material)}>
                      <Eye size={14} /> View details
                    </button>
                    {material.previewUrl || !USE_MOCK_LIBRARY ? (
                      <Link
                        to="/app/library/material/$materialId"
                        params={{ materialId: material.id }}
                        className="ghost"
                      >
                        <FileText size={14} /> Preview PDF
                      </Link>
                    ) : (
                      <button
                        className="ghost"
                        disabled
                        title="No file is attached to this record."
                      >
                        <FileText size={14} /> Preview PDF
                      </button>
                    )}
                    <button className="ghost" onClick={() => setEditing(material)}>
                      <Pencil size={14} /> Edit
                    </button>
                    {material.status === "published" ? (
                      <button
                        className="ghost"
                        disabled={unpublish.isPending}
                        onClick={() => unpublish.mutate(material.id)}
                      >
                        Unpublish
                      </button>
                    ) : (
                      <button
                        className="ghost"
                        disabled={publish.isPending}
                        onClick={() => publish.mutate(material.id)}
                      >
                        Publish
                      </button>
                    )}
                    <button className="ghost danger" onClick={() => setDeleting(material)}>
                      <Trash2 size={14} /> Delete
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {filtered.length > PAGE_SIZE && (
        <nav className="vault-pagination" aria-label="Material pages">
          <button className="ghost" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>
            <ChevronLeft size={15} /> Previous
          </button>
          <span className="micro">
            Page {safePage + 1} of {pageCount}
          </span>
          <button
            className="ghost"
            disabled={safePage >= pageCount - 1}
            onClick={() => setPage(safePage + 1)}
          >
            Next <ChevronRight size={15} />
          </button>
        </nav>
      )}

      {details && (
        <Modal title="Material details" onClose={() => setDetails(null)}>
          <dl className="vault-details">
            <dt>Title</dt>
            <dd>{details.title}</dd>
            <dt>Description</dt>
            <dd>{details.description}</dd>
            <dt>Unit</dt>
            <dd>{unitOf(details.unitId)?.name ?? details.unitId}</dd>
            <dt>Year / semester</dt>
            <dd>
              {yearLabel(details.yearId)} · {semesterLabel(details.semesterId)}
            </dd>
            <dt>Category</dt>
            <dd>{categoryLabel(details.category)}</dd>
            <dt>Access</dt>
            <dd>{details.access === "premium" ? "Premium" : "Free"}</dd>
            <dt>Status</dt>
            <dd>{details.status === "published" ? "Published" : "Draft"}</dd>
            <dt>Lecture date</dt>
            <dd>{details.lectureDate ? formatDate(details.lectureDate) : "Not set"}</dd>
            <dt>File</dt>
            <dd>
              {details.file.name} · {formatBytes(details.file.sizeBytes)} · PDF
            </dd>
            <dt>Uploaded</dt>
            <dd>{formatDate(details.uploadedAt)}</dd>
            <dt>Downloads</dt>
            <dd>
              {details.downloads}
              {USE_MOCK_LIBRARY ? " (demo figure)" : ""}
            </dd>
          </dl>
          {USE_MOCK_LIBRARY && (
            <p className="micro">
              This record stores metadata only. No document file is held by the demo.
            </p>
          )}
          <button className="ghost" onClick={() => setDetails(null)}>
            Close
          </button>
        </Modal>
      )}

      {editing && (
        <EditMaterialModal
          material={editing}
          units={units.data ?? []}
          years={years.data ?? []}
          semesters={semesters.data ?? []}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await refresh();
          }}
        />
      )}

      {deleting && (
        <Modal title="Delete this material?" onClose={() => setDeleting(null)}>
          <p>
            “{deleting.title}” will be removed from the library records.
            {USE_MOCK_LIBRARY &&
              " This demo deletes the mock record only, not a stored file, because no storage exists yet."}
          </p>
          {remove.isError && (
            <p role="alert" className="form-error">
              {remove.error.message}
            </p>
          )}
          <div className="vault-form-actions">
            <button className="ghost" onClick={() => setDeleting(null)} disabled={remove.isPending}>
              Cancel
            </button>
            <button
              className="ink-button"
              disabled={remove.isPending}
              onClick={() => remove.mutate(deleting.id)}
            >
              {remove.isPending ? "Deleting…" : "Delete record"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function EditMaterialModal({
  material,
  units,
  years,
  semesters,
  onClose,
  onSaved,
}: {
  material: LearningMaterial;
  units: { id: string; name: string; yearId: string; semesterId: string; programmeId: string }[];
  years: { id: string; label: string; programmeId: string }[];
  semesters: { id: string; label: string; yearId: string }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(material.title);
  const [description, setDescription] = useState(material.description);
  const [unitId, setUnitId] = useState(material.unitId);
  const [shareAcrossSchools, setShareAcrossSchools] = useState(Boolean(material.sharedUnitCode));
  const [category, setCategory] = useState<MaterialCategory>(material.category);
  const [access, setAccess] = useState<MaterialAccess>(material.access);
  const [lectureDate, setLectureDate] = useState(material.lectureDate ?? "");
  const [replacement, setReplacement] = useState<File | null>(null);
  const [fileError, setFileError] = useState("");

  const save = useMutation({
    mutationFn: async () => {
      const unit = units.find((candidate) => candidate.id === unitId);
      if (!unit) throw new Error("Choose the academic unit for this material.");
      const updated = await libraryApi.updateMaterial(material.id, {
        title,
        description,
        unitId,
        programmeId: unit.programmeId,
        yearId: unit.yearId,
        semesterId: unit.semesterId,
        shareAcrossSchools,
        category,
        access,
        lectureDate,
      });
      if (replacement)
        return libraryApi.replaceMaterialFile(
          material.id,
          {
            name: replacement.name,
            sizeBytes: replacement.size,
            mimeType: "application/pdf",
          },
          replacement,
        );
      return updated;
    },
    onSuccess: onSaved,
  });

  return (
    <Modal title="Edit document metadata" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        <label>
          Document title
          <input value={title} onChange={(event) => setTitle(event.target.value)} required />
        </label>
        <label>
          Document description
          <textarea
            rows={3}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            required
          />
        </label>
        <label>
          Academic unit
          <select value={unitId} onChange={(event) => setUnitId(event.target.value)}>
            {units.map((unit) => (
              <option key={unit.id} value={unit.id}>
                {unit.name} · {years.find((year) => year.id === unit.yearId)?.label ?? ""} ·{" "}
                {semesters.find((semester) => semester.id === unit.semesterId)?.label ?? ""}
              </option>
            ))}
          </select>
        </label>
        <label className="vault-checkbox">
          <input
            type="checkbox"
            checked={shareAcrossSchools}
            onChange={(event) => setShareAcrossSchools(event.target.checked)}
          />
          <span>Share across all law schools with this unit</span>
        </label>
        <div className="form-row">
          <label>
            Category
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value as MaterialCategory)}
            >
              {MATERIAL_CATEGORIES.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Access
            <select
              value={access}
              onChange={(event) => setAccess(event.target.value as MaterialAccess)}
            >
              <option value="free">Free</option>
              <option value="premium">Premium</option>
            </select>
          </label>
        </div>
        <label>
          Lecture date <span className="muted">(optional)</span>
          <input
            type="date"
            value={lectureDate}
            onChange={(event) => setLectureDate(event.target.value)}
          />
        </label>
        <label>
          Replace PDF <span className="muted">(optional)</span>
          <input
            type="file"
            accept="application/pdf,.pdf"
            onChange={(event) => {
              const picked = event.currentTarget.files?.[0] ?? null;
              if (!picked) {
                setReplacement(null);
                setFileError("");
                return;
              }
              const error = validatePdfFile(picked);
              if (error) {
                setReplacement(null);
                setFileError(error);
                event.currentTarget.value = "";
                return;
              }
              setFileError("");
              setReplacement(picked);
            }}
          />
        </label>
        <p className="micro">Current file: {material.file.name}</p>
        {replacement && (
          <p className="micro">
            <UploadCloud size={12} aria-hidden="true" /> Will replace metadata with{" "}
            {replacement.name} ({formatBytes(replacement.size)}).
          </p>
        )}
        {fileError && (
          <p role="alert" className="form-error">
            {fileError}
          </p>
        )}
        {save.isError && (
          <p role="alert" className="form-error">
            {save.error.message}
          </p>
        )}
        <div className="vault-form-actions">
          <button type="button" className="ghost" onClick={onClose} disabled={save.isPending}>
            Cancel
          </button>
          <button className="ink-button" type="submit" disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save changes"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
