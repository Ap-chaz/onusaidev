// Academic Library service adapter.
// Every screen talks to this module, never to the mock directly, so a Node/Express service can be
// connected by setting VITE_API_BASE_URL and VITE_USE_MOCK_API=false without changing the UI.
import * as mock from "@/mocks/libraryApi";
import type {
  AcademicProgramme,
  AcademicUnit,
  AcademicYear,
  LearningMaterial,
  MaterialEntitlements,
  MaterialFile,
  MaterialFilters,
  SavedMaterial,
  Semester,
  UploadMaterialRequest,
  UpdateMaterialRequest,
  VaultOverview,
} from "@/types/library";

export const USE_MOCK_LIBRARY = import.meta.env["VITE_USE_MOCK_API"] !== "false";
/** The academic hierarchy can come from the Express service while materials stay demo data. */
export const LIBRARY_HIERARCHY_LIVE = import.meta.env["VITE_LIBRARY_API_MODE"] === "live";
/** Frontend limit. The backend must enforce its own limit and virus-scan the file. */
export const MAX_PDF_BYTES = 20 * 1024 * 1024;
export const PDF_MIME = "application/pdf";

const BASE_URL =
  (import.meta.env["VITE_API_BASE_URL"] as string | undefined)?.replace(/\/$/, "") ?? "";

async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  if (!BASE_URL)
    throw new Error(
      "The external service is not connected. Set VITE_API_BASE_URL or enable the demo.",
    );
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    let message = "The service could not complete your request. Please try again.";
    try {
      const payload: unknown = await response.json();
      if (payload && typeof payload === "object" && "message" in payload) {
        const text = (payload as { message?: unknown }).message;
        if (typeof text === "string") message = text;
      }
    } catch {
      /* keep the generic message */
    }
    throw new Error(message);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

async function run<T>(
  mockFn: () => T | Promise<T>,
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  if (!USE_MOCK_LIBRARY) return request<T>(path, method, body);
  await new Promise((resolve) => setTimeout(resolve, 150 + Math.random() * 200));
  return mockFn();
}

/** Validate a selected file before it reaches the service. Returns an error message or null. */
export function validatePdfFile(file: { name: string; type: string; size: number }): string | null {
  if (!/\.pdf$/i.test(file.name)) return "Only PDF files are accepted. Choose a file that ends in .pdf.";
  if (file.type && file.type !== PDF_MIME)
    return "That file is not a PDF. Choose a PDF document.";
  if (file.size === 0) return "This file is empty. Choose a PDF document.";
  if (file.size > MAX_PDF_BYTES)
    return `This file is larger than ${Math.round(MAX_PDF_BYTES / (1024 * 1024))} MB. Choose a smaller PDF.`;
  return null;
}

/** Backend rows → the DTOs the screens already use. */
function toProgramme(row: Record<string, unknown>): AcademicProgramme {
  const award = String(row.awardLevel ?? "");
  return {
    id: String(row.id),
    name: String(row.name),
    level: award.toUpperCase().includes("KSL") ? "KSL" : "LLB",
    description: "",
    sample: false,
  };
}

function toYear(row: Record<string, unknown>): AcademicYear {
  const number = Number(row.yearNumber);
  return {
    id: String(row.id),
    programmeId: String(row.programmeId),
    label: `Year ${number}`,
    number,
  };
}

function toSemester(row: Record<string, unknown>): Semester {
  const number = Number(row.semesterNumber);
  return {
    id: String(row.id),
    yearId: String(row.yearId),
    label: `Semester ${number}`,
    number: number === 2 ? 2 : 1,
  };
}

function toUnit(row: Record<string, unknown>): AcademicUnit {
  return {
    id: String(row.id),
    code: String(row.code),
    name: String(row.title),
    description: String(row.description ?? ""),
    programmeId: String(row.programmeId),
    yearId: String(row.yearId),
    semesterId: String(row.semesterId),
    sample: false,
  };
}

/** @param {string} path */
async function liveList<T>(path: string, map: (row: Record<string, unknown>) => T): Promise<T[]> {
  const payload = await request<{ data: Array<Record<string, unknown>> }>(path);
  return payload.data.map(map);
}

async function liveProgrammes(): Promise<AcademicProgramme[]> {
  return liveList<AcademicProgramme>("/api/library/programmes", toProgramme);
}

async function liveYears(programmeId?: string): Promise<AcademicYear[]> {
  const query = programmeId ? `?programmeId=${encodeURIComponent(programmeId)}` : "";
  return liveList<AcademicYear>(`/api/library/years${query}`, toYear);
}

