import { type UserEvent } from "@testing-library/user-event";
import { fireEvent, screen, within } from "@testing-library/vue";
import { http, HttpResponse } from "msw";

import { type ClubPreview } from "../../../../lib/types/club";
import { ClubType, WorkType } from "../../../../lib/types/generated/db";
import {
  type DetailedReviewListItem,
  type NextWorkResponse,
  type ReviewScores,
} from "../../../../lib/types/lists";
import { type TMDBWatchProvidersResponse } from "../../../../lib/types/tmdb";
import { type TMDBTvEpisodeData } from "../../../../lib/types/tv";
import ReviewView from "../views/ReviewView.vue";
import club from "@/mocks/data/club";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { server } from "@/mocks/server";
import { tvReviewsApi } from "@/mocks/tvReviews";
import { logIn, render, setViewport } from "@/tests/utils";

mockIntersectionObserver();

const SHOW_ID = "95396";

/** The signed-in member in `logIn`. */
const SIGNED_IN = "2";

function scores(...entries: { memberId: string; score: number }[]): ReviewScores {
  const average = entries.reduce((total, entry) => total + entry.score, 0) / entries.length;
  const result: ReviewScores = {
    average: { id: "average", created_date: "2026-03-04T00:00:00.000Z", score: average },
  };
  for (const entry of entries) {
    result[entry.memberId] = {
      id: `r-${entry.memberId}`,
      created_date: "2026-03-04T00:00:00.000Z",
      score: entry.score,
    };
  }
  return result;
}

const seriesFields = {
  kind: "tv" as const,
  showId: SHOW_ID,
  showTitle: "Severance",
  genres: ["Drama"],
  creators: ["Dan Erickson"],
  networks: ["Apple TV+"],
  castNames: [],
};

function episode(
  episodeNumber: number,
  title: string,
  entries: { memberId: string; score: number }[],
): DetailedReviewListItem {
  return {
    id: `e${episodeNumber}`,
    parentId: "show-1",
    title,
    type: WorkType.TV,
    createdDate: "2026-03-04T00:00:00.000Z",
    externalId: `${SHOW_ID}:1:${episodeNumber}`,
    scores: scores(...entries),
    externalData: {
      ...seriesFields,
      level: "episode",
      seasonNumber: 1,
      episodeNumber,
      title,
    },
  };
}

const show: DetailedReviewListItem = {
  id: "show-1",
  title: "Severance",
  type: WorkType.TV,
  createdDate: "2026-02-01T00:00:00.000Z",
  externalId: SHOW_ID,
  imageUrl: "https://image.tmdb.org/t/p/w154/severance.jpg",
  scores: {},
  externalData: {
    ...seriesFields,
    level: "show",
    title: "Severance",
    numberOfSeasons: 2,
    seasons: [
      { seasonNumber: 1, name: "Season 1", episodeCount: 9 },
      { seasonNumber: 2, name: "Season 2", episodeCount: 10 },
    ],
  },
};

/**
 * Member "1" scored two episodes, member "2" only the second — the case where
 * averaging every review row and averaging each member's own episodes disagree.
 */
const tvReviews = [
  show,
  episode(1, "Good News About Hell", [{ memberId: "1", score: 6 }]),
  episode(2, "Half Loop", [
    { memberId: "1", score: 6 },
    { memberId: SIGNED_IN, score: 10 },
  ]),
];

function tmdbEpisode(
  seasonNumber: number,
  episodeNumber: number,
  name: string,
  airDate: string,
  overview?: string,
) {
  return {
    episode_number: episodeNumber,
    season_number: seasonNumber,
    name,
    overview,
    still_path: null,
    air_date: airDate,
  } satisfies TMDBTvEpisodeData;
}

