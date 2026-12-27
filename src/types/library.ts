// DTOs for the Onus Academic Library (frontend phase).
// These types are the contract for the future Node/Express service. File content is
// deliberately separate from metadata: the UI only ever handles a stable material id and a
// short-lived preview URL returned by the service.
export type MaterialCategory =
  | "complete_unit_notes"
  | "daily_lecture_notes"
  | "supplementary_reading"
  | "past_exams"
  | "revision_materials"
  | "case_studies"
  | "other";

export type MaterialAccess = "free" | "premium";
export type PublicationStatus = "draft" | "published" | "unpublished" | "archived";
export type ReviewStatus = "pending" | "approved" | "rejected";
export type UploaderRole = "student" | "lecturer" | "admin";
export type IndexingStatus = "none" | "indexed" | "needs_ocr" | "failed";
export type ProgrammeLevel = "LLB" | "KSL";

export interface Institution {
  id: string;
  name: string;
  slug: string;
  country: string;
}

export interface AcademicProgramme {
  id: string;
  institutionId?: string;
  name: string;
  level: ProgrammeLevel;
  description: string;
  /** True when the demo made up this programme/unit rather than mirroring the existing corpus. */
  sample: boolean;
}

export interface AcademicYear {
  id: string;
  programmeId: string;
  label: string;
  number: number;
}

export interface Semester {
  id: string;
  yearId: string;
  label: string;
  number: 1 | 2;
}

export interface AcademicUnit {
  id: string;
  code: string;
  name: string;
  description: string;
  institutionId?: string;
  programmeId: string;
  yearId: string;
  semesterId: string;
  sample: boolean;
}

/** Metadata about the PDF. Never a permanent storage path. */
export interface MaterialFile {
  name: string;
  sizeBytes: number;
  mimeType: "application/pdf";
}

export interface LearningMaterial {
  id: string;
  title: string;
  description: string;
  institutionId?: string;
  programmeId: string;
  yearId: string;
  semesterId: string;
  unitId: string;
  sharedUnitCode?: string | null;
  shareAcrossSchools?: boolean;
  category: MaterialCategory;
  access: MaterialAccess;
  status: PublicationStatus;
  reviewStatus?: ReviewStatus;
  rejectionReason?: string | null;
  reviewedAt?: string | null;
  uploaderRole?: UploaderRole;
  indexingStatus?: IndexingStatus;
  indexingError?: string | null;
  /** ISO date (yyyy-mm-dd) of the lecture, when the material came from one. */
  lectureDate?: string;
  file: MaterialFile;
  uploadedAt: string;
  updatedAt: string;
  downloads: number;
  /**
   * Demo-only preview source. A real backend returns a short-lived signed URL instead.
   * Admin-selected files use an in-memory object URL and are never persisted.
   */
  previewUrl?: string;
}

export interface SavedMaterial {
  materialId: string;
  savedAt: string;
}

export interface MaterialFilters {
  q?: string;
  institutionId?: string;
  programmeId?: string;
  yearId?: string;
  semesterId?: string;
  unitId?: string;
  shareAcrossSchools?: boolean;
  category?: MaterialCategory;
  access?: MaterialAccess;
  status?: PublicationStatus;
  reviewStatus?: ReviewStatus;
  uploaderRole?: UploaderRole;
  includeDrafts?: boolean;
}

export interface StudentUploadMaterialRequest {
  title: string;
  description: string;
  unitId: string;
  sharedUnitCode?: string | null;
  shareAcrossSchools?: boolean;
  category: MaterialCategory;
  lectureDate?: string;
  rawFile: File;
}

export interface UploadMaterialRequest {
  title: string;
  description: string;
  programmeId: string;
  yearId: string;
  semesterId: string;
  unitId: string;
  sharedUnitCode?: string | null;
  shareAcrossSchools?: boolean;
  category: MaterialCategory;
  access: MaterialAccess;
  status: PublicationStatus;
  lectureDate?: string;
  file: MaterialFile;
  rawFile?: File;
}

export interface MaterialAccessGrant {
  url: string;
  expiresAt: string;
  file: MaterialFile;
}

export interface UpdateMaterialRequest {
  title?: string;
  description?: string;
  programmeId?: string;
  yearId?: string;
  semesterId?: string;
  unitId?: string;
  shareAcrossSchools?: boolean;
  category?: MaterialCategory;
  access?: MaterialAccess;
  lectureDate?: string;
}

export interface VaultOverview {
  totalMaterials: number;
  totalUnits: number;
  unitsWithMaterials: number;
  published: number;
  drafts: number;
  totalDownloads: number;
  recentUploads: LearningMaterial[];
}

export interface MaterialEntitlements {
  premiumUnlocked: boolean;
}

/** Turn a flat material list into the hierarchy the student screens show. */
export interface LibraryFilters {
  q: string;
  programmeId: string;
  yearId: string;
  semesterId: string;
  unitId: string;
  category: MaterialCategory | "all";
  access: MaterialAccess | "all";
  status: PublicationStatus | "all";
}

export const MATERIAL_CATEGORIES: { id: MaterialCategory; label: string }[] = [
  { id: "complete_unit_notes", label: "Complete Unit Notes" },
  { id: "daily_lecture_notes", label: "Daily Lecture Notes" },
  { id: "supplementary_reading", label: "Supplementary Reading" },
  { id: "past_exams", label: "Past Examination Papers" },
  { id: "revision_materials", label: "Revision Materials" },
  { id: "case_studies", label: "Case Studies" },
  { id: "other", label: "Other Academic Materials" },
];

export const categoryLabel = (id: MaterialCategory): string =>
  MATERIAL_CATEGORIES.find((c) => c.id === id)?.label ?? "Other Academic Materials";

export const ACCESS_LABELS: Record<MaterialAccess, string> = {
  free: "Free",
  premium: "Premium",
};

export const emptyFilters = (): LibraryFilters => ({
  q: "",
  programmeId: "all",
  yearId: "all",
  semesterId: "all",
  unitId: "all",
  category: "all",
  access: "all",
  status: "all",
});
