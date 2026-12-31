import { screen, within } from "@testing-library/vue";
import { http, HttpResponse } from "msw";

import DailyGameArchiveView from "../views/DailyGameArchiveView.vue";
import DailyGameView from "../views/DailyGameView.vue";
import { isDefined } from "@/../lib/checks/checks";
import { type DailyGameArchive, type DailyGamePuzzle } from "@/../lib/types/dailyGame";
import { ClubType } from "@/../lib/types/generated/db";
import { dailyGameHistoryApi } from "@/mocks/dailyGame";
import { dailyGamePuzzle } from "@/mocks/data/dailyGame";
import { server } from "@/mocks/server";
import { logIn, render } from "@/tests/utils";

/** The archive as the server lists it: up to tomorrow in UTC, newest first. */
const ARCHIVE: DailyGameArchive = {
  clubType: ClubType.MOVIE,
  puzzles: [
    { date: "2026-10-23", puzzle: 4 },
    { date: "2026-10-22", puzzle: 3 },
    { date: "2026-10-21", puzzle: 2 },
    { date: "2026-10-20", puzzle: 1 },
  ],
};

function serveArchive(archive: DailyGameArchive = ARCHIVE) {
  server.use(
    http.get("/api/daily-game/movie/archive", () => HttpResponse.json<DailyGameArchive>(archive)),
    http.get("/api/daily-game/movie/:date", ({ params }) => {
      const date = String(params.date);
      const entry = archive.puzzles.find((puzzle) => puzzle.date === date);
      return !isDefined(entry)
        ? HttpResponse.json({ error: "There was no puzzle that day" }, { status: 404 })
        : HttpResponse.json<DailyGamePuzzle>(dailyGamePuzzle(date, entry.puzzle));
    }),
  );
}

const renderArchive = async () => {
  const rendered = render(DailyGameArchiveView, { props: { clubType: ClubType.MOVIE } });
  await screen.findByRole("list", { name: "October 2026" });
  return rendered;
};

const puzzleLinks = (month = "October 2026") =>
  within(screen.getByRole("list", { name: month })).getAllByRole("link");

