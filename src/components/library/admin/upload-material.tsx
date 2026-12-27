import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { FileText, Paperclip, Trash2, UploadCloud } from "lucide-react";
import { Modal } from "@/components/common";
import {
  MAX_PDF_BYTES,
  USE_MOCK_LIBRARY,
  libraryApi,
  validatePdfFile,
} from "@/services/library-api";
import {
  MATERIAL_CATEGORIES,
  type LearningMaterial,
  type MaterialAccess,
  type MaterialFile,
} from "@/types/library";
import { formatBytes } from "../shared/format";

const initialForm = {
  institutionId: "",
  title: "",
  description: "",
  programmeId: "llb",
  yearId: "llb-y1",
  semesterId: "llb-y1-s1",
  unitId: "contract",
  shareAcrossSchools: false,
  category: "complete_unit_notes",
  access: "free" as MaterialAccess,
  lectureDate: "",
};

export function UploadMaterial({
  onClose,
  onUploaded,
}: {
  onClose: () => void;
  onUploaded: (material: LearningMaterial) => void;
}) {
  const institutions = useQuery({
    queryKey: ["library-institutions"],
    queryFn: libraryApi.getInstitutions,
  });
  const programmes = useQuery({
    queryKey: ["library-programmes"],
    queryFn: libraryApi.getProgrammes,
  });
  const years = useQuery({ queryKey: ["library-years"], queryFn: () => libraryApi.getYears() });
  const semesters = useQuery({
    queryKey: ["library-semesters"],
    queryFn: () => libraryApi.getSemesters(),
  });
  const units = useQuery({ queryKey: ["library-units"], queryFn: libraryApi.getAcademicUnits });
  const formRef = useRef<HTMLFormElement>(null);
  const [form, setForm] = useState(initialForm);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState("");
  const [formError, setFormError] = useState("");
  const [progress, setProgress] = useState(0);
  const set = (patch: Partial<typeof initialForm>) => setForm((prev) => ({ ...prev, ...patch }));

  // Align initial mock defaults with the loaded (possibly live UUID) hierarchy.
  useEffect(() => {
    const insts = institutions.data ?? [];
    const progs = programmes.data ?? [];
    const allYears = years.data ?? [];
    const allSemesters = semesters.data ?? [];
    const allUnits = units.data ?? [];
    if (!progs.length) return;
    setForm((prev) => {
      const institutionId = insts.some((i) => i.id === prev.institutionId)
        ? prev.institutionId
        : (insts[0]?.id ?? "");
      const instProgs = institutionId
        ? progs.filter((p) => !p.institutionId || p.institutionId === institutionId)
        : progs;
      const programmeId = instProgs.some((p) => p.id === prev.programmeId)
        ? prev.programmeId
        : (instProgs[0]?.id ?? prev.programmeId);
      const progYears = allYears.filter((y) => y.programmeId === programmeId);
      const yearId = progYears.some((y) => y.id === prev.yearId)
        ? prev.yearId
        : (progYears[0]?.id ?? prev.yearId);
      const yearSemesters = allSemesters.filter((s) => s.yearId === yearId);
      const semesterId = yearSemesters.some((s) => s.id === prev.semesterId)
        ? prev.semesterId
        : (yearSemesters[0]?.id ?? prev.semesterId);
      const semUnits = allUnits.filter(
        (u) => u.programmeId === programmeId && u.yearId === yearId && u.semesterId === semesterId,
      );
      const unitId = semUnits.some((u) => u.id === prev.unitId)
        ? prev.unitId
        : (semUnits[0]?.id ?? "");
      if (
        institutionId === prev.institutionId &&
        programmeId === prev.programmeId &&
        yearId === prev.yearId &&
        semesterId === prev.semesterId &&
        unitId === prev.unitId
      ) {
        return prev;
      }
      return { ...prev, institutionId, programmeId, yearId, semesterId, unitId };
    });
  }, [institutions.data, programmes.data, years.data, semesters.data, units.data]);

  const programmeOptions = useMemo(() => {
    const all = programmes.data ?? [];
    if (!form.institutionId) return all;
    return all.filter((p) => !p.institutionId || p.institutionId === form.institutionId);
  }, [programmes.data, form.institutionId]);
  const yearOptions = (years.data ?? []).filter((year) => year.programmeId === form.programmeId);
  const semesterOptions = (semesters.data ?? []).filter((s) => s.yearId === form.yearId);
  const unitOptions = (units.data ?? []).filter(
    (unit) =>
      unit.programmeId === form.programmeId &&
      unit.yearId === form.yearId &&
      unit.semesterId === form.semesterId,
  );
  const selectedUnit = useMemo(
    () => (units.data ?? []).find((unit) => unit.id === form.unitId),
    [units.data, form.unitId],
  );

  const upload = useMutation({
    mutationFn: (status: "draft" | "published") => {
      if (!file) throw new Error("Choose a PDF file to upload.");
      const metadata: MaterialFile = {
        name: file.name,
        sizeBytes: file.size,
        mimeType: "application/pdf",
      };
      return libraryApi.uploadMaterial(
        {
          title: form.title,
          description: form.description,
          programmeId: form.programmeId,
          yearId: form.yearId,
          semesterId: form.semesterId,
          unitId: form.unitId,
          shareAcrossSchools: form.shareAcrossSchools,
          category: form.category as LearningMaterial["category"],
          access: form.access,
          status,
          ...(form.lectureDate ? { lectureDate: form.lectureDate } : {}),
          file: metadata,
          rawFile: file,
        },
        setProgress,
      );
    },
    onSuccess: (material) => {
      setProgress(0);
      onUploaded(material);
    },
  });

  function chooseFile(input: HTMLInputElement) {
    const picked = input.files?.[0] ?? null;
    upload.reset();
    setProgress(0);
    if (!picked) {
      setFile(null);
      setFileError("");
      return;
    }
    const error = validatePdfFile(picked);
    if (error) {
      setFile(null);
      setFileError(error);
      input.value = "";
      return;
    }
    setFileError("");
    setFile(picked);
  }

  function submit(status: "draft" | "published") {
    upload.reset();
    setFormError("");
    if (formRef.current && !formRef.current.reportValidity()) return;
    if (form.title.trim().length < 2) {
      setFormError("Enter a document title (at least 2 characters).");
      return;
    }
    if (form.description.trim().length < 2) {
      setFormError("Enter a short document description (at least 2 characters).");
      return;
    }
    if (!form.unitId) {
      setFormError("Choose an academic unit.");
      return;
    }
    if (!file) {
      setFileError("Choose a PDF file before you save or publish.");
      return;
    }
    const error = validatePdfFile(file);
    if (error) {
      setFileError(error);
      return;
    }
    upload.mutate(status);
  }

  const busy = upload.isPending;
  return (
    <Modal title="Upload learning material" onClose={busy ? () => undefined : onClose}>
      <p className="muted">
        {USE_MOCK_LIBRARY
          ? "PDF documents only. The demo records the file name, size and metadata in this browser; it does not upload the file."
          : "PDF documents only. Files are validated, scanned, and stored privately."}
      </p>
      <form
        ref={formRef}
        onSubmit={(event) => {
          event.preventDefault();
          submit("draft");
        }}
      >
        <label>
          Document title
          <input
            value={form.title}
            onChange={(event) => set({ title: event.target.value })}
            maxLength={160}
            required
            placeholder="e.g. Lecture 05 — Mistake and frustration"
          />
        </label>
        <label>
          Document description
          <textarea
            rows={3}
            value={form.description}
            onChange={(event) => set({ description: event.target.value })}
            maxLength={600}
            required
            placeholder="A short summary shown to students in the library."
          />
        </label>

        <fieldset className="vault-fieldset">
          <legend>Academic placement</legend>
          {(institutions.data ?? []).length > 0 && (
            <label>
              Law School
              <select
                value={form.institutionId}
                onChange={(event) => {
                  const institutionId = event.target.value;
                  const instProgs = (programmes.data ?? []).filter(
                    (p) => !p.institutionId || p.institutionId === institutionId,
                  );
                  const programmeId = instProgs[0]?.id ?? "";
                  const yearId =
                    (years.data ?? []).find((y) => y.programmeId === programmeId)?.id ?? "";
                  const semesterId =
                    (semesters.data ?? []).find((s) => s.yearId === yearId)?.id ?? "";
                  const unitId =
                    (units.data ?? []).find(
                      (unit) =>
                        unit.programmeId === programmeId &&
                        unit.yearId === yearId &&
                        unit.semesterId === semesterId,
                    )?.id ?? "";
                  set({ institutionId, programmeId, yearId, semesterId, unitId });
                }}
              >
                {(institutions.data ?? []).map((inst) => (
                  <option key={inst.id} value={inst.id}>
                    {inst.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="form-row">
            <label>
              Academic programme
              <select
                value={form.programmeId}
                onChange={(event) => {
                  const programmeId = event.target.value;
                  const nextYear = (years.data ?? []).find(
                    (year) => year.programmeId === programmeId,
                  );
                  const yearId = nextYear?.id ?? "";
                  const semesterId =
                    (semesters.data ?? []).find((s) => s.yearId === yearId)?.id ?? "";
                  const unitId =
                    (units.data ?? []).find(
                      (unit) => unit.yearId === yearId && unit.semesterId === semesterId,
                    )?.id ?? "";
                  set({ programmeId, yearId, semesterId, unitId });
                }}
              >
                {programmeOptions.map((programme) => (
                  <option key={programme.id} value={programme.id}>
                    {programme.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Academic year
              <select
                value={form.yearId}
                onChange={(event) => {
                  const yearId = event.target.value;
                  const semesterId =
                    (semesters.data ?? []).find((s) => s.yearId === yearId)?.id ?? "";
                  const unitId =
                    (units.data ?? []).find(
                      (unit) => unit.yearId === yearId && unit.semesterId === semesterId,
                    )?.id ?? "";
                  set({ yearId, semesterId, unitId });
                }}
              >
                {yearOptions.map((year) => (
                  <option key={year.id} value={year.id}>
                    {year.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="form-row">
            <label>
              Semester
              <select
                value={form.semesterId}
                onChange={(event) => {
                  const semesterId = event.target.value;
                  const unitId =
                    (units.data ?? []).find(
                      (unit) => unit.yearId === form.yearId && unit.semesterId === semesterId,
                    )?.id ?? "";
                  set({ semesterId, unitId });
                }}
              >
                {semesterOptions.map((semester) => (
                  <option key={semester.id} value={semester.id}>
                    {semester.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Academic unit
              <select
                value={form.unitId}
                onChange={(event) => set({ unitId: event.target.value })}
                required
              >
                {unitOptions.length === 0 && (
                  <option value="">No units in this semester yet</option>
                )}
                {unitOptions.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.name}
                    {unit.sample ? " (sample unit)" : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="vault-checkbox">
            <input
              type="checkbox"
              checked={form.shareAcrossSchools}
              onChange={(event) => set({ shareAcrossSchools: event.target.checked })}
            />
            <span>
              Share across all law schools with this unit ({selectedUnit?.code ?? "same unit"})
            </span>
          </label>
        </fieldset>

        <div className="form-row">
          <label>
            Material category
            <select
              value={form.category}
              onChange={(event) => set({ category: event.target.value })}
            >
              {MATERIAL_CATEGORIES.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Access classification
            <select
              value={form.access}
              onChange={(event) => set({ access: event.target.value as MaterialAccess })}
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
            value={form.lectureDate}
            onChange={(event) => set({ lectureDate: event.target.value })}
          />
        </label>

        <div className="vault-file-field">
          <span className="vault-field-label">PDF file</span>
          <label className="vault-file-picker">
            <Paperclip size={15} aria-hidden="true" />
            Choose PDF
            <input
              type="file"
              accept="application/pdf,.pdf"
              onClick={(event) => {
                event.currentTarget.value = "";
              }}
              onChange={(event) => chooseFile(event.currentTarget)}
              disabled={busy}
            />
          </label>
          {file ? (
            <div className="vault-selected-file">
              <FileText size={16} aria-hidden="true" />
              <span>{file.name}</span>
              <span className="mono">{formatBytes(file.size)}</span>
              <button
                type="button"
                className="icon-button"
                aria-label="Remove selected file"
                disabled={busy}
                onClick={() => {
                  setFile(null);
                  setProgress(0);
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ) : (
            <p className="micro">PDF only · up to {formatBytes(MAX_PDF_BYTES)}</p>
          )}
          {fileError && (
            <p role="alert" className="form-error">
              {fileError}
            </p>
          )}
        </div>

        {busy && (
          <div className="vault-progress">
            <div
              className="bar"
              role="progressbar"
              aria-label="Upload progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
            >
              <span style={{ width: `${progress}%` }} />
            </div>
            <p className="micro" role="status">
              Sending metadata… {progress}%
            </p>
          </div>
        )}

        {selectedUnit && (
          <p className="micro">
            Will appear under {selectedUnit.name}, {selectedUnit.code}
            {selectedUnit.sample ? " (sample unit)" : ""}.
          </p>
        )}
        {(formError || upload.isError) && (
          <p role="alert" className="form-error">
            {formError || upload.error?.message}
          </p>
        )}
        <div className="vault-form-actions">
          <button type="button" className="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="ghost" disabled={busy} onClick={() => submit("draft")}>
            <UploadCloud size={15} /> Save as draft
          </button>
          <button
            type="button"
            className="ink-button"
            disabled={busy}
            onClick={() => submit("published")}
          >
            {busy ? "Uploading…" : "Publish"}
          </button>
        </div>
        {USE_MOCK_LIBRARY && (
          <p className="micro">
            “Uploading” here is a simulated progress bar. The backend phase adds real storage.
          </p>
        )}
      </form>
    </Modal>
  );
}
