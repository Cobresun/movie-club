import { parseCsvRecords } from "./csv";

describe("parseCsvRecords", () => {
  it("keys each row by the header", () => {
    expect(parseCsvRecords("Name,Year\nHeat,1995\nAlien,1979\n")).toStrictEqual([
      { Name: "Heat", Year: "1995" },
      { Name: "Alien", Year: "1979" },
    ]);
  });

  it("reads quoted fields holding commas, quotes and line breaks", () => {
    const csv =
      'Name,Review\r\n"Crouching Tiger, Hidden Dragon","She said ""no"".\r\nThen left."\r\n';

    expect(parseCsvRecords(csv)).toStrictEqual([
      { Name: "Crouching Tiger, Hidden Dragon", Review: 'She said "no".\r\nThen left.' },
    ]);
  });

  it("skips a byte-order mark and blank lines", () => {
    expect(
      parseCsvRecords(`${String.fromCharCode(0xfeff)}Name,Year\n\nHeat,1995\n\n`),
    ).toStrictEqual([{ Name: "Heat", Year: "1995" }]);
  });

  it("reads a last row with no line break after it, and a short row as empty fields", () => {
    expect(parseCsvRecords("Name,Year,Rating\nHeat,1995")).toStrictEqual([
      { Name: "Heat", Year: "1995", Rating: "" },
    ]);
  });

  it("reads an empty file as no rows", () => {
    expect(parseCsvRecords("")).toStrictEqual([]);
  });
});
