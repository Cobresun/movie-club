import { formatIsoDate } from "@/common/dates";

/** "155" minutes → "2h 35m" (or "45m" under an hour). */
export function formatRuntime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

/** ISO date string → medium-length localized date (e.g. "Jan 5, 2024"). */
export function formatDate(dateString: string): string {
  return formatIsoDate(dateString, "medium") ?? dateString;
}

/** The compact numeric date a gallery card carries; the details drawer spells it out. */
export function formatCardDate(dateString: string): string {
  return formatIsoDate(dateString, "short") ?? dateString;
}
