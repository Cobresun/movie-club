import { ensure } from "./checks/checks.js";

/** One value and how many times it occurs, as a `GROUP BY` hands back a distribution. */
export interface Tally {
  value: number;
  count: number;
}

/**
 * The `q` quantile (0–1) of a distribution given as tallies, interpolating
 * between neighbouring values; undefined when the tallies count nothing.
 */
export function quantile(tallies: readonly Tally[], q: number): number | undefined {
  const sorted = tallies.filter((tally) => tally.count > 0).toSorted((a, b) => a.value - b.value);
  const total = sorted.reduce((sum, tally) => sum + tally.count, 0);
  if (total === 0) return undefined;

  // Each value's last place, counted from 0, in the distribution laid out in order.
  let seen = 0;
  const lastPlaces = sorted.map((tally) => ({
    value: tally.value,
    last: (seen += tally.count) - 1,
  }));
  const valueAt = (place: number) =>
    ensure(
      lastPlaces.find((entry) => entry.last >= place),
      "Place outside the distribution",
    ).value;

  const position = q * (total - 1);
  const lower = valueAt(Math.floor(position));
  const upper = valueAt(Math.ceil(position));
  return lower + (upper - lower) * (position - Math.floor(position));
}