const tmdbSeasons = {
  1: [
    tmdbEpisode(1, 1, "Good News About Hell", "2022-02-18"),
    tmdbEpisode(1, 2, "Half Loop", "2022-02-18"),
    tmdbEpisode(
      1,
      3,
      "In Perpetuity",
      "2022-02-25",
      "Mark and his team take a field trip to the Perpetuity Wing.",
    ),
  ],
  2: [
    tmdbEpisode(2, 1, "Hello, Ms. Cobel", "2025-01-17"),
    tmdbEpisode(2, 2, "Not Out Yet", "2999-01-01"),
  ],
};

/** A show the club can add, as the server returns it once added. */
const theBear: DetailedReviewListItem = {
  ...show,
  id: "show-2",
  title: "The Bear",
  externalId: "136315",
  imageUrl: "https://image.tmdb.org/t/p/w154/bear.jpg",
  externalData: {
    ...seriesFields,
    showId: "136315",
    showTitle: "The Bear",
    level: "show",
    title: "The Bear",
    numberOfSeasons: 1,
    seasons: [{ seasonNumber: 1, name: "Season 1", episodeCount: 8 }],
  },
};

function useTvClub(reviews: DetailedReviewListItem[] = tvReviews) {
  server.use(
    http.get("/api/club/:id", () => HttpResponse.json<ClubPreview>({ ...club, type: ClubType.TV })),
    ...tvReviewsApi({ reviews, userId: SIGNED_IN, seasons: tmdbSeasons, catalog: [theBear] }),
    http.get("https://api.themoviedb.org/3/search/tv", () =>
      HttpResponse.json({
        page: 1,
        total_pages: 1,
        total_results: 1,
        results: [{ id: 136315, name: "The Bear", poster_path: "/bear.jpg" }],
      }),
    ),
  );
}

/** The club slug the mocked route carries, which score saves refetch under. */
const CLUB_SLUG = "test-club";

/** Renders the club signed in; Severance, its latest show, opens on season 1. */
async function renderSeverance(reviews: DetailedReviewListItem[] = tvReviews) {
  useTvClub(reviews);
  const rendered = render(ReviewView, { props: { clubSlug: CLUB_SLUG } });
  logIn(rendered.pinia);
  await screen.findByRole("heading", { name: "In Perpetuity", level: 4 });
  return rendered;
}

/** The row on the season's episode list carrying `title`. */
function episodeRow(title: string) {
  const episodes = within(screen.getByRole("list", { name: "Season 1 episodes" }));
  const row = episodes
    .getAllByRole("listitem")
    .find((item) => within(item).queryByRole("heading", { name: title }));
  if (row === undefined) throw new Error(`No episode row for ${title}`);
  return row;
}

async function saveScore(user: UserEvent, value: string) {
  await user.type(await screen.findByRole("spinbutton", { name: "Score" }), value);
  await user.click(screen.getByRole("button", { name: "Save score" }));
}

/** Five episodes of another show the member scored in another club — enough
 * for Score Assist to compare against. */
function scoredEpisodesElsewhere() {
  server.use(
    http.get("/api/member/scores", () =>
      HttpResponse.json(
        [3, 4, 5, 6, 7].map((value, index) => ({
          workId: `other-${index}`,
          clubId: "9",
          clubName: "Another club",
          clubSlug: "another-club",
          type: WorkType.TV,
          title: `Other episode ${index}`,
          externalId: `1399:1:${index + 1}`,
          externalData: { ...seriesFields, showId: "1399", level: "episode" },
          score: value,
          scoredDate: "2026-03-04T00:00:00.000Z",
        })),
      ),
    ),
  );
}

