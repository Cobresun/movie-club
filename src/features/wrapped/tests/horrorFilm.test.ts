import { makeMember, makeMovie } from "../../statistics/tests/fixtures";
import { computeHorrorFilm } from "../horrorFilm";

const NAMES = [
  "Ana",
  "Ben",
  "Chloe",
  "Dan",
  "Esi",
  "Femi",
  "Greta",
  "Hugo",
  "Ines",
  "Jamal",
  "Kit",
];
const cast = NAMES.map((name) => makeMember({ id: name.toLowerCase(), name: `${name} Smith` }));

/** One movie per column; each member's row is their scores, undefined where they gave none. */
function club(rows: Record<string, (number | undefined)[]>, addedBy: string[] = []) {
  const count = Math.max(...Object.values(rows).map((scores) => scores.length));
  return Array.from({ length: count }, (_, index) =>
    makeMovie({
      id: String(index),
      title: `Movie ${index + 1}`,
      addedBy: addedBy[index],
      userScores: Object.fromEntries(
        Object.entries(rows).map(([member, scores]) => [member, scores[index]]),
      ),
    }),
  );
}

const filmFor = (...args: Parameters<typeof club>) =>
  computeHorrorFilm(club(...args), cast, "movies");

function orderFor(...args: Parameters<typeof club>) {
  const film = filmFor(...args);
  if (film?.kind !== "order") throw new Error("Expected the club to be put in an order");
  return film;
}

describe("computeHorrorFilm", () => {
  it("loses the softest scorer first and lets the toughest out", () => {
    const film = orderFor({ ana: [9, 9, 9], ben: [7, 7, 7], chloe: [4, 4, 4] });
    expect(film.lost.map(({ member, minute }) => [member.name, minute])).toStrictEqual([
      ["Ana Smith", 4],
      ["Ben Smith", 36],
    ]);
    expect(film.lost[0]).toMatchObject({
      act: "Heard a noise.",
      also: "Softest scorer, 9.0",
    });
    expect(film.survivor).toMatchObject({
      act: "Stayed in the car.",
      also: "Toughest scorer, 4.0",
    });
  });

  it("brings the first to go back for a second scene in a club of two", () => {
    const film = orderFor({ ana: [9, 7, 8], ben: [4, 7, 7] });
    expect(film.lost).toMatchObject([
      { act: "Heard a noise.", minute: 4 },
      { act: "Came back.", also: "Gave a 9 to Movie 1", minute: 9 },
    ]);
  });

  it("casts whoever picked the year's flop as the one who chose the cabin", () => {
    const film = orderFor({ ana: [9, 9, 4, 9], ben: [7, 7, 3, 7], chloe: [5, 5, 2, 5] }, [
      "ana",
      "ana",
      "ben",
      "ana",
    ]);
    expect(film.lost[1]).toMatchObject({ act: "Chose the cabin.", also: "Also chose Movie 3" });
  });

  it("gives every member of a big club a different part", () => {
    const rows = Object.fromEntries(
      NAMES.slice(0, 10).map((name, index) => [
        name.toLowerCase(),
        [9, 8, 7, 8, 9].map((score) => score - index * 0.4),
      ]),
    );
    const film = orderFor(rows);
    expect(film.lost).toHaveLength(9);
    expect(film.unlisted).toBe(0);
    expect(new Set(film.lost.map(({ act }) => act)).size).toBe(9);
  });

  it("counts the members a full card has no room for", () => {
    const rows = Object.fromEntries(
      NAMES.map((name, index) => [name.toLowerCase(), [9, 8, 7].map((s) => s - index * 0.4)]),
    );
    expect(orderFor(rows)).toMatchObject({ unlisted: 1 });
  });

  it("keeps members who barely scored at home", () => {
    const film = orderFor({ ana: [9, 9, 9], ben: [5, 5, 5], chloe: [7, undefined, undefined] });
    expect(film.stayedHome.map(({ name }) => name)).toStrictEqual(["Chloe Smith"]);
  });

  it("loses everyone at once when nobody scores softer than anybody else", () => {
    expect(filmFor({ ana: [7, 7.5, 7], ben: [7, 7, 7], chloe: [7.5, 7, 7] })).toMatchObject({
      kind: "together",
      lowest: "7.0",
      highest: "7.2",
    });
  });

  it("has nothing to say about one member alone", () => {
    expect(filmFor({ ana: [7, 8, 9] })).toBeUndefined();
  });
});
