const listFormat = new Intl.ListFormat("en", { type: "unit" });

/** "Drama, Crime, Thriller": a list of tags or names, with no "and". */
export function listLabel(items: readonly string[]): string {
  return listFormat.format(items);
}