describe("TV reviews", () => {
  it("lists each show with its rolled-up score and coverage", async () => {
    await renderSeverance();

    expect(screen.getByRole("heading", { name: /^Severance/, level: 2 })).toBeInTheDocument();
    // Per member first: member 1 averages 6 over their two episodes, member 2
    // scored a single 10, so the club sits at 8 — not the 7.33 that averaging
    // all three review rows would give.
    expect(screen.getByRole("button", { name: "Severance, average 8.0" })).toBeInTheDocument();
    expect(screen.getByText("2/19 episodes")).toBeInTheDocument();
  });

  it("opens the newest show on a first visit, before anyone has scored", async () => {
    await renderSeverance([show]);

    expect(screen.getByRole("tab", { name: /^Season 1/ })).toHaveAttribute("aria-selected", "true");
  });

  it("keeps the show's score from a screen reader until you have scored", async () => {
    await renderSeverance([
      show,
      episode(1, "Good News About Hell", [{ memberId: "1", score: 6 }]),
    ]);

    expect(screen.getByRole("button", { name: "Severance, scores hidden" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /average/ })).not.toBeInTheDocument();
  });

  it("lists the show's scores in its details, averaged where a member scored only episodes", async () => {
    const { user } = await renderSeverance();

    await user.click(screen.getByRole("button", { name: "Severance details" }));

    expect(await screen.findByRole("button", { name: "Rate this show" })).toBeInTheDocument();
    expect(screen.queryByText(/No scores yet/)).not.toBeInTheDocument();
  });

  it("offers to rate the show, not an episode, from its details on desktop", async () => {
    setViewport(true);
    const { user } = await renderSeverance([show]);

    await user.click(screen.getByRole("button", { name: "Severance details" }));
    await user.click(await screen.findByRole("button", { name: "Rate this show" }));

    expect(screen.getByText("Score this show")).toBeInTheDocument();
  });

  it("shares a show from its details once you have scored any of its episodes", async () => {
    const { user } = await renderSeverance();

    await user.click(screen.getByRole("button", { name: "Severance details" }));
    await user.click(await screen.findByRole("button", { name: "Share" }));

    await expect(navigator.clipboard.readText()).resolves.toBe(
      `${window.location.origin}/share/club/${CLUB_SLUG}/review/show-1`,
    );
  });

  it("does not offer to share a show you have not scored any of", async () => {
    const { user } = await renderSeverance([
      show,
      episode(1, "Good News About Hell", [{ memberId: "1", score: 6 }]),
    ]);

    await user.click(screen.getByRole("button", { name: "Severance details" }));

    expect(await screen.findByRole("button", { name: "Rate this show" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Share" })).not.toBeInTheDocument();
  });

  it("shows a show's creators, networks and recurring cast in its details", async () => {
    const { user } = await renderSeverance();
    server.use(
      http.get("/api/club/:id/work/:workId/details", () =>
        HttpResponse.json({
          ...show.externalData,
          actors: [{ name: "Adam Scott", character: "Mark Scout", profilePath: null }],
        }),
      ),
    );

    await user.click(screen.getByRole("button", { name: "Severance details" }));

    expect(await screen.findByText("Adam Scott")).toBeInTheDocument();
    expect(screen.getByText("Dan Erickson")).toBeInTheDocument();
    expect(screen.getByText("Apple TV+")).toBeInTheDocument();
  });

  it("opens on the season the club is in, listing every episode scored or not", async () => {
    await renderSeverance();

    expect(screen.getByRole("heading", { name: "Good News About Hell" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Half Loop" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Season 1/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: /^Season 2/ })).toHaveAttribute(
      "aria-selected",
      "false",
    );
    expect(screen.getByText("2/9 episodes")).toBeInTheDocument();
  });

  it("offers to score only the aired episodes you have not scored", async () => {
    await renderSeverance();

    expect(screen.getByRole("button", { name: "Score In Perpetuity" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Score Good News About Hell" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Score Half Loop" })).not.toBeInTheDocument();
  });

  it("shows everyone's score on an episode you rated, on a phone", async () => {
    await renderSeverance();

    // Member 1 gave both episodes a 6 and member 2, signed in, gave Half Loop
    // a 10: both are on its row, with the club's average beside them.
    const halfLoop = within(episodeRow("Half Loop"));
    const chips = within(halfLoop.getByRole("list", { name: "Scores" }));
    expect(chips.getByText("6")).toBeInTheDocument();
    expect(chips.getByText("10")).toBeInTheDocument();
    expect(halfLoop.getByText("8.0")).toBeInTheDocument();
  });

  it("keeps others' episode scores from a screen reader until you have scored", async () => {
    await renderSeverance();

    const goodNews = within(episodeRow("Good News About Hell"));
    const chips = within(goodNews.getByRole("list", { name: "Scores" }));
    expect(chips.getByText("6")).toHaveAttribute("aria-hidden", "true");
  });

  it("dates each episode, telling the ones still to air apart", async () => {
    const { user } = await renderSeverance();

    expect(screen.getAllByText("Feb 18, 2022")).toHaveLength(2);

    await user.click(screen.getByRole("tab", { name: "Season 2" }));

    expect(await screen.findByText("Jan 17, 2025")).toBeInTheDocument();
    expect(screen.getByText("Airs Jan 1, 2999")).toBeInTheDocument();
  });

  it("opens an episode's details from its row, keeping others' scores hidden until revealed", async () => {
    const { user } = await renderSeverance();

    await user.click(screen.getByRole("button", { name: "Good News About Hell" }));

    expect(
      await screen.findByRole("heading", { name: /^Severance: Good News About Hell/, level: 2 }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reveal club scores" }));

    expect(screen.queryByRole("button", { name: "Reveal club scores" })).not.toBeInTheDocument();
  });

  it("scores an episode nobody has scored yet from its row", async () => {
    const { user } = await renderSeverance();

    await user.click(screen.getByRole("button", { name: "Score In Perpetuity" }));
    await saveScore(user, "7.5");

    expect(await screen.findByText("3/9 episodes")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Score In Perpetuity" })).not.toBeInTheDocument();

    // Now on the reviews list, the episode's score is yours to edit.
    await user.click(screen.getByRole("button", { name: "In Perpetuity" }));
    expect(await screen.findByRole("button", { name: /edit score/i })).toBeInTheDocument();
  });

  it("offers score assist on an episode nobody has scored, saving its suggestion", async () => {
    scoredEpisodesElsewhere();
    const { user } = await renderSeverance();

    await user.click(screen.getByRole("button", { name: "Score In Perpetuity" }));
    await user.click(await screen.findByRole("button", { name: /Compare to decide/ }));
    expect(
      await screen.findByRole("heading", { name: "Which episode did you like more?" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Too close to call" }));
    await user.click(await screen.findByRole("button", { name: "Save score" }));

    expect(await screen.findByText("3/9 episodes")).toBeInTheDocument();
  });

  it("opens a scored episode onto its details", async () => {
    const { user } = await renderSeverance();

    await user.click(screen.getByRole("button", { name: "Half Loop" }));

    expect(
      await screen.findByRole("heading", { name: /^Severance: Half Loop/, level: 2 }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /edit score/i })).toBeInTheDocument();
  });

  it("shows where an episode's show streams in its details", async () => {
    server.use(
      http.get(`https://api.themoviedb.org/3/tv/${SHOW_ID}/watch/providers`, () =>
        HttpResponse.json<TMDBWatchProvidersResponse>({
          id: Number(SHOW_ID),
          results: {
            US: {
              link: `https://www.themoviedb.org/tv/${SHOW_ID}/watch?locale=US`,
              flatrate: [
                {
                  provider_id: 350,
                  provider_name: "Apple TV Plus",
                  logo_path: "/atv.jpg",
                  display_priority: 1,
                },
              ],
            },
          },
        }),
      ),
    );
    const { user } = await renderSeverance();

    await user.click(screen.getByRole("button", { name: "Half Loop" }));

    expect(await screen.findByRole("img", { name: "Apple TV Plus" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Apple TV Plus" })).toHaveAttribute(
      "href",
      `https://www.themoviedb.org/tv/${SHOW_ID}/watch?locale=US`,
    );
  });

  it("dates a scored episode by its first score, with nothing to change", async () => {
    const { user } = await renderSeverance();

    await user.click(screen.getByRole("button", { name: "Half Loop" }));

    expect(await screen.findByText("Reviewed Mar 4, 2026")).toBeInTheDocument();
    await user.click(screen.getByText("Reviewed Mar 4, 2026"));
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
  });

  it("deletes an episode's review from its details, keeping the show", async () => {
    const { user } = await renderSeverance();

    await user.click(screen.getByRole("button", { name: "Half Loop" }));
    await user.click(await screen.findByRole("button", { name: "Delete review" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(await screen.findByText("1/19 episodes")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Severance/, level: 2 })).toBeInTheDocument();
  });

  it("opens an episode nobody has scored onto its details", async () => {
    const { user } = await renderSeverance();

    await user.click(screen.getByRole("button", { name: "In Perpetuity" }));

    expect(
      await screen.findByRole("heading", { name: /^Severance: In Perpetuity/, level: 2 }),
    ).toBeInTheDocument();
    expect(screen.getByText(/field trip to the Perpetuity Wing/)).toBeInTheDocument();
    expect(screen.getByText(/No scores yet/)).toBeInTheDocument();
    // There is no work to delete until someone scores it.
    expect(screen.queryByRole("button", { name: "Delete review" })).not.toBeInTheDocument();
  });

  it("lists a later season's upcoming episodes without offering to score them", async () => {
    const { user } = await renderSeverance();

    await user.click(screen.getByRole("tab", { name: /^Season 2/ }));

    expect(await screen.findByRole("heading", { name: "Not Out Yet" })).toBeInTheDocument();
    expect(screen.getByText("Airs Jan 1, 2999")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Score Not Out Yet" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Score Hello, Ms. Cobel" })).toBeInTheDocument();
  });

  it("shows each member's average over their episodes for a season, with no score of its own", async () => {
    await renderSeverance();

    // Member 1 scored two episodes 6, member 2 one episode 10: the season sits
    // at 8, the mean of the two members' averages.
    const season = within(screen.getByRole("group", { name: "Season 1 scores" }));
    expect(season.getByText("6")).toBeInTheDocument();
    expect(season.getByText("10")).toBeInTheDocument();
    expect(season.getByText("8.0")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /score season/i })).not.toBeInTheDocument();
  });

  it("keeps a whole show when the search matches one of its episodes", async () => {
    const { user } = await renderSeverance();

    await user.type(screen.getByRole("textbox"), "Half Loop");

    expect(
      await screen.findByRole("button", { name: "Severance, average 8.0" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Half Loop" })).toBeInTheDocument();
  });

  it("keeps a show when a filter only its episodes carry matches", async () => {
    const { user } = await renderSeverance();

    await user.click(screen.getByRole("button", { name: "Filters" }));
    const panel = within(await screen.findByRole("dialog"));
    await fireEvent.update(panel.getByRole("slider", { name: "Maximum season" }), "1");
    await user.click(panel.getByRole("button", { name: /^Show \d/ }));

    expect(screen.getByRole("button", { name: "Filters, 1 active" })).toBeInTheDocument();

    expect(
      await screen.findByRole("button", { name: "Severance, average 8.0" }),
    ).toBeInTheDocument();
  });

  it("rates the show from its card, then shows your score there", async () => {
    const { user } = await renderSeverance();

    await user.click(screen.getByRole("button", { name: "Rate Severance" }));
    await saveScore(user, "7");

    expect(
      await screen.findByRole("button", { name: "Your score for Severance, 7. Change it" }),
    ).toBeInTheDocument();
    const season = within(screen.getByRole("group", { name: "Season 1 scores" }));
    expect(season.getByText("8.0")).toBeInTheDocument();
  });

  it("scores the show from its details, leaving its seasons as they were", async () => {
    const { user } = await renderSeverance();

    await user.click(screen.getByRole("button", { name: "Severance details" }));
    await user.click(await screen.findByRole("button", { name: "Rate this show" }));
    await saveScore(user, "7");

    expect(await screen.findByRole("button", { name: /edit score/i })).toBeInTheDocument();
    const season = within(screen.getByRole("group", { name: "Season 1 scores" }));
    expect(season.getByText("8.0")).toBeInTheDocument();
  });

  it("marks a show score averaged from a member's episodes apart from one they set", async () => {
    setViewport(true);
    await renderSeverance([
      { ...show, scores: scores({ memberId: "1", score: 9 }) },
      ...tvReviews.slice(1),
    ]);

    // Member 1 set 9 on the show itself, which wins over their episodes' 6;
    // member 2 set nothing there, so theirs is their one episode's 10. A
    // season's numbers are all averages, so only the show marks the difference.
    expect(screen.getByRole("button", { name: "Severance, average 9.5" })).toBeInTheDocument();
    expect(screen.getAllByText("Averaged")).toHaveLength(1);
  });

  it("collapses a show and opens it again", async () => {
    const { user } = await renderSeverance();

    await user.click(screen.getByRole("button", { name: /^Severance,/ }));

    expect(screen.getByRole("button", { name: /^Severance,/ })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.queryByRole("heading", { name: "In Perpetuity" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Severance,/ }));

    expect(await screen.findByRole("heading", { name: "In Perpetuity" })).toBeInTheDocument();
  });

  it("moves between seasons with the arrow keys", async () => {
    const { user } = await renderSeverance();

    await user.click(screen.getByRole("tab", { name: /^Season 1/ }));
    await user.keyboard("{ArrowRight}");

    expect(screen.getByRole("tab", { name: /^Season 2/ })).toHaveFocus();
    expect(await screen.findByRole("heading", { name: "Not Out Yet" })).toBeInTheDocument();
  });

  it("shows a show being added at the top, then opens it there once it lands", async () => {
    const { user } = await renderSeverance();
    // By name, because in January the Wrapped banner's heading comes before the shows.
    const firstShow = () =>
      screen.getAllByRole("heading", { level: 2, name: /The Bear|Severance/ })[0];
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post("/api/club/:id/list/:listId/items", async () => {
        // Returning nothing hands the request on to the club's fake, which adds it.
        await held;
      }),
    );

    await user.click(screen.getByRole("button", { name: "Add review" }));
    await user.type(await screen.findByPlaceholderText("Type to filter or search"), "Bear");
    await user.click(await screen.findByText("The Bear"));

    expect(await screen.findByText("Adding to the club…")).toBeInTheDocument();
    expect(firstShow()).toHaveTextContent("The Bear");

    release();

    // Added moments ago, it sits above Severance even though nobody has
    // scored it, and opens ready to score.
    const bear = await screen.findByRole("button", { name: "The Bear, no scores yet" });
    expect(bear).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByText("Adding to the club…")).not.toBeInTheDocument();
    expect(firstShow()).toHaveTextContent("The Bear");
  });

  it("holds a show's place while its seasons are still being fetched", async () => {
    await renderSeverance([...tvReviews, { ...theBear, externalData: undefined }]);

    expect(screen.getByRole("heading", { name: "The Bear", level: 2 })).toBeInTheDocument();
    expect(screen.getByText("Getting seasons and episodes…")).toBeInTheDocument();
  });

  it("tells a club with no shows yet what to do", async () => {
    useTvClub([]);
    render(ReviewView, { props: { clubSlug: "1" } });

    expect(await screen.findByText(/No Reviews Yet/)).toBeInTheDocument();
    expect(screen.getByText(/episode collection/)).toBeInTheDocument();
  });

  it("moves the next show into reviews and opens it ready to score", async () => {
    useTvClub();
    server.use(
      http.get("/api/club/:id/nextWork", () =>
        HttpResponse.json<NextWorkResponse>({
          workId: theBear.id,
          work: { ...theBear, sourceListId: "1", sourceListTitle: "Watch List" },
        }),
      ),
    );
    const { user, pinia } = render(ReviewView, { props: { clubSlug: CLUB_SLUG } });
    logIn(pinia);

    await user.click(await screen.findByRole("button", { name: "Review The Bear" }));

    expect(await screen.findByRole("button", { name: "Rate this show" })).toBeInTheDocument();
  });
});
