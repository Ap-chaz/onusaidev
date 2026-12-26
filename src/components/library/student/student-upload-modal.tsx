import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { FileText, Paperclip, Trash2, UploadCloud } from "lucide-react";
import { Modal } from "@/components/common";
import { MAX_PDF_BYTES, libraryApi, validatePdfFile } from "@/services/library-api";
import {
  MATERIAL_CATEGORIES,
  type AcademicProgramme,
  type AcademicUnit,
  type AcademicYear,
  type Institution,
  type LearningMaterial,
  type MaterialCategory,
  type Semester,
} from "@/types/library";
import { formatBytes } from "../shared/format";

export function StudentUploadModal({
  institutions,
  programmes,
  years,
  semesters,
  units,
  defaultInstitutionId,
  defaultUnitId,
  onClose,
  onUploaded,
}: {
  institutions: Institution[];
  programmes: AcademicProgramme[];
  years: AcademicYear[];
  semesters: Semester[];
  units: AcademicUnit[];
  defaultInstitutionId: string;
  defaultUnitId?: string | undefined;
  onClose: () => void;
  onUploaded: (material: LearningMaterial) => void;
}) {
  const initialUnit = units.find((u) => u.id === defaultUnitId);
  const initialInstitutionId =
    initialUnit?.institutionId ??
    (defaultInstitutionId !== "all" ? defaultInstitutionId : (institutions[0]?.id ?? ""));

  const [institutionId, setInstitutionId] = useState(initialInstitutionId);
  const [programmeId, setProgrammeId] = useState(initialUnit?.programmeId ?? "");
  const [yearId, setYearId] = useState(initialUnit?.yearId ?? "");
  const [semesterId, setSemesterId] = useState(initialUnit?.semesterId ?? "");
  const [unitId, setUnitId] = useState(initialUnit?.id ?? "");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<MaterialCategory>("daily_lecture_notes");
  const [lectureDate, setLectureDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState("");
  const [formError, setFormError] = useState("");
  const [progress, setProgress] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const instProgrammes = useMemo(
    () =>
      institutionId
        ? programmes.filter((p) => !p.institutionId || p.institutionId === institutionId)
        : programmes,
    [institutionId, programmes],
  );

  useEffect(() => {
    if (!instProgrammes.length) {
      setProgrammeId("");
      return;
    }
    if (!instProgrammes.some((p) => p.id === programmeId)) {
      setProgrammeId(instProgrammes[0]?.id ?? "");
    }
  }, [instProgrammes, programmeId]);

  const progYears = useMemo(
    () => years.filter((y) => y.programmeId === programmeId),
    [years, programmeId],
  );

  useEffect(() => {
    if (!progYears.length) {
      setYearId("");
      return;
    }
    if (!progYears.some((y) => y.id === yearId)) {
      setYearId(progYears[0]?.id ?? "");
    }
  }, [progYears, yearId]);

  const yearSemesters = useMemo(
    () => semesters.filter((s) => s.yearId === yearId),
    [semesters, yearId],
  );

  useEffect(() => {
    if (!yearSemesters.length) {
      setSemesterId("");
      return;
    }
    if (!yearSemesters.some((s) => s.id === semesterId)) {
      setSemesterId(yearSemesters[0]?.id ?? "");
    }
  }, [yearSemesters, semesterId]);

  const semUnits = useMemo(
    () =>
      units.filter(
        (u) => u.programmeId === programmeId && u.yearId === yearId && u.semesterId === semesterId,
      ),
    [units, programmeId, yearId, semesterId],
  );

  useEffect(() => {
    if (!semUnits.length) {
      setUnitId("");
      return;
    }
    if (!semUnits.some((u) => u.id === unitId)) {
      setUnitId(semUnits[0]?.id ?? "");
    }
  }, [semUnits, unitId]);

  const upload = useMutation({
    mutationFn: () => {
      if (!file) throw new Error("Choose a PDF file to upload.");
      return libraryApi.uploadStudentMaterial(
        {
          title: title.trim(),
          description: description.trim(),
          unitId,
          category,
          ...(lectureDate ? { lectureDate } : {}),
          rawFile: file,
        },
        setProgress,
      );
    },
    onSuccess: (created) => {
      onUploaded(created);
      onClose();
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : "Could not upload notes.");
      setProgress(0);
    },
  });

  const handleFileChange = (picked: File | null) => {
    setFileError("");
    setFormError("");
    if (!picked) {
      setFile(null);
      return;
    }
    const err = validatePdfFile(picked);
    if (err) {
      setFileError(err);
      setFile(null);
      return;
    }
    setFile(picked);
    if (!title.trim()) {
      setTitle(picked.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").slice(0, 120));
    }
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setFormError("");
    if (!unitId) {
      setFormError("Select a law school, year, semester, and unit.");
      return;
    }
    if (title.trim().length < 2) {
      setFormError("Enter a clear title (at least 2 characters).");
      return;
    }
    if (description.trim().length < 2) {
      setFormError("Add a short description of what these notes cover.");
      return;
    }
    if (!file) {
      setFormError("Attach a PDF file first.");
      return;
    }
    upload.mutate();
  };

  return (
    <Modal title="Upload Lecture Notes" onClose={onClose}>
      <form className="form-grid" onSubmit={submit}>
        <p className="muted" style={{ marginTop: 0 }}>
          Share your daily lecture notes or study PDF with your law school. Submitted notes are
          reviewed by an admin before publishing to the Academic Library and Onus AI Tutor Chat.
        </p>

        <div className="field-row">
          <label className="field">
            <span>Law School</span>
            <select
              value={institutionId}
              onChange={(e) => setInstitutionId(e.target.value)}
              disabled={upload.isPending}
            >
              {institutions.map((inst) => (
                <option key={inst.id} value={inst.id}>
                  {inst.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Programme</span>
            <select
              value={programmeId}
              onChange={(e) => setProgrammeId(e.target.value)}
              disabled={upload.isPending}
            >
              {instProgrammes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="field-row">
          <label className="field">
            <span>Year</span>
            <select
              value={yearId}
              onChange={(e) => setYearId(e.target.value)}
              disabled={upload.isPending}
            >
              {progYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Semester</span>
            <select
              value={semesterId}
              onChange={(e) => setSemesterId(e.target.value)}
              disabled={upload.isPending}
            >
              {yearSemesters.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Unit</span>
            <select
              value={unitId}
              onChange={(e) => setUnitId(e.target.value)}
              disabled={upload.isPending}
            >
              {semUnits.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.code} — {u.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="field-row">
          <label className="field">
            <span>Category</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as MaterialCategory)}
              disabled={upload.isPending}
            >
              {MATERIAL_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Lecture Date (optional)</span>
            <input
              type="date"
              value={lectureDate}
              onChange={(e) => setLectureDate(e.target.value)}
              disabled={upload.isPending}
            />
          </label>
        </div>

        <label className="field">
          <span>Title</span>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Law of Torts — Vicarious Liability (Lecture 6)"
            maxLength={160}
            required
            disabled={upload.isPending}
          />
        </label>

        <label className="field">
          <span>Description</span>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Briefly describe the cases, statutes, or lecture topics covered..."
            maxLength={600}
            required
            disabled={upload.isPending}
          />
        </label>

        <div className="field">
          <span>PDF Document (max {Math.round(MAX_PDF_BYTES / (1024 * 1024))} MB)</span>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            style={{ display: "none" }}
            onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
          />
          {file ? (
            <div className="upload-file-row">
              <FileText size={16} style={{ flexShrink: 0 }} />
              <span>
                {file.name} ({formatBytes(file.size)})
              </span>
              <button
                type="button"
                className="ghost upload-remove-btn"
                onClick={() => setFile(null)}
                disabled={upload.isPending}
              >
                <Trash2 size={14} /> Remove
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="ghost upload-choose-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={upload.isPending}
            >
              <Paperclip size={14} /> Choose PDF file
            </button>
          )}
          {fileError && <p className="field-error">{fileError}</p>}
        </div>

        {upload.isPending && progress > 0 && (
          <p className="muted">Uploading & scanning PDF… {progress}%</p>
        )}
        {formError && <p className="field-error">{formError}</p>}

        <div className="modal-actions">
          <button type="button" className="ghost" onClick={onClose} disabled={upload.isPending}>
            Cancel
          </button>
          <button type="submit" className="ink-button" disabled={upload.isPending}>
            <UploadCloud size={15} />
            {upload.isPending ? "Publishing…" : "Upload & Publish"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
