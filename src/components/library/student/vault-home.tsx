import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bookmark,
  BookOpen,
  Building2,
  Info,
  LibraryBig,
  Lock,
  SearchX,
  Unlock,
  UploadCloud,
} from "lucide-react";
import { useAuth } from "@/components/auth";
import { ErrorState, Loading } from "@/components/common";
import { PageHead, Tabs } from "@/components/layout/tabs";
import { libraryApi, USE_MOCK_LIBRARY } from "@/services/library-api";
import {
  categoryLabel,
  emptyFilters,
  type AcademicUnit,
  type LearningMaterial,
  type LibraryFilters,
} from "@/types/library";
import { MaterialCard } from "../shared/material-card";
import { getYearDisplayLabel, MaterialFiltersBar } from "../shared/material-filters";
import { MaterialSearch } from "../shared/material-search";
import { expandUnitCodes, matchesSharedUnitCode } from "../shared/unit-codes";
import { SavedMaterials } from "./saved-materials";
import { StudentUploadModal } from "./student-upload-modal";
import { UnitMaterials } from "./unit-materials";

export interface LibrarySearch {
  tab: "browse" | "saved" | "uploads";
  unit: string;
  q: string;
}

export const defaultLibrarySearch: LibrarySearch = { tab: "browse", unit: "", q: "" };

type VaultTab = LibrarySearch["tab"];

