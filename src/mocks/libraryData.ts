// Demo data for the Onus Academic Library.
// Everything here is sample data: the academic structure is illustrative, and the corpus-backed
// units reuse the existing Onus unit ids so browsing matches the rest of the app. The demo
// preview file is a short sample PDF served from /public/library; it is not a real lecture pack.
import type {
  AcademicProgramme,
  AcademicUnit,
  AcademicYear,
  LearningMaterial,
  Semester,
} from "@/types/library";

const PROGRAMMES: AcademicProgramme[] = [
  {
    id: "llb",
    name: "School of Law — LLB",
    level: "LLB",
    description: "Bachelor of Laws: core units across four academic years.",
    sample: false,
  },
  {
    id: "ksl",
    name: "Kenya School of Law — ATP",
    level: "KSL",
    description: "Advocates Training Programme: procedural and practice units.",
    sample: false,
  },
];

const years: AcademicYear[] = [];
for (const programme of PROGRAMMES) {
  const count = programme.level === "LLB" ? 4 : 1;
  for (let n = 1; n <= count; n += 1) {
    years.push({
      id: `${programme.id}-y${n}`,
      programmeId: programme.id,
      label: `Year ${n}`,
      number: n,
    });
  }
}

const semesters: Semester[] = years.flatMap((year) => [
  { id: `${year.id}-s1`, yearId: year.id, label: "Semester 1", number: 1 as const },
  { id: `${year.id}-s2`, yearId: year.id, label: "Semester 2", number: 2 as const },
]);

interface UnitSeed {
  id: string;
  code: string;
  name: string;
  description: string;
  programmeId: string;
  yearId: string;
  semesterId: string;
  sample: boolean;
}

const unitSeeds: UnitSeed[] = [
  {
    id: "contract",
    code: "LAW 101",
    name: "Law of Contract",
    description: "Formation, consideration, privity and remedies for breach.",
    programmeId: "llb",
    yearId: "llb-y1",
    semesterId: "llb-y1-s1",
    sample: false,
  },
  {
    id: "constitutional",
    code: "LAW 102",
    name: "Constitutional Law",
    description: "The 2010 Constitution: structure, rights and devolution.",
    programmeId: "llb",
    yearId: "llb-y1",
    semesterId: "llb-y1-s1",
    sample: false,
  },
  {
    id: "torts",
    code: "LAW 103",
    name: "Law of Torts",
    description: "Negligence, duty of care and the limits of civil liability.",
    programmeId: "llb",
    yearId: "llb-y1",
    semesterId: "llb-y1-s2",
    sample: false,
  },
  {
    id: "criminal",
    code: "LAW 104",
    name: "Criminal Law",
    description: "Offences, defences and the burden of proof in Kenya.",
    programmeId: "llb",
    yearId: "llb-y1",
    semesterId: "llb-y1-s2",
    sample: false,
  },
  {
    id: "land-law",
    code: "LAW 201",
    name: "Land Law",
    description: "Sample unit: tenure, registration and rights in land.",
    programmeId: "llb",
    yearId: "llb-y2",
    semesterId: "llb-y2-s1",
    sample: true,
  },
  {
    id: "family-law",
    code: "LAW 202",
    name: "Family Law",
    description: "Sample unit: marriage, matrimonial property and children.",
    programmeId: "llb",
    yearId: "llb-y2",
    semesterId: "llb-y2-s1",
    sample: true,
  },
  {
    id: "company-law",
    code: "LAW 203",
    name: "Company Law",
    description: "Sample unit: incorporation, directors and corporate finance.",
    programmeId: "llb",
    yearId: "llb-y2",
    semesterId: "llb-y2-s2",
    sample: true,
  },
  {
    id: "evidence",
    code: "LAW 204",
    name: "Law of Evidence",
    description: "Sample unit: relevance, burden of proof and admissibility.",
    programmeId: "llb",
    yearId: "llb-y2",
    semesterId: "llb-y2-s2",
    sample: true,
  },
  {
    id: "civil-litigation",
    code: "KSL 101",
    name: "Civil Litigation [KSL]",
    description: "Pleadings, interlocutory applications and injunctions.",
    programmeId: "ksl",
    yearId: "ksl-y1",
    semesterId: "ksl-y1-s1",
    sample: false,
  },
  {
    id: "criminal-procedure",
    code: "KSL 102",
    name: "Criminal Procedure [KSL]",
    description: "Sample unit: charge, bail, trial and appeal procedure.",
    programmeId: "ksl",
    yearId: "ksl-y1",
    semesterId: "ksl-y1-s2",
    sample: true,
  },
];

export const academicProgrammes: AcademicProgramme[] = PROGRAMMES;
export const academicYears: AcademicYear[] = years;
export const academicSemesters: Semester[] = semesters;
export const academicUnits: AcademicUnit[] = unitSeeds;

const SAMPLE_PDF = "/library/sample-unit-notes.pdf";

