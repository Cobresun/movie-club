import { screen, waitFor, within } from "@testing-library/vue";
import { delay, http, HttpResponse } from "msw";

import { ensure, isDefined } from "../../../../lib/checks/checks.js";
import AdminDashboardView from "../views/AdminDashboardView.vue";
import adminMetrics from "@/mocks/data/adminMetrics.json";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { server } from "@/mocks/server";
import { render } from "@/tests/utils";

// WidgetShell mounts the v-reveal directive, which constructs a real
// IntersectionObserver — absent in jsdom.
mockIntersectionObserver();

vi.mock("ag-charts-vue3", async () => import("@/mocks/agCharts"));

/** The Pulse tile for `label`, once the dashboard has loaded. */
const pulseTile = async (label: string) =>
  within(await screen.findByRole("group", { name: label }));

describe("AdminDashboardView", () => {
  it("leads with the range's headline numbers and how they moved", async () => {
    render(AdminDashboardView);

    const clubs = await pulseTile("Active clubs");
    expect(clubs.getByText("3")).toBeInTheDocument();
    expect(clubs.getByText("+200%")).toBeInTheDocument();
    expect(clubs.getByText("vs prior 30 days")).toBeInTheDocument();

    expect((await pulseTile("Reviews")).getByText("−20%")).toBeInTheDocument();
    // From zero, the change is absolute rather than an infinite percentage.
    expect((await pulseTile("Comments")).getByText("+5")).toBeInTheDocument();
    expect((await pulseTile("Active people")).getByText("No change")).toBeInTheDocument();
    expect(screen.getByText(/32 reviews/)).toBeInTheDocument();
  });

  it("reloads every section for the time frame picked", async () => {
    server.use(
      http.get("/api/admin/metrics", ({ request }) => {
        const range = new URL(request.url).searchParams.get("range");
        if (range !== "all") return HttpResponse.json(adminMetrics);
        return HttpResponse.json({
          ...adminMetrics,
          range: "all",
          pulse: {
            ...adminMetrics.pulse,
            activeClubs: { current: 36 },
          },
        });
      }),
    );

    const { user } = render(AdminDashboardView);
    await pulseTile("Active clubs");

    await user.click(screen.getByRole("tab", { name: "All" }));

    const clubs = await pulseTile("Active clubs");
    expect(await clubs.findByText("36")).toBeInTheDocument();
    // All time has no period before it to compare with.
    expect(clubs.queryByText(/vs prior/)).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "All" })).toHaveAttribute("aria-selected", "true");
  });

  it("shows which titles are being reviewed, rated, fought over, and queued", async () => {
    const { user } = render(AdminDashboardView);

    const reviewed = await screen.findByRole("list", { name: "Popular" });
    expect(within(reviewed).getByText("The Matrix")).toBeInTheDocument();
    expect(within(reviewed).getByText("6 reviews · 2 clubs")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Top rated" }));
    const rated = screen.getByRole("list", { name: "Top rated" });
    expect(within(rated).getAllByRole("listitem")[0]).toHaveTextContent("Dune: Part Two");
    expect(within(rated).getByLabelText("Average score 8.5")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Divisive" }));
    expect(screen.getByLabelText("Scores spread ±3.1")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Wanted" }));
    const wanted = screen.getByRole("list", { name: "Wanted" });
    expect(within(wanted).getByText("Oppenheimer")).toBeInTheDocument();
    expect(within(wanted).getByText("Queued by 3 clubs")).toBeInTheDocument();
  });

  it("says why a board is empty rather than showing a blank card", async () => {
    server.use(
      http.get("/api/admin/metrics", () =>
        HttpResponse.json({
          ...adminMetrics,
          works: { ...adminMetrics.works, highestRated: [] },
        }),
      ),
    );

    const { user } = render(AdminDashboardView);
    await screen.findByRole("list", { name: "Popular" });

    await user.click(screen.getByRole("tab", { name: "Top rated" }));

    expect(
      screen.getByText("No title has three or more reviews in the last 30 days."),
    ).toBeInTheDocument();
  });

  it("names who is in the busiest clubs and flags new ones that never got going", async () => {
    const { user } = render(AdminDashboardView);

    const busiest = await screen.findByRole("list", { name: "Busiest clubs" });
    expect(within(busiest).getByRole("link", { name: /Cobresun/ })).toBeInTheDocument();
    expect(within(busiest).getByText(/Brian Norman, Kevin, sunny \+1/)).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "New" }));

    const newest = screen.getByRole("list", { name: "New clubs" });
    const undated = within(newest)
      .getAllByRole("listitem")
      .find((item) => isDefined(within(item).queryByRole("link", { name: /Undated Club/ })));
    expect(within(ensure(undated)).getByText("Not started")).toBeInTheDocument();
  });

  it("breaks each person's activity down by kind", async () => {
    const { user } = render(AdminDashboardView);

    const people = await screen.findByRole("list", { name: "Most active people" });
    expect(
      within(people).getByText("21 reviews · 4 comments · 9 list adds · 3 clubs"),
    ).toBeInTheDocument();
    // Kinds they never did are left out rather than listed as zero.
    expect(within(people).getByText("1 comment · 1 club")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Newcomers" }));

    const newcomers = screen.getByRole("list", { name: "Newcomers" });
    expect(within(newcomers).getByText("Fresh Face")).toBeInTheDocument();
    expect(within(newcomers).getByText("No activity yet")).toBeInTheDocument();
  });

  it("compares signups per channel in the range, with how many of each activated", async () => {
    render(AdminDashboardView);

    const channels = await screen.findByRole("list", { name: "Channels" });
    const [invite, share, , , notRecorded] = within(channels).getAllByRole("listitem");

    expect(invite).toHaveTextContent("Club invite");
    expect(invite).toHaveTextContent("5 signups");
    expect(invite).toHaveTextContent("80% activated (4)");
    // A channel nobody came through reads as a dash, not 0%.
    expect(share).toHaveTextContent("Shared page");
    expect(share).toHaveTextContent("—");
    // Accounts that predate tracking keep their own row.
    expect(notRecorded).toHaveTextContent("Not recorded");
  });

  it("names who referral signups came from and which campaign brought them", async () => {
    const { user } = render(AdminDashboardView);
    await screen.findByRole("list", { name: "Channels" });

    await user.click(screen.getByRole("tab", { name: "Referrers" }));
    const [birthdayBot] = within(screen.getByRole("list", { name: "Referrers" })).getAllByRole(
      "listitem",
    );
    expect(birthdayBot).toHaveTextContent("birthdaybot");
    expect(birthdayBot).toHaveTextContent("2 signups");

    await user.click(screen.getByRole("tab", { name: "Campaigns" }));
    const [reddit] = within(screen.getByRole("list", { name: "Campaigns" })).getAllByRole(
      "listitem",
    );
    expect(reddit).toHaveTextContent("reddit");
    expect(reddit).toHaveTextContent("test1_bookclub");
    expect(reddit).toHaveTextContent("14 signups");
    expect(reddit).toHaveTextContent("36% activated (5)");
  });

  it("explains how to tag a link before any campaign has brought a signup", async () => {
    server.use(
      http.get("/api/admin/metrics", () =>
        HttpResponse.json({
          ...adminMetrics,
          acquisition: { ...adminMetrics.acquisition, campaigns: [] },
        }),
      ),
    );
    const { user } = render(AdminDashboardView);
    await screen.findByRole("list", { name: "Channels" });

    await user.click(screen.getByRole("tab", { name: "Campaigns" }));

    expect(
      screen.getByText(/No signups from tagged links in the last 30 days/),
    ).toBeInTheDocument();
  });

  it("lists the latest reviews with their scores", async () => {
    render(AdminDashboardView);

    const feed = await screen.findByRole("list", { name: "Latest activity" });
    const [review, comment] = within(feed).getAllByRole("listitem");

    expect(review).toHaveTextContent("Brian Norman scored The Matrix");
    expect(review).toHaveTextContent("8.5");
    expect(comment).toHaveTextContent("Kevin commented on The Matrix");
  });

  it("shows health rates with the fraction behind them, and where clubs stand", async () => {
    render(AdminDashboardView);

    expect(await screen.findByText("5 of 13 people who signed in")).toBeInTheDocument();
    expect(screen.getByText("38%")).toBeInTheDocument();
    expect(screen.getByText("58")).toBeInTheDocument();
    expect(screen.getByText(/never started/)).toBeInTheDocument();
    expect(screen.getByText(/clubs have no members left at all/)).toBeInTheDocument();
  });

  it("compares the daily game's modes side by side", async () => {
    render(AdminDashboardView);

    expect(await screen.findByRole("heading", { name: "Reelated", level: 2 })).toBeInTheDocument();
    const modes = screen.getByRole("table", { name: "Reelated modes" });
    const cells = (mode: string) =>
      within(within(modes).getByRole("row", { name: new RegExp(`^${mode} `) }))
        .getAllByRole("cell")
        .map((cell) => cell.textContent?.trim());
    expect(cells("Movies")).toStrictEqual(["48", "130", "80%", "6", "24%", "56%", "Fair"]);
    expect(cells("TV")).toStrictEqual(["12", "20", "45%", "15", "70%", "42%", "Hard"]);
  });

  it("shows how many play the daily game, and how hard it plays", async () => {
    render(AdminDashboardView);

    const players = await pulseTile("Players");
    expect(players.getByText("48")).toBeInTheDocument();
    expect(players.getByText("+140%")).toBeInTheDocument();
    expect((await pulseTile("Games finished")).getByText("130")).toBeInTheDocument();
    const daily = await pulseTile("Players a day");
    expect(daily.getByText("7.7")).toBeInTheDocument();
    expect(daily.getByText("Busiest: 14 on Sep 25")).toBeInTheDocument();
    expect(screen.getByText("27 of 48 players")).toBeInTheDocument();

    expect(screen.getByText("104 of 130 games")).toBeInTheDocument();
    expect(screen.getByText("Middle half took 4–9")).toBeInTheDocument();
    expect(screen.getByText("31 of 130 games")).toBeInTheDocument();
    expect(screen.getByText("Median guesses of 26 give-ups")).toBeInTheDocument();
    const bands = within(screen.getByRole("region", { name: "How games ended" }));
    expect(bands.getAllByRole("listitem").at(1)).toHaveTextContent("4–6 guesses: 54 games, 42%");
    expect(bands.getAllByRole("listitem").at(-1)).toHaveTextContent("Gave up: 26 games, 20%");
  });

  it("gives one number for the middle half when every solve took the same", async () => {
    const [movies, ...rest] = adminMetrics.dailyGames;
    server.use(
      http.get("/api/admin/metrics", () =>
        HttpResponse.json({
          ...adminMetrics,
          dailyGames: [{ ...movies, guesses: [{ guesses: 5, solved: 4, gaveUp: 0 }] }, ...rest],
        }),
      ),
    );
    render(AdminDashboardView);

    expect(await screen.findByText("Middle half took 5")).toBeInTheDocument();
  });

  it("rates each puzzle's difficulty, and can put the hardest first", async () => {
    const { user } = render(AdminDashboardView);

    const puzzles = await screen.findByRole("table", { name: "Reelated puzzles" });
    const [, newest, , unplayed] = within(puzzles).getAllByRole("row");
    expect(within(newest).getByRole("rowheader")).toHaveTextContent("#12 Sep 26");
    expect(
      within(newest)
        .getAllByRole("cell")
        .map((cell) => cell.textContent?.trim()),
    ).toStrictEqual(["Reveal", "9", "89%", "5", "22%", "Fair"]);
    // A day whose answer has left the catalog and nobody finished.
    expect(
      within(unplayed)
        .getAllByRole("cell")
        .map((cell) => cell.textContent?.trim()),
    ).toStrictEqual(["—", "0", "—", "—", "—", "Too few players"]);

    await user.click(screen.getByRole("tab", { name: "Hardest" }));

    expect(
      within(puzzles)
        .getAllByRole("rowheader")
        .map((cell) => cell.textContent?.trim()),
    ).toStrictEqual(["#11 Sep 25", "#12 Sep 26", "#10 Sep 24"]);
  });

  it("shows how many of the daily game's signed-out players went on to a club", async () => {
    render(AdminDashboardView);

    const steps = within(await screen.findByRole("list", { name: "From player to club" }));
    expect(steps.getAllByRole("listitem").map((step) => step.textContent)).toStrictEqual([
      expect.stringMatching(/Signed-out players\s*31\s*Finished a puzzle/),
      expect.stringMatching(/Clicked start a club\s*9\s*29% of players/),
      expect.stringMatching(/Signed up\s*4\s*44% of clicks/),
      expect.stringMatching(/Active in a club\s*3\s*75% of signups/),
    ]);
    expect(screen.getByText("Plus 2 signups from shared results.")).toBeInTheDocument();
  });

  it("switches the detail to another mode", async () => {
    const { user } = render(AdminDashboardView);
    await screen.findByRole("table", { name: "Reelated puzzles" });

    await user.click(screen.getByRole("tab", { name: "TV" }));

    const puzzles = screen.getByRole("table", { name: "Reelated TV puzzles" });
    expect(within(puzzles).getAllByRole("rowheader").at(0)).toHaveTextContent("#3 Sep 26");
    expect((await pulseTile("Players")).getByText("12")).toBeInTheDocument();
    // More signups than clicks: they came from other links, so no share is given.
    const steps = within(screen.getByRole("list", { name: "From player to club" }));
    expect(steps.getAllByRole("listitem").at(2)).toHaveTextContent(/^Signed up\s*2\s*$/);
  });

  it("keeps each puzzle's answer hidden until it is asked for", async () => {
    const { user } = render(AdminDashboardView);

    await user.click(await screen.findByRole("button", { name: "Reveal the answer to #12" }));

    const puzzles = screen.getByRole("table", { name: "Reelated puzzles" });
    expect(within(puzzles).getByText("Heat")).toBeInTheDocument();
    expect(within(puzzles).queryByText("Paddington 2")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reveal the answer to #11" })).toBeInTheDocument();
  });

  it("explains that monthly actives need snapshots before there is a trend", async () => {
    const { user } = render(AdminDashboardView);
    await pulseTile("Active clubs");

    await user.click(screen.getByRole("tab", { name: "Monthly actives" }));

    expect(await screen.findByText("No snapshots in this range yet.")).toBeInTheDocument();
  });

  it("holds the page's shape with a placeholder while metrics load", async () => {
    server.use(http.get("/api/admin/metrics", () => delay("infinite")));

    render(AdminDashboardView);

    expect(await screen.findByRole("status", { name: "Loading metrics" })).toBeInTheDocument();
    // The range picker stays usable rather than waiting behind the placeholder.
    expect(screen.getByRole("tab", { name: "90D" })).toBeInTheDocument();
  });

  it("explains the situation instead of erroring when the API says 401", async () => {
    server.use(
      http.get("/api/admin/metrics", () => new HttpResponse(null, { status: 401 })),
      http.get("/api/admin/metrics/history", () => new HttpResponse(null, { status: 401 })),
    );

    render(AdminDashboardView);

    expect(await screen.findByText("Not available")).toBeInTheDocument();
    expect(screen.getByText(/limited to site administrators/)).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load metrics")).not.toBeInTheDocument();
  });

  it("offers a retry when the request fails for some other reason", async () => {
    server.use(
      http.get("/api/admin/metrics", () => new HttpResponse(null, { status: 500 })),
      http.get("/api/admin/metrics/history", () => new HttpResponse(null, { status: 500 })),
    );

    render(AdminDashboardView);

    await waitFor(() => {
      expect(screen.getByText("Couldn't load metrics")).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});
