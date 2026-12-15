import { hasValue, isDefined } from "@/../lib/checks/checks";

/**
 * Rows of an RFC 4180 CSV file, each keyed by the header row's names. A quoted
 * field may hold commas, doubled quotes and line breaks, which review text
 * exported from other services does. A byte-order mark and blank lines are
 * skipped.
 */
export function parseCsvRecords(text: string): Record<string, string>[] {
  const [header, ...rows] = parseCsv(text);
  if (!isDefined(header)) return [];
  return rows.map((row) =>
    Object.fromEntries(header.map((name, index) => [name.trim(), row[index] ?? ""])),
  );
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const BYTE_ORDER_MARK = 0xfeff;
  const source = text.charCodeAt(0) === BYTE_ORDER_MARK ? text.slice(1) : text;

  const endRow = () => {
    row.push(field);
    // A blank line parses as one empty field.
    if (row.length > 1 || hasValue(row[0])) rows.push(row);
    row = [];
    field = "";
  };

  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char !== '"') {
        field += char;
      } else if (source[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      endRow();
    } else if (char !== "\r") {
      field += char;
    }
  }
  if (hasValue(field) || row.length > 0) endRow();
  return rows;
}
