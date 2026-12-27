import {
  MATERIAL_CATEGORIES,
  type AcademicProgramme,
  type AcademicUnit,
  type AcademicYear,
  type LibraryFilters,
  type Semester,
} from "@/types/library";

function dedupeBy<T>(items: T[], keyFn: (item: T) => string): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const key = keyFn(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

export function getYearDisplayLabel(
  year: AcademicYear,
  programmes: AcademicProgramme[],
  includeLevel: boolean,
): string {
  if (!includeLevel) return year.label;
  const level = programmes.find((p) => p.id === year.programmeId)?.level ?? "";
  return level ? `${year.label} (${level})` : year.label;
}

export function MaterialFiltersBar({
  filters,
  onChange,
  years,
  semesters,
  units,
  programmes = [],
  showStatus = false,
  idPrefix = "vault",
}: {
  filters: LibraryFilters;
  onChange: (patch: Partial<LibraryFilters>) => void;
  years: AcademicYear[];
  semesters: Semester[];
  units: AcademicUnit[];
  programmes?: AcademicProgramme[];
  showStatus?: boolean;
  idPrefix?: string;
}) {
  const allProgrammes = filters.programmeId === "all";
  const levelOf = (programmeId: string) =>
    programmes.find((programme) => programme.id === programmeId)?.level ?? "";
  const yearName = (yearId: string) => {
    const year = years.find((candidate) => candidate.id === yearId);
    if (!year) return "";
    const level = levelOf(year.programmeId);
    return level ? `${year.label} (${level})` : year.label;
  };
  const yearOptionLabel = (year: AcademicYear) =>
    getYearDisplayLabel(year, programmes, allProgrammes);

  const rawYearOptions = allProgrammes
    ? years
    : years.filter((y) => y.programmeId === filters.programmeId);
  const yearOptions = allProgrammes ? dedupeBy(rawYearOptions, yearOptionLabel) : rawYearOptions;

  const selectedYear =
    filters.yearId !== "all" ? years.find((y) => y.id === filters.yearId) : undefined;
  const matchingYearIds =
    filters.yearId === "all"
      ? null
      : allProgrammes && selectedYear
        ? new Set(
            rawYearOptions
              .filter((y) => yearOptionLabel(y) === yearOptionLabel(selectedYear))
              .map((y) => y.id),
          )
        : new Set([filters.yearId]);

  const rawSemesterOptions = matchingYearIds
    ? semesters.filter((s) => matchingYearIds.has(s.yearId))
    : semesters;
  const semesterOptionLabel = (semester: Semester) =>
    filters.yearId === "all" ? `${yearName(semester.yearId)} · ${semester.label}` : semester.label;
  const semesterOptions = allProgrammes
    ? dedupeBy(rawSemesterOptions, semesterOptionLabel)
    : rawSemesterOptions;

  const selectedSemester =
    filters.semesterId !== "all"
      ? semesters.find((s) => s.id === filters.semesterId)
      : undefined;
  const matchingSemesterIds =
    filters.semesterId === "all"
      ? null
      : allProgrammes && selectedSemester
        ? new Set(
            rawSemesterOptions
              .filter((s) => semesterOptionLabel(s) === semesterOptionLabel(selectedSemester))
              .map((s) => s.id),
          )
        : new Set([filters.semesterId]);

  const rawUnitOptions = units.filter(
    (u) =>
      (allProgrammes || u.programmeId === filters.programmeId) &&
      (!matchingYearIds || matchingYearIds.has(u.yearId)) &&
      (!matchingSemesterIds || matchingSemesterIds.has(u.semesterId)),
  );
  const unitOptions = allProgrammes
    ? dedupeBy(rawUnitOptions, (u) => u.code || u.name)
    : rawUnitOptions;

  return (
    <div className="vault-filters" role="group" aria-label="Filter library materials">
      <div className="vault-field">
        <label htmlFor={`${idPrefix}-year`}>Academic year</label>
        <select
          id={`${idPrefix}-year`}
          value={filters.yearId}
          onChange={(event) => onChange({ yearId: event.target.value, semesterId: "all", unitId: "all" })}
        >
          <option value="all">All years</option>
          {yearOptions.map((year) => (
            <option key={year.id} value={year.id}>
              {yearOptionLabel(year)}
            </option>
          ))}
        </select>
      </div>
      <div className="vault-field">
        <label htmlFor={`${idPrefix}-semester`}>Semester</label>
        <select
          id={`${idPrefix}-semester`}
          value={filters.semesterId}
          onChange={(event) => onChange({ semesterId: event.target.value, unitId: "all" })}
        >
          <option value="all">All semesters</option>
          {semesterOptions.map((semester) => (
            <option key={semester.id} value={semester.id}>
              {semesterOptionLabel(semester)}
            </option>
          ))}
        </select>
      </div>
      <div className="vault-field">
        <label htmlFor={`${idPrefix}-unit`}>Academic unit</label>
        <select
          id={`${idPrefix}-unit`}
          value={filters.unitId}
          onChange={(event) => onChange({ unitId: event.target.value })}
        >
          <option value="all">All units</option>
          {unitOptions.map((unit) => (
            <option key={unit.id} value={unit.id}>
              {unit.name}
            </option>
          ))}
        </select>
      </div>
      <div className="vault-field">
        <label htmlFor={`${idPrefix}-category`}>Category</label>
        <select
          id={`${idPrefix}-category`}
          value={filters.category}
          onChange={(event) =>
            onChange({ category: event.target.value as LibraryFilters["category"] })
          }
        >
          <option value="all">All categories</option>
          {MATERIAL_CATEGORIES.map((category) => (
            <option key={category.id} value={category.id}>
              {category.label}
            </option>
          ))}
        </select>
      </div>
      <div className="vault-field">
        <label htmlFor={`${idPrefix}-access`}>Access</label>
        <select
          id={`${idPrefix}-access`}
          value={filters.access}
          onChange={(event) => onChange({ access: event.target.value as LibraryFilters["access"] })}
        >
          <option value="all">Free and premium</option>
          <option value="free">Free</option>
          <option value="premium">Premium</option>
        </select>
      </div>
      {showStatus && (
        <div className="vault-field">
          <label htmlFor={`${idPrefix}-status`}>Status</label>
          <select
            id={`${idPrefix}-status`}
            value={filters.status}
            onChange={(event) => onChange({ status: event.target.value as LibraryFilters["status"] })}
          >
            <option value="all">All statuses</option>
            <option value="published">Published</option>
            <option value="draft">Draft</option>
            <option value="unpublished">Unpublished</option>
            <option value="archived">Archived</option>
          </select>
        </div>
      )}
    </div>
  );
}