export function VaultHome({
  search,
  onSearch,
}: {
  search: LibrarySearch;
  onSearch: (patch: Partial<LibrarySearch>) => void;
}) {
  const client = useQueryClient();
  const { user } = useAuth();
  const institutions = useQuery({
    queryKey: ["library-institutions"],
    queryFn: libraryApi.getInstitutions,
  });
  const [institutionId, setInstitutionId] = useState<string>("");
  const [uploadOpen, setUploadOpen] = useState(false);

  // Default to the last selected law school in this session, or the signed-in student's school.
  useEffect(() => {
    const list = institutions.data ?? [];
    if (!list.length || institutionId) return;
    const stored =
      typeof window !== "undefined" ? window.sessionStorage.getItem("onus_library_institution") : null;
    if (stored && (stored === "all" || list.some((i) => i.id === stored))) {
      setInstitutionId(stored);
      return;
    }
    const userSchool = (user?.institution ?? "").trim().toLowerCase();
    const matched = userSchool
      ? list.find(
          (i) =>
            i.name.toLowerCase() === userSchool ||
            i.name.toLowerCase().includes(userSchool) ||
            userSchool.includes(i.name.toLowerCase()),
        )
      : undefined;
    setInstitutionId(matched?.id ?? "all");
  }, [institutions.data, institutionId, user?.institution]);

  const materials = useQuery({
    queryKey: ["library-materials"],
    queryFn: () => libraryApi.getMaterials(),
  });
  const myUploads = useQuery({
    queryKey: ["library-my-uploads"],
    queryFn: libraryApi.getMyUploads,
    enabled: Boolean(user),
  });
  const units = useQuery({ queryKey: ["library-units"], queryFn: libraryApi.getAcademicUnits });
  const years = useQuery({ queryKey: ["library-years"], queryFn: () => libraryApi.getYears() });
  const semesters = useQuery({
    queryKey: ["library-semesters"],
    queryFn: () => libraryApi.getSemesters(),
  });
  const programmes = useQuery({
    queryKey: ["library-programmes"],
    queryFn: libraryApi.getProgrammes,
  });
  const saved = useQuery({ queryKey: ["library-saved"], queryFn: libraryApi.getSavedMaterials });
  const entitlements = useQuery({
    queryKey: ["library-entitlements"],
    queryFn: libraryApi.getEntitlements,
  });
  const [filters, setFilters] = useState<LibraryFilters>(emptyFilters);

  const save = useMutation({
    mutationFn: ({ id, isSaved }: { id: string; isSaved: boolean }) =>
      isSaved ? libraryApi.removeSavedMaterial(id) : libraryApi.saveMaterial(id),
    onSuccess: async (data) => {
      client.setQueryData(["library-saved"], data);
      await client.invalidateQueries({ queryKey: ["library-saved"] });
    },
  });
  const premium = useMutation({
    mutationFn: libraryApi.setDemoPremiumUnlocked,
    onSuccess: (data) => client.setQueryData(["library-entitlements"], data),
  });

  const savedIds = useMemo(() => (saved.data ?? []).map((s) => s.materialId), [saved.data]);
  const premiumUnlocked = entitlements.data?.premiumUnlocked ?? false;
  const yearLabel = (id: string) => years.data?.find((year) => year.id === id)?.label ?? id;
  const semesterLabel = (id: string) =>
    semesters.data?.find((semester) => semester.id === id)?.label ?? id;
  const unitById = useCallback(
    (id: string) => (units.data ?? []).find((unit) => unit.id === id),
    [units.data],
  );
  const unitName = useCallback((id: string) => unitById(id)?.name ?? id, [unitById]);

  const onChange = (patch: Partial<LibraryFilters>) => {
    const next: Partial<LibraryFilters> = { ...patch };
    if (patch.unitId !== undefined) {
      onSearch({ unit: patch.unitId === "all" ? "" : patch.unitId });
      delete next.unitId;
    }
    if (patch.q !== undefined) {
      onSearch({ q: patch.q });
      delete next.q;
    }
    if (Object.keys(next).length) setFilters((prev) => ({ ...prev, ...next }));
  };

  const activeInstitutionId = institutionId || "all";
  const scopedProgrammes = useMemo(() => {
    const all = programmes.data ?? [];
    if (activeInstitutionId === "all") return all;
    return all.filter((p) => !p.institutionId || p.institutionId === activeInstitutionId);
  }, [programmes.data, activeInstitutionId]);
  const scopedProgrammeIds = useMemo(
    () => new Set(scopedProgrammes.map((p) => p.id)),
    [scopedProgrammes],
  );
  const scopedYears = useMemo(
    () => (years.data ?? []).filter((y) => scopedProgrammeIds.has(y.programmeId)),
    [years.data, scopedProgrammeIds],
  );
  const scopedYearIds = useMemo(() => new Set(scopedYears.map((y) => y.id)), [scopedYears]);
  const scopedSemesters = useMemo(
    () => (semesters.data ?? []).filter((s) => scopedYearIds.has(s.yearId)),
    [semesters.data, scopedYearIds],
  );
  const scopedUnits = useMemo(() => {
    const all = units.data ?? [];
    if (activeInstitutionId === "all") return all;
    return all.filter((u) =>
      u.institutionId ? u.institutionId === activeInstitutionId : scopedProgrammeIds.has(u.programmeId),
    );
  }, [units.data, activeInstitutionId, scopedProgrammeIds]);

  const activeUnit: AcademicUnit | undefined = search.unit ? unitById(search.unit) : undefined;
  const query = search.q.trim().toLowerCase();
  const narrowed =
    Boolean(query) ||
    filters.programmeId !== "all" ||
    filters.yearId !== "all" ||
    filters.semesterId !== "all" ||
    filters.category !== "all" ||
    filters.access !== "all";

  const scopedUnitCodes = useMemo(
    () => expandUnitCodes(scopedUnits.map((u) => u.code)),
    [scopedUnits],
  );
  const matchingYearIds = useMemo(() => {
    if (filters.yearId === "all") return null;
    if (filters.programmeId !== "all") return new Set([filters.yearId]);
    const allYears = years.data ?? [];
    const allProgs = programmes.data ?? [];
    const selected = allYears.find((y) => y.id === filters.yearId);
    if (!selected) return new Set([filters.yearId]);
    const label = getYearDisplayLabel(selected, allProgs, true);
    return new Set(
      allYears.filter((y) => getYearDisplayLabel(y, allProgs, true) === label).map((y) => y.id),
    );
  }, [filters.yearId, filters.programmeId, years.data, programmes.data]);
  const matchingSemesterIds = useMemo(() => {
    if (filters.semesterId === "all") return null;
    if (filters.programmeId !== "all") return new Set([filters.semesterId]);
    const allSemesters = semesters.data ?? [];
    const allYears = years.data ?? [];
    const allProgs = programmes.data ?? [];
    const selected = allSemesters.find((s) => s.id === filters.semesterId);
    if (!selected) return new Set([filters.semesterId]);
    const keyOf = (s: { yearId: string; label: string }) => {
      const y = allYears.find((cand) => cand.id === s.yearId);
      const yLabel = y ? getYearDisplayLabel(y, allProgs, true) : s.yearId;
      return `${yLabel}::${s.label}`;
    };
    const targetKey = keyOf(selected);
    return new Set(allSemesters.filter((s) => keyOf(s) === targetKey).map((s) => s.id));
  }, [filters.semesterId, filters.programmeId, semesters.data, years.data, programmes.data]);
  const matching = useMemo(() => {
    return (materials.data ?? []).filter((material) => {
      const sharedMatch = Boolean(
        material.sharedUnitCode && scopedUnitCodes.has(material.sharedUnitCode),
      );
      if (
        activeInstitutionId !== "all" &&
        material.institutionId &&
        material.institutionId !== activeInstitutionId &&
        !sharedMatch
      ) {
        return false;
      }
      if (query) {
        const haystack =
          `${material.title} ${unitName(material.unitId)} ${categoryLabel(material.category)} ${material.lectureDate ?? ""} ${material.description}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      if (filters.programmeId !== "all" && material.programmeId !== filters.programmeId && !sharedMatch)
        return false;
      if (matchingYearIds && !matchingYearIds.has(material.yearId) && !sharedMatch) return false;
      if (matchingSemesterIds && !matchingSemesterIds.has(material.semesterId) && !sharedMatch)
        return false;
      if (filters.category !== "all" && material.category !== filters.category) return false;
      if (filters.access !== "all" && material.access !== filters.access) return false;
      return true;
    });
  }, [
    materials.data,
    filters,
    query,
    unitName,
    activeInstitutionId,
    scopedUnitCodes,
    matchingYearIds,
    matchingSemesterIds,
  ]);

  const published = materials.data ?? [];
  const scopedPublished = useMemo(() => {
    if (activeInstitutionId === "all") return published;
    return published.filter(
      (m) =>
        !m.institutionId ||
        m.institutionId === activeInstitutionId ||
        Boolean(m.sharedUnitCode && scopedUnitCodes.has(m.sharedUnitCode)),
    );
  }, [published, activeInstitutionId, scopedUnitCodes]);
  const institutionName = useCallback(
    (id?: string) => (id ? institutions.data?.find((i) => i.id === id)?.name : undefined),
    [institutions.data],
  );

  const failed = [materials, units, programmes, years, semesters, saved, entitlements].find(
    (q) => q.isError,
  );

  if (
    materials.isLoading ||
    units.isLoading ||
    programmes.isLoading ||
    years.isLoading ||
    semesters.isLoading ||
    saved.isLoading ||
    entitlements.isLoading
  )
    return <Loading label="Opening the Academic Library…" />;
  if (failed)
    return (
      <ErrorState
        error={failed.error}
        retry={() => {
          void materials.refetch();
          void units.refetch();
          void programmes.refetch();
          void years.refetch();
          void semesters.refetch();
          void saved.refetch();
          void entitlements.refetch();
        }}
      />
    );

  const myUploadsList = myUploads.data ?? [];
  const savedMaterials = savedIds
    .map((id) => published.find((material) => material.id === id))
    .filter((material): material is LearningMaterial => Boolean(material));
  const recent = scopedPublished.slice(0, 4);
  const popular = scopedPublished
    .slice()
    .sort((a, b) => b.downloads - a.downloads)
    .slice(0, 3);

  const toggleSave = (id: string, isSaved: boolean) => save.mutate({ id, isSaved });
  const cardProps = { savedIds, premiumUnlocked, saving: save.isPending, onToggleSave: toggleSave };

  return (
    <div className="page-content wide vault-page">
      <PageHead
        eyebrow="THE ONUS SHELF"
        title="Academic Library"
        desc="Law school notes, daily lectures, past papers and revision materials — switch between schools or upload your own lecture notes."
        right={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", flexShrink: 0 }}>
            {user && (
              <button
                type="button"
                className="ink-button vault-upload-trigger"
                onClick={() => setUploadOpen(true)}
              >
                <UploadCloud size={15} /> Upload Lecture Notes
              </button>
            )}
            {USE_MOCK_LIBRARY && (
              <button
                className="ghost vault-premium-toggle"
                aria-pressed={premiumUnlocked}
                disabled={premium.isPending}
                onClick={() => premium.mutate(!premiumUnlocked)}
              >
                {premiumUnlocked ? <Unlock size={14} /> : <Lock size={14} />}
                Demo premium access: {premiumUnlocked ? "on" : "off"}
              </button>
            )}
          </div>
        }
      />

      {USE_MOCK_LIBRARY && (
        <div className="admin-notice vault-notice">
          <Info size={16} aria-hidden="true" />
          <span>
            Demo library. The academic structure is sample data, downloads are illustrative, and no
            PDF file is stored except the labelled sample document. Premium access is a demo switch
            — the backend will enforce real entitlements.
          </span>
        </div>
      )}

      <Tabs<VaultTab>
        label="Academic Library sections"
        active={search.tab}
        onChange={(tab) => onSearch({ tab })}
        tabs={[
          {
            id: "browse",
            label: (
              <>
                <LibraryBig size={14} /> Browse materials
              </>
            ),
          },
          {
            id: "saved",
            label: (
              <>
                <Bookmark size={14} /> My saved materials ({savedIds.length})
              </>
            ),
          },
          ...(user
            ? [
                {
                  id: "uploads" as const,
                  label: (
                    <>
                      <UploadCloud size={14} /> My uploads ({myUploadsList.length})
                    </>
                  ),
                },
              ]
            : []),
        ]}
      />

      <div className="tab-body">
        <div className="vault-toolbar">
          <MaterialSearch value={search.q} onChange={(q) => onSearch({ q })} />
          <div className="vault-field vault-programme-field">
            <label htmlFor="vault-institution">
              <Building2 size={13} style={{ display: "inline", marginRight: 4 }} />
              Law School
            </label>
            <select
              id="vault-institution"
              value={activeInstitutionId}
              onChange={(event) => {
                const nextInst = event.target.value;
                setInstitutionId(nextInst);
                if (typeof window !== "undefined") {
                  window.sessionStorage.setItem("onus_library_institution", nextInst);
                }
                setFilters((prev) => ({
                  ...prev,
                  programmeId: "all",
                  yearId: "all",
                  semesterId: "all",
                }));
                if (search.unit) onSearch({ unit: "" });
              }}
            >
              <option value="all">All Law Schools</option>
              {(institutions.data ?? []).map((inst) => (
                <option key={inst.id} value={inst.id}>
                  {inst.name}
                </option>
              ))}
            </select>
          </div>
          <div className="vault-field vault-programme-field">
            <label htmlFor="vault-programme">Programme</label>
            <select
              id="vault-programme"
              value={filters.programmeId}
              onChange={(event) =>
                setFilters((prev) => ({
                  ...prev,
                  programmeId: event.target.value,
                  yearId: "all",
                  semesterId: "all",
                }))
              }
            >
              <option value="all">All programmes</option>
              {scopedProgrammes.map((programme) => (
                <option key={programme.id} value={programme.id}>
                  {activeInstitutionId === "all" && institutionName(programme.institutionId)
                    ? `${institutionName(programme.institutionId)} — ${programme.name}`
                    : programme.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <MaterialFiltersBar
          filters={{ ...filters, q: search.q, unitId: search.unit || "all" }}
          onChange={onChange}
          years={scopedYears}
          semesters={scopedSemesters}
          units={scopedUnits}
          programmes={scopedProgrammes}
        />

        {search.tab === "saved" ? (
          <SavedMaterials materials={savedMaterials} unitName={unitName} {...cardProps} />
        ) : search.tab === "uploads" ? (
          <section aria-label="My uploaded materials">
            <h2 className="section-title">
              <UploadCloud size={15} aria-hidden="true" /> My uploaded lecture notes
            </h2>
            {myUploadsList.length === 0 ? (
              <div className="empty-state compact">
                <UploadCloud size={26} />
                <h2>No uploads yet</h2>
                <p>
                  Submit daily lecture notes for admin review — once approved, they publish to your
                  school library and feed Onus AI.
                </p>
                {user && (
                  <button
                    type="button"
                    className="ink-button vault-upload-trigger"
                    onClick={() => setUploadOpen(true)}
                  >
                    <UploadCloud size={15} /> Upload Lecture Notes
                  </button>
                )}
              </div>
            ) : (
              <div className="material-grid">
                {myUploadsList.map((material) => {
                  const review =
                    material.reviewStatus ??
                    (material.status === "published" ? "approved" : "pending");
                  return (
                    <div key={material.id} className="upload-status-card">
                      <div className="upload-status-bar">
                        <span
                          className={`tag ${
                            review === "approved"
                              ? "tag-published"
                              : review === "rejected"
                                ? "tag-rejected"
                                : "tag-draft"
                          }`}
                        >
                          {review === "approved"
                            ? "Approved"
                            : review === "rejected"
                              ? "Rejected"
                              : "Pending"}
                        </span>
                        {review === "rejected" && material.rejectionReason && (
                          <p className="field-error" style={{ margin: 0 }}>
                            Reason: {material.rejectionReason}
                          </p>
                        )}
                      </div>
                      <MaterialCard
                        material={material}
                        unitName={unitName(material.unitId)}
                        saved={savedIds.includes(material.id)}
                        locked={false}
                        saving={save.isPending}
                        onToggleSave={() => toggleSave(material.id, savedIds.includes(material.id))}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        ) : activeUnit ? (
          <UnitMaterials
            unit={activeUnit}
            programmeName={
              (programmes.data ?? []).find((programme) => programme.id === activeUnit.programmeId)
                ?.name ?? activeUnit.programmeId
            }
            yearLabel={yearLabel(activeUnit.yearId)}
            semesterLabel={semesterLabel(activeUnit.semesterId)}
            materials={matching.filter(
              (material) =>
                material.unitId === activeUnit.id ||
                matchesSharedUnitCode(material.sharedUnitCode, activeUnit.code),
            )}
            total={
              published.filter(
                (material) =>
                  material.unitId === activeUnit.id ||
                  matchesSharedUnitCode(material.sharedUnitCode, activeUnit.code),
              ).length
            }
            filters={{ ...filters, q: search.q, unitId: activeUnit.id }}
            onFilterChange={onChange}
            {...cardProps}
          />
        ) : narrowed ? (
          <section aria-label="Search results">
            <h2 className="section-title">
              {matching.length} material{matching.length === 1 ? "" : "s"} found
            </h2>
            {matching.length === 0 ? (
              <div className="empty-state compact">
                <SearchX size={26} />
                <h2>No materials match your search</h2>
                <p>Try another title, unit, category or lecture date, or clear the filters.</p>
              </div>
            ) : (
              <div className="material-grid">
                {matching.map((material) => (
                  <MaterialCard
                    key={material.id}
                    material={material}
                    unitName={unitName(material.unitId)}
                    saved={savedIds.includes(material.id)}
                    locked={material.access === "premium" && !premiumUnlocked}
                    saving={save.isPending}
                    onToggleSave={() => toggleSave(material.id, savedIds.includes(material.id))}
                  />
                ))}
              </div>
            )}
          </section>
        ) : (
          <>
            <section className="vault-section" aria-label="Recently added">
              <h2 className="section-title">
                <BookOpen size={15} aria-hidden="true" /> Recently added
              </h2>
              <div className="material-grid">
                {recent.map((material) => (
                  <MaterialCard
                    key={material.id}
                    material={material}
                    unitName={unitName(material.unitId)}
                    saved={savedIds.includes(material.id)}
                    locked={material.access === "premium" && !premiumUnlocked}
                    saving={save.isPending}
                    onToggleSave={() => toggleSave(material.id, savedIds.includes(material.id))}
                  />
                ))}
              </div>
            </section>

            <section className="vault-section" aria-label="Popular resources">
              <h2 className="section-title">Popular resources</h2>
              <div className="material-grid">
                {popular.map((material) => (
                  <MaterialCard
                    key={material.id}
                    material={material}
                    unitName={unitName(material.unitId)}
                    saved={savedIds.includes(material.id)}
                    locked={material.access === "premium" && !premiumUnlocked}
                    saving={save.isPending}
                    onToggleSave={() => toggleSave(material.id, savedIds.includes(material.id))}
                  />
                ))}
              </div>
            </section>

            <section className="vault-section" aria-label="My saved materials">
              <h2 className="section-title">
                <Bookmark size={15} aria-hidden="true" /> My saved materials
              </h2>
              {savedMaterials.length === 0 ? (
                <p className="muted">Nothing saved yet. Use Save on a document to add it here.</p>
              ) : (
                <div className="material-grid">
                  {savedMaterials.slice(0, 3).map((material) => (
                    <MaterialCard
                      key={material.id}
                      material={material}
                      unitName={unitName(material.unitId)}
                      saved
                      locked={material.access === "premium" && !premiumUnlocked}
                      saving={save.isPending}
                      onToggleSave={() => toggleSave(material.id, true)}
                    />
                  ))}
                </div>
              )}
            </section>

            <section className="vault-section" aria-label="Browse by programme">
              <h2 className="section-title">Browse the shelves</h2>
              {scopedProgrammes
                .filter(
                  (programme) =>
                    filters.programmeId === "all" || programme.id === filters.programmeId,
                )
                .map((programme) => {
                  const programmeYears = scopedYears.filter(
                    (year) => year.programmeId === programme.id,
                  );
                  const rows = programmeYears.flatMap((year) =>
                    scopedSemesters
                      .filter((semester) => semester.yearId === year.id)
                      .map((semester) => ({
                        year,
                        semester,
                        units: scopedUnits.filter((unit) => unit.semesterId === semester.id),
                      }))
                      .filter((row) => row.units.length > 0),
                  );
                  return (
                    <div className="vault-programme" key={programme.id}>
                      <h3>
                        {activeInstitutionId === "all" && institutionName(programme.institutionId)
                          ? `${institutionName(programme.institutionId)} — ${programme.name}`
                          : programme.name}
                        {programme.sample && <span className="tag tag-draft">Sample</span>}
                      </h3>
                      <p className="micro">{programme.description}</p>
                      {rows.length === 0 ? (
                        <p className="muted">No units are listed for this programme yet.</p>
                      ) : (
                        rows.map((row) => (
                          <div className="vault-shelf" key={row.semester.id}>
                            <span className="micro">
                              {row.year.label} · {row.semester.label}
                            </span>
                            <div className="vault-shelf-units">
                              {row.units.map((unit) => {
                                const count = published.filter(
                                  (m) =>
                                    m.unitId === unit.id ||
                                    matchesSharedUnitCode(m.sharedUnitCode, unit.code),
                                ).length;
                                return (
                                  <button
                                    key={unit.id}
                                    className="vault-unit-link"
                                    onClick={() => onSearch({ unit: unit.id, tab: "browse" })}
                                  >
                                    <span className="vault-unit-link-name">{unit.name}</span>
                                    <span className="micro">
                                      {unit.code} · {count} material{count === 1 ? "" : "s"}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  );
                })}
            </section>
          </>
        )}
      </div>
      {uploadOpen && (
        <StudentUploadModal
          institutions={institutions.data ?? []}
          programmes={programmes.data ?? []}
          years={years.data ?? []}
          semesters={semesters.data ?? []}
          units={units.data ?? []}
          defaultInstitutionId={activeInstitutionId}
          defaultUnitId={activeUnit?.id}
          onClose={() => setUploadOpen(false)}
          onUploaded={() => {
            void client.invalidateQueries({ queryKey: ["library-materials"] });
            void client.invalidateQueries({ queryKey: ["library-my-uploads"] });
          }}
        />
      )}
    </div>
  );
}