const file = (name: string, sizeBytes: number) => ({
  name,
  sizeBytes,
  mimeType: "application/pdf" as const,
});

interface MaterialSeed {
  id: string;
  title: string;
  description: string;
  unitId: string;
  category: LearningMaterial["category"];
  access: LearningMaterial["access"];
  status: LearningMaterial["status"];
  lectureDate?: string;
  uploadedAt: string;
  fileName: string;
  sizeBytes: number;
  downloads: number;
  previewUrl?: string;
}

const seeds: MaterialSeed[] = [
  {
    id: "mat-contract-notes",
    title: "Law of Contract — Complete Unit Notes",
    description:
      "Sample complete notes covering offer, acceptance, consideration, intention, privity and remedies.",
    unitId: "contract",
    category: "complete_unit_notes",
    access: "free",
    status: "published",
    uploadedAt: "2026-11-28T09:10:00.000Z",
    fileName: "contract-complete-notes.pdf",
    sizeBytes: 1843200,
    downloads: 214,
    previewUrl: SAMPLE_PDF,
  },
  {
    id: "mat-contract-lecture-01",
    title: "Lecture 01 — Offer and Acceptance",
    description: "Sample lecture notes on invitation to treat, counter-offers and the postal rule.",
    unitId: "contract",
    category: "daily_lecture_notes",
    access: "free",
    status: "published",
    lectureDate: "2026-09-08",
    uploadedAt: "2026-09-08T16:40:00.000Z",
    fileName: "contract-lecture-01.pdf",
    sizeBytes: 412000,
    downloads: 133,
  },
  {
    id: "mat-contract-lecture-02",
    title: "Lecture 02 — Consideration and Privity",
    description: "Sample notes on past consideration, promissory estoppel (excluded) and privity.",
    unitId: "contract",
    category: "daily_lecture_notes",
    access: "free",
    status: "published",
    lectureDate: "2026-09-15",
    uploadedAt: "2026-09-15T17:05:00.000Z",
    fileName: "contract-lecture-02.pdf",
    sizeBytes: 386000,
    downloads: 98,
  },
  {
    id: "mat-contract-past",
    title: "Past Examination Paper — 2025",
    description: "Sample past paper with the 2025 end-of-semester questions and marks.",
    unitId: "contract",
    category: "past_exams",
    access: "premium",
    status: "published",
    uploadedAt: "2026-10-02T11:20:00.000Z",
    fileName: "contract-past-2025.pdf",
    sizeBytes: 224000,
    downloads: 76,
  },
  {
    id: "mat-contract-reading",
    title: "Supplementary Reading — Case Extracts",
    description: "Sample extracts from Carlill, Dunlop and Roscorla with short editorial notes.",
    unitId: "contract",
    category: "supplementary_reading",
    access: "premium",
    status: "published",
    uploadedAt: "2026-10-14T08:00:00.000Z",
    fileName: "contract-case-extracts.pdf",
    sizeBytes: 736000,
    downloads: 41,
  },
  {
    id: "mat-contract-revision",
    title: "Revision Sheet — Consideration",
    description: "Sample one-page revision sheet on the rules of consideration.",
    unitId: "contract",
    category: "revision_materials",
    access: "free",
    status: "published",
    uploadedAt: "2026-11-20T10:35:00.000Z",
    fileName: "contract-revision-consideration.pdf",
    sizeBytes: 152000,
    downloads: 187,
  },
  {
    id: "mat-contract-draft",
    title: "Lecture 03 — Misrepresentation (draft)",
    description: "Draft notes still under review. Not visible to students in the demo.",
    unitId: "contract",
    category: "daily_lecture_notes",
    access: "free",
    status: "draft",
    lectureDate: "2026-09-22",
    uploadedAt: "2026-09-22T15:00:00.000Z",
    fileName: "contract-lecture-03-draft.pdf",
    sizeBytes: 244000,
    downloads: 0,
  },
  {
    id: "mat-constitutional-notes",
    title: "Constitutional Law — Complete Unit Notes",
    description: "Sample notes on constitutional structure, the Bill of Rights and devolution.",
    unitId: "constitutional",
    category: "complete_unit_notes",
    access: "free",
    status: "published",
    uploadedAt: "2026-11-26T13:45:00.000Z",
    fileName: "constitutional-complete-notes.pdf",
    sizeBytes: 2457600,
    downloads: 301,
    previewUrl: SAMPLE_PDF,
  },
  {
    id: "mat-constitutional-past",
    title: "Past Examination Paper — 2024 and 2025",
    description: "Sample compilation of two past papers with examiner notes.",
    unitId: "constitutional",
    category: "past_exams",
    access: "premium",
    status: "published",
    uploadedAt: "2026-10-30T09:30:00.000Z",
    fileName: "constitutional-past-papers.pdf",
    sizeBytes: 986000,
    downloads: 121,
  },
  {
    id: "mat-constitutional-case",
    title: "Case Study — Muruatetu and Sentencing",
    description: "Sample case study on mandatory sentences and the 2021 directions.",
    unitId: "constitutional",
    category: "case_studies",
    access: "free",
    status: "published",
    uploadedAt: "2026-11-02T12:15:00.000Z",
    fileName: "constitutional-muruatetu.pdf",
    sizeBytes: 512000,
    downloads: 88,
  },
  {
    id: "mat-torts-notes",
    title: "Law of Torts — Complete Unit Notes",
    description: "Sample notes on duty of care, breach, causation and defences.",
    unitId: "torts",
    category: "complete_unit_notes",
    access: "free",
    status: "published",
    uploadedAt: "2026-11-18T08:20:00.000Z",
    fileName: "torts-complete-notes.pdf",
    sizeBytes: 1572864,
    downloads: 156,
  },
  {
    id: "mat-torts-revision",
    title: "Revision Questions — Negligence",
    description: "Sample problem questions with answer outlines.",
    unitId: "torts",
    category: "revision_materials",
    access: "premium",
    status: "published",
    uploadedAt: "2026-11-24T14:10:00.000Z",
    fileName: "torts-revision-negligence.pdf",
    sizeBytes: 328000,
    downloads: 64,
  },
  {
    id: "mat-criminal-notes",
    title: "Criminal Law — Complete Unit Notes",
    description: "Sample notes on offences against the person, malice aforethought and defences.",
    unitId: "criminal",
    category: "complete_unit_notes",
    access: "free",
    status: "published",
    uploadedAt: "2026-11-12T07:55:00.000Z",
    fileName: "criminal-complete-notes.pdf",
    sizeBytes: 1998848,
    downloads: 178,
  },
  {
    id: "mat-criminal-lecture",
    title: "Lecture 04 — Burden and Standard of Proof",
    description: "Sample lecture notes on sections 107 to 111 of the Evidence Act.",
    unitId: "criminal",
    category: "daily_lecture_notes",
    access: "free",
    status: "published",
    lectureDate: "2026-10-06",
    uploadedAt: "2026-10-06T16:30:00.000Z",
    fileName: "criminal-lecture-04.pdf",
    sizeBytes: 294000,
    downloads: 51,
  },
  {
    id: "mat-land-notes",
    title: "Land Law — Sample Unit Notes",
    description: "Sample notes for the demo unit on tenure and registration.",
    unitId: "land-law",
    category: "complete_unit_notes",
    access: "free",
    status: "published",
    uploadedAt: "2026-11-05T09:00:00.000Z",
    fileName: "land-sample-notes.pdf",
    sizeBytes: 1146880,
    downloads: 34,
  },
  {
    id: "mat-civil-notes",
    title: "Civil Litigation — Complete Unit Notes",
    description: "Sample KSL notes on pleadings, applications and injunctions.",
    unitId: "civil-litigation",
    category: "complete_unit_notes",
    access: "free",
    status: "published",
    uploadedAt: "2026-11-22T11:05:00.000Z",
    fileName: "civil-litigation-complete-notes.pdf",
    sizeBytes: 1425408,
    downloads: 47,
  },
  {
    id: "mat-civil-past",
    title: "Past Examination Paper — KSL 2025",
    description: "Sample ATP past paper on civil procedure.",
    unitId: "civil-litigation",
    category: "past_exams",
    access: "premium",
    status: "published",
    uploadedAt: "2026-10-09T10:40:00.000Z",
    fileName: "civil-litigation-past-2025.pdf",
    sizeBytes: 640000,
    downloads: 29,
  },
  {
    id: "mat-civil-draft",
    title: "Case Study — Injunction Applications (draft)",
    description: "Draft case study awaiting publication.",
    unitId: "civil-litigation",
    category: "case_studies",
    access: "premium",
    status: "draft",
    uploadedAt: "2026-11-29T15:25:00.000Z",
    fileName: "civil-injunction-case-draft.pdf",
    sizeBytes: 402000,
    downloads: 0,
  },
];

export const seedMaterials: LearningMaterial[] = seeds.map((seed) => {
  const unit = academicUnits.find((u) => u.id === seed.unitId);
  const semesterId = unit?.semesterId ?? "llb-y1-s1";
  const yearId = unit?.yearId ?? "llb-y1";
  const programmeId = unit?.programmeId ?? "llb";
  return {
    id: seed.id,
    title: seed.title,
    description: seed.description,
    programmeId,
    yearId,
    semesterId,
    unitId: seed.unitId,
    category: seed.category,
    access: seed.access,
    status: seed.status,
    ...(seed.lectureDate ? { lectureDate: seed.lectureDate } : {}),
    file: file(seed.fileName, seed.sizeBytes),
    uploadedAt: seed.uploadedAt,
    updatedAt: seed.uploadedAt,
    downloads: seed.downloads,
    ...(seed.previewUrl ? { previewUrl: seed.previewUrl } : {}),
  };
});
