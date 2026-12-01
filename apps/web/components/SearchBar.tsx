"use client";

/** A visible search field with an icon, a Search button and a clear button. Enter also submits. */
export function SearchBar({ value, onChange, onSubmit, onClear, placeholder, label }: {
  value: string; onChange: (value: string) => void; onSubmit: () => void; onClear: () => void; placeholder: string; label: string;
}) {
  return <form className="searchbar" role="search" aria-label={label} onSubmit={e => { e.preventDefault(); onSubmit(); }}>
    <span className="searchbar-icon" aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
    </span>
    <input type="search" aria-label={label} placeholder={placeholder} value={value} maxLength={120} onChange={e => onChange(e.target.value)} />
    {value && <button type="button" className="searchbar-clear" aria-label="Clear search" onClick={onClear}>×</button>}
    <button type="submit" className="button searchbar-submit">Search</button>
  </form>;
}