const puzzleLink = (name: string, month = "October 2026") =>
  within(screen.getByRole("list", { name: month })).getByRole("link", { name });

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 22, 9));
  serveArchive();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("DailyGameArchiveView", () => {
  it("lays out every puzzle up to the player's today on the month's calendar", async () => {
    await renderArchive();

    // Calendar order, each found by the name a screen reader announces.
    expect(puzzleLinks()).toStrictEqual([
      puzzleLink("#1, October 20, 2026"),
      puzzleLink("#2, October 21, 2026"),
      puzzleLink("#3, October 22, 2026, Today"),
    ]);
    expect(puzzleLink("#3, October 22, 2026, Today")).toHaveAttribute("aria-current", "date");
  });

  it("marks the past puzzle the player came from instead of today", async () => {
    render(DailyGameArchiveView, { props: { clubType: ClubType.MOVIE, selected: "2026-10-20" } });
    await screen.findByRole("list", { name: "October 2026" });

    expect(puzzleLink("#1, October 20, 2026")).toHaveAttribute("aria-current", "date");
    expect(puzzleLink("#3, October 22, 2026, Today")).not.toHaveAttribute("aria-current");
  });

  it("pages back through earlier months one at a time", async () => {
    serveArchive({
      clubType: ClubType.MOVIE,
      puzzles: [
        { date: "2026-10-02", puzzle: 3 },
        { date: "2026-10-01", puzzle: 2 },
        { date: "2026-09-30", puzzle: 1 },
      ],
    });
    const { user } = await renderArchive();

    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("October 2026");
    expect(screen.getByRole("button", { name: "Next month" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Previous month" }));

    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("September 2026");
    expect(puzzleLinks("September 2026")).toStrictEqual([
      puzzleLink("#1, September 30, 2026", "September 2026"),
    ]);
    expect(screen.getByRole("button", { name: "Previous month" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Next month" }));

    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("October 2026");
  });

  it("opens on the month of the past puzzle the player came from", async () => {
    serveArchive({
      clubType: ClubType.MOVIE,
      puzzles: [
        { date: "2026-10-02", puzzle: 3 },
        { date: "2026-10-01", puzzle: 2 },
        { date: "2026-09-30", puzzle: 1 },
      ],
    });
    render(DailyGameArchiveView, { props: { clubType: ClubType.MOVIE, selected: "2026-09-30" } });

    expect(await screen.findByRole("list", { name: "September 2026" })).toBeInTheDocument();
    expect(puzzleLink("#1, September 30, 2026", "September 2026")).toHaveAttribute(
      "aria-current",
      "date",
    );
  });

  it("names the browser tab after the archive", async () => {
    await renderArchive();

    expect(document.title).toBe("Reelated archive: play past puzzles");
  });

  it("sends today's puzzle to the game's own page and past ones to their day", async () => {
    await renderArchive();

    expect(puzzleLink("#3, October 22, 2026, Today")).toHaveAttribute("href", "/reelated");
    expect(puzzleLink("#1, October 20, 2026")).toHaveAttribute("href", "/reelated/2026-10-20");
  });

  it("shows how far the player got with each puzzle", async () => {
    const solved = render(DailyGameView, {
      props: { clubType: ClubType.MOVIE, date: "2026-10-20" },
    });
    await screen.findByRole("heading", { level: 1 });
    await solved.user.type(screen.getByRole("combobox", { name: "Guess a movie" }), "Heat");
    await solved.user.click(screen.getByRole("option", { name: "Heat (1995)" }));
    solved.unmount();

    const started = render(DailyGameView, {
      props: { clubType: ClubType.MOVIE, date: "2026-10-21" },
    });
    await screen.findByRole("heading", { level: 1 });
    await started.user.type(screen.getByRole("combobox", { name: "Guess a movie" }), "Jaws");
    await started.user.click(screen.getByRole("option", { name: "Jaws (1975)" }));
    started.unmount();

    await renderArchive();

    expect(puzzleLinks()).toStrictEqual([
      puzzleLink("#1, October 20, 2026, Solved"),
      puzzleLink("#2, October 21, 2026, In progress"),
      puzzleLink("#3, October 22, 2026, Today"),
    ]);
  });

  it("shows the puzzles a signed-in player finished on another device", async () => {
    server.use(
      ...dailyGameHistoryApi([
        { date: "2026-10-20", solved: false, guesses: 6, hints: 1, solvedOnTheDay: false },
        { date: "2026-10-21", solved: true, guesses: 2, hints: 0, solvedOnTheDay: true },
      ]),
    );
    const { pinia } = render(DailyGameArchiveView, { props: { clubType: ClubType.MOVIE } });
    logIn(pinia);

    expect(await screen.findByRole("link", { name: /^#2, .*, Solved$/ })).toBeInTheDocument();
    expect(puzzleLinks()).toStrictEqual([
      puzzleLink("#1, October 20, 2026, Gave up"),
      puzzleLink("#2, October 21, 2026, Solved"),
      puzzleLink("#3, October 22, 2026, Today"),
    ]);
  });

  it("says so before the first puzzle", async () => {
    serveArchive({ clubType: ClubType.MOVIE, puzzles: [] });

    render(DailyGameArchiveView, { props: { clubType: ClubType.MOVIE } });

    expect(await screen.findByRole("heading", { name: "No puzzles yet" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Today's puzzle" })).toHaveAttribute(
      "href",
      "/reelated",
    );
  });

  it("still links to today's puzzle when the archive can't be loaded", async () => {
    server.use(
      http.get("/api/daily-game/movie/archive", () =>
        HttpResponse.json({ error: "Something went wrong" }, { status: 500 }),
      ),
    );

    render(DailyGameArchiveView, { props: { clubType: ClubType.MOVIE } });

    expect(
      await screen.findByRole("heading", { name: "Couldn't load the archive" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Today's puzzle" })).toHaveAttribute(
      "href",
      "/reelated",
    );
  });

  it("follows the mode switch to the TV archive", async () => {
    server.use(
      http.get("/api/daily-game/tv/archive", () =>
        HttpResponse.json<DailyGameArchive>({
          clubType: ClubType.TV,
          puzzles: [{ date: "2026-10-22", puzzle: 1 }],
        }),
      ),
    );
    const page = await renderArchive();

    // The router keeps this view when the mode switch changes the route.
    await page.rerender({ clubType: ClubType.TV });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Reelated TV archive" }),
    ).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /^#1, / })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^#3, / })).not.toBeInTheDocument();
  });
});
