import { historyFromExport } from "./letterboxd";

const exportOf = (files: Record<string, string[]>) =>
  new Map(Object.entries(files).map(([name, lines]) => [name, lines.join("\n")]));

describe("historyFromExport", () => {
  it("takes a film's rating from its latest diary entry when it has no current rating", () => {
    const { finished } = historyFromExport(
      exportOf({
        "diary.csv": [
          "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date",
          "2023-02-01,Heat,1995,https://boxd.it/a,3,,,2023-01-31",
          "2024-02-01,Heat,1995,https://boxd.it/b,4,Yes,,2024-01-31",
        ],
      }),
    );

    expect(finished).toStrictEqual([
      { title: "Heat", year: 1995, score: 8, date: "2024-01-31T12:00:00.000Z", note: undefined },
    ]);
  });

  it("prefers the current rating to the diary's", () => {
    const { finished } = historyFromExport(
      exportOf({
        "diary.csv": [
          "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date",
          "2024-02-01,Heat,1995,https://boxd.it/b,4,,,2024-01-31",
        ],
        "ratings.csv": [
          "Date,Name,Year,Letterboxd URI,Rating",
          "2024-06-01,Heat,1995,https://boxd.it/a,2.5",
        ],
      }),
    );

    expect(finished[0]?.score).toBe(5);
  });

  it("keeps the latest review, without its formatting", () => {
    const { finished } = historyFromExport(
      exportOf({
        "reviews.csv": [
          "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date",
          '2024-01-02,Heat,1995,https://boxd.it/c,,,"<b>Later</b> &amp; better<br/>still",,2024-01-01',
          "2023-01-02,Heat,1995,https://boxd.it/d,,,First look,,2023-01-01",
        ],
      }),
    );

    expect(finished[0]?.note).toBe("Later & better\nstill");
  });

  it("leaves films already watched off the watch list, and lists the rest oldest first", () => {
    const history = historyFromExport(
      exportOf({
        "watched.csv": [
          "Date,Name,Year,Letterboxd URI",
          "2024-03-01,Alien,1979,https://boxd.it/e",
          "2024-01-01,Heat,1995,https://boxd.it/a",
        ],
        "watchlist.csv": [
          "Date,Name,Year,Letterboxd URI",
          "2024-04-01,Heat,1995,https://boxd.it/a",
          "2024-04-02,Dune,,https://boxd.it/f",
        ],
      }),
    );

    expect(history.finished.map((film) => film.title)).toStrictEqual(["Heat", "Alien"]);
    expect(history.wanted).toStrictEqual([
      { title: "Dune", year: undefined, date: "2024-04-02T12:00:00.000Z" },
    ]);
  });
});
