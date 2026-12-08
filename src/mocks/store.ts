// Browser-only persistence for the demo adapter (study notes, flashcards, offline packs,
// saved chats). Real persistence belongs to the external service behind src/services/api.ts.
const PREFIX = "onus.";
const canStore = () => typeof window !== "undefined" && typeof window.localStorage !== "undefined";
export function load<T>(key: string, fallback: T): T {
  if (!canStore()) return fallback;
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
export function save<T>(key: string, value: T): T {
  if (!canStore()) return value;
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the demo keeps working from memory */
  }
  return value;
}
export function remove(key: string) {
  if (canStore()) window.localStorage.removeItem(PREFIX + key);
}
export function clearAll() {
  if (!canStore()) return;
  Object.keys(window.localStorage)
    .filter((k) => k.startsWith(PREFIX))
    .forEach((k) => window.localStorage.removeItem(k));
}
