/** UTC calendar date, `YYYY-MM-DD`. */
export const toIsoDate = (value: Date): string => value.toISOString().slice(0, 10);

/** A `YYYY-MM-DD` calendar day as the midnight-UTC instant a `date` column compares against. */
export const asDay = (date: string): Date => new Date(`${date}T00:00:00Z`);
