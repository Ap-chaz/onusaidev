// Mock implementation of the Academic Library service.
// Metadata only: selected PDFs are never stored or persisted here. The one previewable document
// is a short sample PDF committed under public/library, and it is labelled as a sample in the UI.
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
import {
  academicProgrammes,
  academicSemesters,
  academicUnits,
  academicYears,
  seedMaterials,
} from "./libraryData";
import { load, save } from "./store";
import { logAudit } from "./audit";
import { currentUser, newId, requireAdmin, requireUser } from "./legalData";

const MATERIALS_KEY = "library.materials";
const SAVED_KEY = "library.saved";
const PREMIUM_KEY = "library.premium";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function readMaterials(): LearningMaterial[] {
  return load<LearningMaterial[]>(MATERIALS_KEY, seedMaterials);
}
function writeMaterials(list: LearningMaterial[]): LearningMaterial[] {
  return save(MATERIALS_KEY, list);
}
const isAdmin = () => currentUser()?.role === "admin";

export function getProgrammes(): AcademicProgramme[] {
  requireUser();
  return academicProgrammes;
}
export function getYears(programmeId?: string): AcademicYear[] {
  requireUser();
  return programmeId ? academicYears.filter((y) => y.programmeId === programmeId) : academicYears;
}
export function getSemesters(yearId?: string): Semester[] {
  requireUser();
  return yearId ? academicSemesters.filter((s) => s.yearId === yearId) : academicSemesters;
}
export function getUnits(): AcademicUnit[] {
  requireUser();
  return academicUnits;
}

export function getMaterials(filters?: MaterialFilters): LearningMaterial[] {
  requireUser();
  const wantsDrafts = filters?.includeDrafts === true && isAdmin();
  let list = readMaterials().filter((m) => wantsDrafts || m.status === "published");
  if (filters?.q?.trim()) {
    const q = filters.q.trim().toLowerCase();
    list = list.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.file.name.toLowerCase().includes(q),
    );
  }
  if (filters?.programmeId) list = list.filter((m) => m.programmeId === filters.programmeId);
  if (filters?.yearId) list = list.filter((m) => m.yearId === filters.yearId);
  if (filters?.semesterId) list = list.filter((m) => m.semesterId === filters.semesterId);
  if (filters?.unitId) list = list.filter((m) => m.unitId === filters.unitId);
  if (filters?.category) list = list.filter((m) => m.category === filters.category);
  if (filters?.access) list = list.filter((m) => m.access === filters.access);
  if (filters?.status) list = list.filter((m) => m.status === filters.status);
  return list.slice().sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
}

export function getMaterial(id: string): LearningMaterial {
  requireUser();
  const material = readMaterials().find((m) => m.id === id);
  if (!material) throw new Error("This material is not available.");
  if (material.status !== "published" && !isAdmin())
    throw new Error("This material is not published yet.");
  return material;
}

export function getOverview(): VaultOverview {
  requireAdmin();
  const list = readMaterials();
  return {
    totalMaterials: list.length,
    totalUnits: academicUnits.length,
    unitsWithMaterials: new Set(list.map((m) => m.unitId)).size,
    published: list.filter((m) => m.status === "published").length,
    drafts: list.filter((m) => m.status === "draft").length,
    totalDownloads: list.reduce((sum, m) => sum + m.downloads, 0),
    recentUploads: list
      .slice()
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
      .slice(0, 5),
  };
}

export async function uploadMaterial(
  request: UploadMaterialRequest,
  onProgress?: (percent: number) => void,
  options?: { allowExternalUnit?: boolean },
): Promise<LearningMaterial> {
  requireAdmin();
  const title = request.title.trim();
  const description = request.description.trim();
  if (!title) throw new Error("Enter a document title.");
  if (!description) throw new Error("Enter a short description.");
  if (
    !request.unitId.trim() ||
    (!options?.allowExternalUnit && !academicUnits.some((u) => u.id === request.unitId))
  )
    throw new Error("Choose the academic unit for this material.");
  if (request.file.mimeType !== "application/pdf" || !/\.pdf$/i.test(request.file.name))
    throw new Error("Only PDF files can be added to the Academic Library.");
  // Simulated upload progress. No bytes leave this browser in the demo.
  for (const percent of [10, 35, 60, 85, 100]) {
    await wait(180);
    onProgress?.(percent);
  }
  const now = new Date().toISOString();
  const material: LearningMaterial = {
    id: `mat-${newId()}`,
    title,
    description,
    programmeId: request.programmeId,
    yearId: request.yearId,
    semesterId: request.semesterId,
    unitId: request.unitId,
    category: request.category,
    access: request.access,
    status: request.status,
    ...(request.lectureDate ? { lectureDate: request.lectureDate } : {}),
    file: request.file,
    uploadedAt: now,
    updatedAt: now,
    downloads: 0,
  };
  writeMaterials([material, ...readMaterials()]);
  logAudit(
    currentUser()?.fullName ?? "Administrator",
    "library.upload",
    material.title,
    `${request.status === "published" ? "Published" : "Saved as draft"} (demo metadata only).`,
  );
  return material;
}

