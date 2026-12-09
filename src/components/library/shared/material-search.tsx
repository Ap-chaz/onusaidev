import { Search, X } from "lucide-react";

export function MaterialSearch({
  value,
  onChange,
  label = "Search the Academic Library",
  placeholder = "Search by title, unit, category or lecture date",
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
}) {
  return (
    <div className="search-field vault-search">
      <Search size={15} aria-hidden="true" />
      <label className="sr-only" htmlFor="vault-search-input">
        {label}
      </label>
      <input
        id="vault-search-input"
        type="search"
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
      {value && (
        <button className="icon-button" aria-label="Clear search" onClick={() => onChange("")}>
          <X size={14} />
        </button>
      )}
    </div>
  );
}