async function liveSemesters(yearId?: string): Promise<Semester[]> {
  const query = yearId ? `?yearId=${encodeURIComponent(yearId)}` : "";
  return liveList<Semester>(`/api/library/semesters${query}`, toSemester);
}

async function liveUnits(): Promise<AcademicUnit[]> {
  return liveList<AcademicUnit>("/api/library/units", toUnit);
}

export const libraryApi = {
  getProgrammes: (): Promise<AcademicProgramme[]> =>
    LIBRARY_HIERARCHY_LIVE
      ? liveProgrammes()
      : run<AcademicProgramme[]>(() => mock.getProgrammes(), "/api/library/programmes"),
  getYears: (programmeId?: string): Promise<AcademicYear[]> =>
    LIBRARY_HIERARCHY_LIVE
      ? liveYears(programmeId)
      : run<AcademicYear[]>(
          () => mock.getYears(programmeId),
          `/api/library/years${programmeId ? `?programmeId=${encodeURIComponent(programmeId)}` : ""}`,
        ),
  getSemesters: (yearId?: string): Promise<Semester[]> =>
    LIBRARY_HIERARCHY_LIVE
      ? liveSemesters(yearId)
      : run<Semester[]>(
          () => mock.getSemesters(yearId),
          `/api/library/semesters${yearId ? `?yearId=${encodeURIComponent(yearId)}` : ""}`,
        ),
  getAcademicUnits: (): Promise<AcademicUnit[]> =>
    LIBRARY_HIERARCHY_LIVE
      ? liveUnits()
      : run<AcademicUnit[]>(() => mock.getUnits(), "/api/library/units"),
  getMaterials: (filters?: MaterialFilters) =>
    run<LearningMaterial[]>(
      () => mock.getMaterials(filters),
      `/api/library/materials${filters?.includeDrafts ? "?includeDrafts=true" : ""}`,
      "GET",
      filters,
    ),
  getMaterialById: (id: string) =>
    run<LearningMaterial>(
      () => mock.getMaterial(id),
      `/api/library/materials/${encodeURIComponent(id)}`,
    ),
  getVaultOverview: () =>
    run<VaultOverview>(() => mock.getOverview(), "/api/admin/library/overview"),
  uploadMaterial: (data: UploadMaterialRequest, onProgress?: (percent: number) => void) =>
    run<LearningMaterial>(
      () => mock.uploadMaterial(data, onProgress),
      "/api/admin/library/materials",
      "POST",
      data,
    ),
  updateMaterial: (id: string, patch: UpdateMaterialRequest) =>
    run<LearningMaterial>(
      () => mock.updateMaterial(id, patch),
      `/api/admin/library/materials/${encodeURIComponent(id)}`,
      "PATCH",
      patch,
    ),
  publishMaterial: (id: string) =>
    run<LearningMaterial>(
      () => mock.setPublicationStatus(id, "published"),
      `/api/admin/library/materials/${encodeURIComponent(id)}/publish`,
      "POST",
    ),
  unpublishMaterial: (id: string) =>
    run<LearningMaterial>(
      () => mock.setPublicationStatus(id, "draft"),
      `/api/admin/library/materials/${encodeURIComponent(id)}/unpublish`,
      "POST",
    ),
  deleteMaterial: (id: string) =>
    run<void>(
      () => mock.deleteMaterial(id),
      `/api/admin/library/materials/${encodeURIComponent(id)}`,
      "DELETE",
    ),
  replaceMaterialFile: (id: string, file: MaterialFile) =>
    run<LearningMaterial>(
      () => mock.replaceMaterialFile(id, file),
      `/api/admin/library/materials/${encodeURIComponent(id)}/file`,
      "PUT",
      { file },
    ),
  saveMaterial: (id: string) =>
    run<SavedMaterial[]>(
      () => mock.saveMaterial(id),
      `/api/library/saved/${encodeURIComponent(id)}`,
      "PUT",
    ),
  removeSavedMaterial: (id: string) =>
    run<SavedMaterial[]>(
      () => mock.removeSavedMaterial(id),
      `/api/library/saved/${encodeURIComponent(id)}`,
      "DELETE",
    ),
  getSavedMaterials: () =>
    run<SavedMaterial[]>(() => mock.getSavedMaterials(), "/api/library/saved"),
  getEntitlements: () =>
    run<MaterialEntitlements>(() => mock.getEntitlements(), "/api/library/entitlements"),
  setDemoPremiumUnlocked: (value: boolean) =>
    run<MaterialEntitlements>(
      () => mock.setDemoPremiumUnlocked(value),
      "/api/library/entitlements",
      "PUT",
      { premiumUnlocked: value },
    ),
};
