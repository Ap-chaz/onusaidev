import {
  MATERIAL_CATEGORIES,
  type AcademicProgramme,
  type AcademicUnit,
  type AcademicYear,
  type LibraryFilters,
  type Semester,
} from "@/types/library";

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
  const yearOptions = filters.programmeId === "all" ? years : years.filter((y) => y.programmeId === filters.programmeId);
  const semesterOptions = filters.yearId === "all" ? semesters : semesters.filter((s) => s.yearId === filters.yearId);
  const levelOf = (programmeId: string) =>
    programmes.find((programme) => programme.id === programmeId)?.level ?? "";
  const yearName = (yearId: string) => {
    const year = years.find((candidate) => candidate.id === yearId);
    if (!year) return "";
    const level = levelOf(year.programmeId);
    return level ? `${year.label} (${level})` : year.label;
  };
  const unitOptions = units.filter(
    (u) =>
      (filters.programmeId === "all" || u.programmeId === filters.programmeId) &&
      (filters.yearId === "all" || u.yearId === filters.yearId) &&
      (filters.semesterId === "all" || u.semesterId === filters.semesterId),
  );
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
              {filters.programmeId === "all" && levelOf(year.programmeId)
                ? `${year.label} (${levelOf(year.programmeId)})`
                : year.label}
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
              {filters.yearId === "all" ? `${yearName(semester.yearId)} · ${semester.label}` : semester.label}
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
