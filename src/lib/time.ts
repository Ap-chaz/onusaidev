const EAT_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Nairobi",
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** Format a date or ISO string in East Africa Time, e.g. "15 Dec, 18:54". */
export function formatEatTime(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return typeof value === "string" ? value : "";
  const parts: Record<string, string> = {};
  for (const part of EAT_FORMATTER.formatToParts(date)) {
    if (part.type !== "literal") parts[part.type] = part.value;
  }
  const hour = parts["hour"] === "24" ? "00" : (parts["hour"] ?? "00");
  return `${parts["day"] ?? ""} ${parts["month"] ?? ""}, ${hour}:${parts["minute"] ?? "00"}`;
}
