// Academic Library service adapter.
// Every screen talks to this module, never to the mock directly, so the Express service can be
// enabled via VITE_LIBRARY_API_MODE=live (or VITE_USE_MOCK_API=false) without changing the UI.
import { liveJson, liveUpload, resolveApiUrl } from "@/services/http";
import type {
  AcademicProgramme,
  AcademicUnit,
  AcademicYear,
  Institution,
  LearningMaterial,
  MaterialAccessGrant,
  MaterialEntitlements,
  MaterialFile,
  MaterialFilters,
  SavedMaterial,
  Semester,
  StudentUploadMaterialRequest,
  UploadMaterialRequest,
  UpdateMaterialRequest,
  VaultOverview,
} from "@/types/library";

export const LIBRARY_LIVE =
  import.meta.env.PROD ||
  import.meta.env["VITE_LIBRARY_API_MODE"] === "live" ||
  import.meta.env["VITE_USE_MOCK_API"] !== "true";
export const LIBRARY_HIERARCHY_LIVE = LIBRARY_LIVE;
export const USE_MOCK_LIBRARY = !LIBRARY_LIVE;
/** Frontend limit. The backend enforces its own limit, magic bytes, and malware scan. */
export const MAX_PDF_BYTES = 20 * 1024 * 1024;
export const PDF_MIME = "application/pdf";

interface BackendProgrammeDto {
  id: string;
  institutionId?: string;
  name: string;
  awardLevel?: string | null;
}

interface BackendYearDto {
  id: string;
  programmeId: string;
  yearNumber: number;
}

interface BackendSemesterDto {
  id: string;
  yearId: string;
  semesterNumber: number;
}

interface BackendUnitDto {
  id: string;
  code: string;
  title: string;
  description?: string | null;
  institutionId?: string | null;
  programmeId: string;
  yearId: string;
  semesterId: string;
}

type MockLibraryModule = typeof import("@/mocks/libraryApi");

async function loadMockLibrary(): Promise<MockLibraryModule> {
  if (import.meta.env.PROD) {
    throw new Error("Mock library is disabled in production.");
  }
  return import("@/mocks/libraryApi");
}

