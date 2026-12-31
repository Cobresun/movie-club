import { screen } from "@testing-library/vue";

import { ClubType, WorkType } from "../../../../lib/types/generated/db";
import { type DetailedReviewListItem } from "../../../../lib/types/lists";
import { type TvDataSummary } from "../../../../lib/types/tv";
import ScoreAssistFlow from "../components/ScoreAssistFlow.vue";
import { type ScoredCandidate } from "../composables/scoreAssistLogic";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { render } from "@/tests/utils";

mockIntersectionObserver();

function makeTarget(): DetailedReviewListItem {
  return {
    id: "target",
    type: WorkType.MOVIE,
    title: "Target Movie",
    createdDate: "2024-01-01",
    scores: {},
  };
}

// Scores 1..5: the first pivot is Movie 4 (rank-middle window 2/3/4, closest
// to the initial 0-10 midpoint), per the deterministic selection rules.
const CURRENT_CLUB_ID = "club-1";
const candidates: ScoredCandidate[] = [1, 2, 3, 4, 5].map((n) => ({
  workId: `w${n}`,
  title: `Movie ${n}`,
  score: n,
  clubId: CURRENT_CLUB_ID,
  clubName: "Movie Night",
}));

describe("ScoreAssistFlow", () => {
  it("asks the comparison question with the club-type noun", () => {
    render(ScoreAssistFlow, {
      props: { target: makeTarget(), candidates, clubType: ClubType.MOVIE },
    });
    expect(screen.getByText("Which movie did you like more?")).toBeInTheDocument();
    expect(screen.getByText("Tap the one you liked more")).toBeInTheDocument();
    expect(screen.getByText("Comparison 1 of up to 5")).toBeInTheDocument();
  });

  it("answers through the poster buttons, with no separate choice buttons", () => {
    render(ScoreAssistFlow, {
      props: { target: makeTarget(), candidates, clubType: ClubType.MOVIE },
    });
    expect(screen.getByRole("button", { name: "I liked Target Movie more" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "I liked Movie 4 more" })).toBeInTheDocument();
    expect(screen.queryByText("This one")).not.toBeInTheDocument();
  });

  it("says which club a comparison came from when it isn't this one", () => {
    const fromElsewhere = candidates.map((candidate) =>
      candidate.workId === "w4"
        ? { ...candidate, clubId: "club-2", clubName: "Sunday Cinema" }
        : candidate,
    );
    render(ScoreAssistFlow, {
      props: {
        target: makeTarget(),
        candidates: fromElsewhere,
        clubType: ClubType.MOVIE,
        currentClubId: CURRENT_CLUB_ID,
      },
    });
    expect(screen.getByText("from Sunday Cinema")).toBeInTheDocument();
  });

  it("leaves comparisons from this club unlabelled", () => {
    render(ScoreAssistFlow, {
      props: {
        target: makeTarget(),
        candidates,
        clubType: ClubType.MOVIE,
        currentClubId: CURRENT_CLUB_ID,
      },
    });
    expect(screen.queryByText(/^from /)).not.toBeInTheDocument();
  });

  // Clubs can share a name, so the label is decided by club id.
  it("labels a comparison from another club that shares this club's name", () => {
    const sameName = candidates.map((candidate) =>
      candidate.workId === "w4" ? { ...candidate, clubId: "club-2" } : candidate,
    );
    render(ScoreAssistFlow, {
      props: {
        target: makeTarget(),
        candidates: sameName,
        clubType: ClubType.MOVIE,
        currentClubId: CURRENT_CLUB_ID,
      },
    });
    expect(screen.getByText("from Movie Night")).toBeInTheDocument();
  });

  it("uses the book noun for book clubs", () => {
    render(ScoreAssistFlow, {
      props: {
        target: { ...makeTarget(), type: WorkType.BOOK, title: "Target Book" },
        candidates,
        clubType: ClubType.BOOK,
      },
    });
    expect(screen.getByText("Which book did you like more?")).toBeInTheDocument();
  });

  it("shows episodes by their own stills, since they share their show's poster", () => {
    mockIntersectionObserver({ intersecting: true });
    const episode = (episodeNumber: number, title: string): TvDataSummary => ({
      kind: "tv",
      level: "episode",
      showId: "1",
      showTitle: "Nobody Wants This",
      seasonNumber: 3,
      episodeNumber,
      title,
      posterPath: "/show-poster.jpg",
      stillPath: `/still-${episodeNumber}.jpg`,
      genres: [],
      creators: [],
      networks: [],
      castNames: [],
    });
    const target: DetailedReviewListItem = {
      id: "target",
      type: WorkType.TV,
      title: "Heatwave",
      createdDate: "2024-01-01",
      scores: {},
      externalData: episode(1, "Heatwave"),
    };
    const episodes = [2, 3, 4, 5, 6].map((n, index) => ({
      workId: `e${n}`,
      title: `Episode ${n}`,
      score: index + 1,
      clubId: CURRENT_CLUB_ID,
      clubName: "TV Night",
      externalData: episode(n, `Episode ${n}`),
    }));

    render(ScoreAssistFlow, {
      props: { target, candidates: episodes, clubType: ClubType.TV },
    });

    expect(screen.getByRole("img", { name: "Nobody Wants This: Heatwave" })).toHaveAttribute(
      "src",
      "https://image.tmdb.org/t/p/w300/still-1.jpg",
    );
    expect(screen.getByRole("img", { name: "Nobody Wants This: Episode 5" })).toHaveAttribute(
      "src",
      "https://image.tmdb.org/t/p/w300/still-5.jpg",
    );
  });

  it("suggests a score just above the top one when the work beats it", async () => {
    const rendered = render(ScoreAssistFlow, {
      props: { target: makeTarget(), candidates, clubType: ClubType.MOVIE },
    });

    // Beat Movie 4, then Movie 5 (the top): 5 + 0.5.
    await rendered.user.click(screen.getByRole("button", { name: "I liked Target Movie more" }));
    expect(screen.getByText("Comparison 2 of up to 5")).toBeInTheDocument();
    await rendered.user.click(screen.getByRole("button", { name: "I liked Target Movie more" }));

    expect(await screen.findByText("We picked 5.5/10")).toBeInTheDocument();
    expect(rendered.emitted().suggest).toStrictEqual([[5.5]]);
  });
});