export function updateMaterial(id: string, patch: UpdateMaterialRequest): LearningMaterial {
  requireAdmin();
  const list = readMaterials();
  const index = list.findIndex((m) => m.id === id);
  const existing = list[index];
  if (!existing) throw new Error("This material no longer exists.");
  const title = patch.title?.trim() ?? existing.title;
  const description = patch.description?.trim() ?? existing.description;
  if (!title) throw new Error("The title cannot be empty.");
  if (!description) throw new Error("The description cannot be empty.");
  const next: LearningMaterial = {
    ...existing,
    ...patch,
    title,
    description,
    updatedAt: new Date().toISOString(),
  };
  list[index] = next;
  writeMaterials(list);
  logAudit(
    currentUser()?.fullName ?? "Administrator",
    "library.update",
    next.title,
    "Document metadata edited (demo).",
  );
  return next;
}

export function setPublicationStatus(id: string, status: "published" | "draft"): LearningMaterial {
  requireAdmin();
  const list = readMaterials();
  const index = list.findIndex((m) => m.id === id);
  const existing = list[index];
  if (!existing) throw new Error("This material no longer exists.");
  const next: LearningMaterial = { ...existing, status, updatedAt: new Date().toISOString() };
  list[index] = next;
  writeMaterials(list);
  logAudit(
    currentUser()?.fullName ?? "Administrator",
    status === "published" ? "library.publish" : "library.unpublish",
    next.title,
    status === "published" ? "Published to students." : "Returned to draft.",
  );
  return next;
}

export function deleteMaterial(id: string): void {
  requireAdmin();
  const list = readMaterials();
  const target = list.find((m) => m.id === id);
  if (!target) throw new Error("This material no longer exists.");
  writeMaterials(list.filter((m) => m.id !== id));
  saveSaved(readSaved().filter((s) => s.materialId !== id));
  logAudit(
    currentUser()?.fullName ?? "Administrator",
    "library.delete",
    target.title,
    "Mock record removed. No stored file was deleted because no storage exists yet.",
  );
}

export function replaceMaterialFile(
  id: string,
  file: MaterialFile,
  previewUrl?: string,
): LearningMaterial {
  requireAdmin();
  const list = readMaterials();
  const index = list.findIndex((m) => m.id === id);
  const existing = list[index];
  if (!existing) throw new Error("This material no longer exists.");
  const next: LearningMaterial = {
    ...existing,
    file,
    updatedAt: new Date().toISOString(),
    ...(previewUrl ? { previewUrl } : {}),
  };
  list[index] = next;
  writeMaterials(list);
  return next;
}

function readSaved(): SavedMaterial[] {
  return load<SavedMaterial[]>(SAVED_KEY, []);
}
function saveSaved(list: SavedMaterial[]): SavedMaterial[] {
  return save(SAVED_KEY, list);
}

export function getSavedMaterials(): SavedMaterial[] {
  requireUser();
  return readSaved();
}

export function saveMaterial(id: string): SavedMaterial[] {
  requireUser();
  const list = readSaved();
  if (list.some((s) => s.materialId === id)) return list;
  return saveSaved([{ materialId: id, savedAt: new Date().toISOString() }, ...list]);
}

export function removeSavedMaterial(id: string): SavedMaterial[] {
  requireUser();
  return saveSaved(readSaved().filter((s) => s.materialId !== id));
}

export function getEntitlements(): MaterialEntitlements {
  requireUser();
  return { premiumUnlocked: load<boolean>(PREMIUM_KEY, false) };
}

/** Demo switch so both premium states can be tested. A real backend enforces entitlement. */
export function setDemoPremiumUnlocked(value: boolean): MaterialEntitlements {
  requireUser();
  save(PREMIUM_KEY, value);
  return { premiumUnlocked: value };
}