async function runMock<T>(mockFn: (mock: MockLibraryModule) => T | Promise<T>): Promise<T> {
  const mock = await loadMockLibrary();
  await new Promise((resolve) => setTimeout(resolve, 150 + Math.random() * 200));
  return mockFn(mock);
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

function toProgramme(row: BackendProgrammeDto): AcademicProgramme {
  const award = row.awardLevel ?? "";
  return {
    id: row.id,
    ...(row.institutionId ? { institutionId: row.institutionId } : {}),
    name: row.name,
    level: award.toUpperCase().includes("KSL") ? "KSL" : "LLB",
    description: "",
    sample: false,
  };
}

function toYear(row: BackendYearDto): AcademicYear {
  return {
    id: row.id,
    programmeId: row.programmeId,
    label: `Year ${row.yearNumber}`,
    number: row.yearNumber,
  };
}

function toSemester(row: BackendSemesterDto): Semester {
  return {
    id: row.id,
    yearId: row.yearId,
    label: `Semester ${row.semesterNumber}`,
    number: row.semesterNumber === 2 ? 2 : 1,
  };
}

function toUnit(row: BackendUnitDto): AcademicUnit {
  return {
    id: row.id,
    code: row.code,
    name: row.title,
    description: row.description ?? "",
    ...(row.institutionId ? { institutionId: row.institutionId } : {}),
    programmeId: row.programmeId,
    yearId: row.yearId,
    semesterId: row.semesterId,
    sample: false,
  };
}

async function liveList<Row, Out>(path: string, map: (row: Row) => Out): Promise<Out[]> {
  const payload = await liveJson<{ data: Row[] }>(path);
  return payload.data.map(map);
}

function buildMaterialsQuery(filters?: MaterialFilters): string {
  if (!filters) return "";
  const params = new URLSearchParams();
  if (filters.q?.trim()) params.set("q", filters.q.trim());
  if (filters.institutionId) params.set("institutionId", filters.institutionId);
  if (filters.programmeId) params.set("programmeId", filters.programmeId);
  if (filters.yearId) params.set("yearId", filters.yearId);
  if (filters.semesterId) params.set("semesterId", filters.semesterId);
  if (filters.unitId) params.set("unitId", filters.unitId);
  if (filters.category) params.set("category", filters.category);
  if (filters.access) params.set("access", filters.access);
  if (filters.status) params.set("status", filters.status);
  const query = params.toString();
  return query ? `?${query}` : "";
}

export const libraryApi = {
  getInstitutions: (): Promise<Institution[]> =>
    LIBRARY_LIVE
      ? liveList<Institution, Institution>("/api/library/institutions", (row) => row)
      : Promise.resolve([
          { id: "jkuat", name: "JKUAT Karen Campus", slug: "jkuat-karen-campus", country: "Kenya" },
        ]),

  getProgrammes: (): Promise<AcademicProgramme[]> =>
    LIBRARY_LIVE
      ? liveList<BackendProgrammeDto, AcademicProgramme>("/api/library/programmes", toProgramme)
      : runMock((mock) => mock.getProgrammes()),

  getYears: (programmeId?: string): Promise<AcademicYear[]> => {
    const query = programmeId ? `?programmeId=${encodeURIComponent(programmeId)}` : "";
    return LIBRARY_LIVE
      ? liveList<BackendYearDto, AcademicYear>(`/api/library/years${query}`, toYear)
      : runMock((mock) => mock.getYears(programmeId));
  },

  getSemesters: (yearId?: string): Promise<Semester[]> => {
    const query = yearId ? `?yearId=${encodeURIComponent(yearId)}` : "";
    return LIBRARY_LIVE
      ? liveList<BackendSemesterDto, Semester>(`/api/library/semesters${query}`, toSemester)
      : runMock((mock) => mock.getSemesters(yearId));
  },

  getAcademicUnits: (): Promise<AcademicUnit[]> =>
    LIBRARY_LIVE
      ? liveList<BackendUnitDto, AcademicUnit>("/api/library/units", toUnit)
      : runMock((mock) => mock.getUnits()),

  getMaterials: async (filters?: MaterialFilters): Promise<LearningMaterial[]> => {
    if (!LIBRARY_LIVE) return runMock((mock) => mock.getMaterials(filters));
    const base = filters?.includeDrafts ? "/api/admin/library/materials" : "/api/library/materials";
    const payload = await liveJson<{ data: LearningMaterial[] }>(
      `${base}${buildMaterialsQuery(filters)}`,
    );
    return payload.data;
  },

  getMyUploads: async (): Promise<LearningMaterial[]> => {
    if (!LIBRARY_LIVE) return [];
    const payload = await liveJson<{ data: LearningMaterial[] }>("/api/library/my-uploads");
    return payload.data;
  },

  uploadStudentMaterial: async (
    input: StudentUploadMaterialRequest,
    onProgress?: (pct: number) => void,
  ): Promise<LearningMaterial> => {
    if (!LIBRARY_LIVE) {
      throw new Error("Student uploads require live backend mode.");
    }
    const form = new FormData();
    form.append("title", input.title);
    form.append("description", input.description);
    form.append("unitId", input.unitId);
    form.append("category", input.category);
    if (input.lectureDate) form.append("lectureDate", input.lectureDate);
    form.append("file", input.rawFile);
    const payload = await liveUpload<{ data: LearningMaterial }>(
      "/api/library/materials",
      "POST",
      form,
      onProgress,
    );
    return payload.data;
  },

  getMaterialById: async (id: string): Promise<LearningMaterial> => {
    if (!LIBRARY_LIVE) return runMock((mock) => mock.getMaterial(id));
    const payload = await liveJson<{ data: LearningMaterial }>(
      `/api/library/materials/${encodeURIComponent(id)}`,
    );
    return payload.data;
  },

  getMaterialPreviewUrl: async (id: string): Promise<MaterialAccessGrant> => {
    if (!LIBRARY_LIVE) {
      const material = await runMock((mock) => mock.getMaterial(id));
      if (!material.previewUrl) throw new Error("Preview is not available in demo mode.");
      return {
        url: material.previewUrl,
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        file: material.file,
      };
    }
    const grant = await liveJson<MaterialAccessGrant>(
      `/api/library/materials/${encodeURIComponent(id)}/preview`,
    );
    return { ...grant, url: resolveApiUrl(grant.url) };
  },

  getMaterialDownloadUrl: async (id: string): Promise<MaterialAccessGrant> => {
    if (!LIBRARY_LIVE) {
      const material = await runMock((mock) => mock.getMaterial(id));
      if (!material.previewUrl) throw new Error("Download is not available in demo mode.");
      return {
        url: material.previewUrl,
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        file: material.file,
      };
    }
    const grant = await liveJson<MaterialAccessGrant>(
      `/api/library/materials/${encodeURIComponent(id)}/download`,
    );
    return { ...grant, url: resolveApiUrl(grant.url) };
  },

  getVaultOverview: (): Promise<VaultOverview> =>
    LIBRARY_LIVE
      ? liveJson<VaultOverview>("/api/admin/library/overview")
      : runMock((mock) => mock.getOverview()),

  uploadMaterial: async (
    data: UploadMaterialRequest,
    onProgress?: (percent: number) => void,
  ): Promise<LearningMaterial> => {
    if (!LIBRARY_LIVE) return runMock((mock) => mock.uploadMaterial(data, onProgress));
    if (!data.rawFile) throw new Error("Choose a PDF file to upload.");
    const formData = new FormData();
    formData.set("title", data.title);
    formData.set("description", data.description);
    formData.set("unitId", data.unitId);
    formData.set("category", data.category);
    formData.set("access", data.access);
    formData.set("status", data.status === "published" ? "published" : "draft");
    if (data.shareAcrossSchools) formData.set("shareAcrossSchools", "true");
    if (data.lectureDate) formData.set("lectureDate", data.lectureDate);
    formData.set("file", data.rawFile);

    const payload = await liveUpload<{ data: LearningMaterial }>(
      "/api/admin/library/materials",
      "POST",
      formData,
      onProgress,
    );
    return payload.data;
  },

  updateMaterial: async (
    id: string,
    patch: UpdateMaterialRequest,
  ): Promise<LearningMaterial> => {
    if (!LIBRARY_LIVE) return runMock((mock) => mock.updateMaterial(id, patch));
    const body: Record<string, unknown> = {};
    if (patch.title !== undefined) body["title"] = patch.title;
    if (patch.description !== undefined) body["description"] = patch.description;
    if (patch.unitId !== undefined) body["unitId"] = patch.unitId;
    if (patch.category !== undefined) body["category"] = patch.category;
    if (patch.access !== undefined) body["access"] = patch.access;
    if (patch.shareAcrossSchools !== undefined) body["shareAcrossSchools"] = patch.shareAcrossSchools;
    if (patch.lectureDate !== undefined) body["lectureDate"] = patch.lectureDate;

    const payload = await liveJson<{ data: LearningMaterial }>(
      `/api/admin/library/materials/${encodeURIComponent(id)}`,
      "PATCH",
      body,
    );
    return payload.data;
  },

  publishMaterial: async (id: string): Promise<LearningMaterial> => {
    if (!LIBRARY_LIVE) return runMock((mock) => mock.setPublicationStatus(id, "published"));
    const payload = await liveJson<{ data: LearningMaterial }>(
      `/api/admin/library/materials/${encodeURIComponent(id)}/publish`,
      "POST",
    );
    return payload.data;
  },

  approveMaterial: async (
    id: string,
  ): Promise<{ data: LearningMaterial; indexingError?: string }> => {
    if (!LIBRARY_LIVE) {
      const m = await runMock((mock) => mock.setPublicationStatus(id, "published"));
      return { data: m };
    }
    return liveJson<{ data: LearningMaterial; indexingError?: string }>(
      `/api/admin/library/materials/${encodeURIComponent(id)}/approve`,
      "POST",
    );
  },

  retryIndexing: async (
    id: string,
  ): Promise<{ data: LearningMaterial; indexingError?: string }> => {
    if (!LIBRARY_LIVE) {
      const m = await runMock((mock) => mock.setPublicationStatus(id, "published"));
      return { data: m };
    }
    return liveJson<{ data: LearningMaterial; indexingError?: string }>(
      `/api/admin/library/materials/${encodeURIComponent(id)}/retry-index`,
      "POST",
    );
  },

  rejectMaterial: async (id: string, reason: string): Promise<LearningMaterial> => {
    if (!LIBRARY_LIVE) return runMock((mock) => mock.setPublicationStatus(id, "draft"));
    const payload = await liveJson<{ data: LearningMaterial }>(
      `/api/admin/library/materials/${encodeURIComponent(id)}/reject`,
      "POST",
      { reason },
    );
    return payload.data;
  },

  unpublishMaterial: async (id: string): Promise<LearningMaterial> => {
    if (!LIBRARY_LIVE) return runMock((mock) => mock.setPublicationStatus(id, "draft"));
    const payload = await liveJson<{ data: LearningMaterial }>(
      `/api/admin/library/materials/${encodeURIComponent(id)}/unpublish`,
      "POST",
    );
    return payload.data;
  },

  archiveMaterial: async (id: string): Promise<LearningMaterial> => {
    if (!LIBRARY_LIVE) return runMock((mock) => mock.setPublicationStatus(id, "draft"));
    const payload = await liveJson<{ data: LearningMaterial }>(
      `/api/admin/library/materials/${encodeURIComponent(id)}/archive`,
      "POST",
    );
    return payload.data;
  },

  deleteMaterial: (id: string): Promise<void> =>
    LIBRARY_LIVE
      ? liveJson<void>(`/api/admin/library/materials/${encodeURIComponent(id)}`, "DELETE")
      : runMock((mock) => mock.deleteMaterial(id)),

  replaceMaterialFile: async (
    id: string,
    file: MaterialFile,
    rawFile?: File,
  ): Promise<LearningMaterial> => {
    if (!LIBRARY_LIVE) return runMock((mock) => mock.replaceMaterialFile(id, file));
    if (!rawFile) throw new Error("Choose a replacement PDF file.");
    const formData = new FormData();
    formData.set("file", rawFile);
    const payload = await liveUpload<{ data: LearningMaterial }>(
      `/api/admin/library/materials/${encodeURIComponent(id)}/file`,
      "PUT",
      formData,
    );
    return payload.data;
  },

  saveMaterial: async (id: string): Promise<SavedMaterial[]> => {
    if (!LIBRARY_LIVE) return runMock((mock) => mock.saveMaterial(id));
    const payload = await liveJson<{ data: SavedMaterial[] }>(
      `/api/library/saved/${encodeURIComponent(id)}`,
      "PUT",
    );
    return payload.data;
  },

  removeSavedMaterial: async (id: string): Promise<SavedMaterial[]> => {
    if (!LIBRARY_LIVE) return runMock((mock) => mock.removeSavedMaterial(id));
    const payload = await liveJson<{ data: SavedMaterial[] }>(
      `/api/library/saved/${encodeURIComponent(id)}`,
      "DELETE",
    );
    return payload.data;
  },

  getSavedMaterials: async (): Promise<SavedMaterial[]> => {
    if (!LIBRARY_LIVE) return runMock((mock) => mock.getSavedMaterials());
    const payload = await liveJson<{ data: SavedMaterial[] }>("/api/library/saved");
    return payload.data;
  },

  getEntitlements: (): Promise<MaterialEntitlements> =>
    LIBRARY_LIVE
      ? liveJson<MaterialEntitlements>("/api/library/entitlements")
      : runMock((mock) => mock.getEntitlements()),

  setDemoPremiumUnlocked: (value: boolean): Promise<MaterialEntitlements> => {
    if (LIBRARY_LIVE) {
      return Promise.reject(
        new Error("Premium entitlements are enforced by the backend when the Library is live."),
      );
    }
    return runMock((mock) => mock.setDemoPremiumUnlocked(value));
  },
};
