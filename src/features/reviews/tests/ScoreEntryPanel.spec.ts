import { screen, waitFor, within } from "@testing-library/vue";
import { http, HttpResponse } from "msw";

import { WorkType } from "../../../../lib/types/generated/db";
import { type MemberScoredWork } from "../../../../lib/types/lists";
import ScoreEntryPanel from "../components/ScoreEntryPanel.vue";
import { ScoreAssistKey } from "../scoreAssist";
import ReviewView from "../views/ReviewView.vue";
import memberData from "@/mocks/data/member.json";
import reviews from "@/mocks/data/reviews";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { scoredReviewsApi } from "@/mocks/reviews";
import { server } from "@/mocks/server";
import { logIn, render } from "@/tests/utils";

mockIntersectionObserver();

const TARGET = { id: "target", type: WorkType.MOVIE };

/** A score the mock user gave in some club; the test club's id is "1". */
function memberScore(overrides: Partial<MemberScoredWork>): MemberScoredWork {
  return {
    workId: "other-work",
    clubId: "2",
    clubName: "Friday Films",
    clubSlug: "friday-films",
    type: WorkType.MOVIE,
    title: "Dune",
    externalId: "438631",
    score: 7.5,
    scoredDate: "2024-05-28T04:46:37.751Z",
    ...overrides,
  };
}

function withMemberScores(scores: MemberScoredWork[]) {
  server.use(http.get("/api/member/scores", () => HttpResponse.json<MemberScoredWork[]>(scores)));
}

/** Provide a Score Assist stub so the assist button's gating can be exercised. */
function withAssist(isEligible: boolean) {
  return {
    global: {
      provide: {
        [ScoreAssistKey]: { isEligible: () => isEligible },
      },
    },
  };
}

/** The reviews page with `title`'s details open and its score being entered,
 * over a list that keeps the scores it is sent. */
async function enterScoreFor(title: string) {
  server.use(...scoredReviewsApi({ reviews, userId: memberData.id }));
  const rendered = render(ReviewView, { props: { clubSlug: "test-club" } });
  logIn(rendered.pinia);
  await rendered.user.click(await screen.findByRole("button", { name: title }));
  const details = within(await screen.findByRole("dialog", { name: title }));
  await rendered.user.click(
    await details.findByRole("button", { name: /^(Rate this movie|Edit score)$/u }),
  );
  return { ...rendered, details };
}

describe("ScoreEntryPanel", () => {
  it("renders the score field and disables Save until a value is entered", async () => {
    const { user } = render(ScoreEntryPanel, { props: { work: TARGET } });

    expect(screen.getByRole("spinbutton", { name: "Score" })).toBeInTheDocument();

    const save = screen.getByRole("button", { name: "Save score" });
    expect(save).toBeDisabled();

    await user.type(screen.getByRole("spinbutton", { name: "Score" }), "8.5");
    expect(save).toBeEnabled();
    expect(screen.getByText("Great")).toBeInTheDocument();
  });

  it("keeps a half-typed score as typed, so the next digit lands after the point", async () => {
    // The number input must hand the dial its text, not a cast number: a cast
    // trips the dial's string prop type, and would collapse "8." to 8.
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { user } = render(ScoreEntryPanel, { props: { work: TARGET } });

    const input = screen.getByRole("spinbutton", { name: "Score" });
    await user.type(input, "8.");
    await user.type(input, "5");

    expect(input).toHaveValue(8.5);
    expect(screen.getByText("Great")).toBeInTheDocument();
    expect(warn).not.toHaveBeenCalled();
  });

  it("shows the verdict band for a prefilled score", () => {
    render(ScoreEntryPanel, {
      props: { work: TARGET, reviewId: "rev1", score: 4.4 },
    });

    expect(screen.getByRole("spinbutton", { name: "Score" })).toHaveValue(4.4);
    expect(screen.getByText("Meh")).toBeInTheDocument();
  });

  it("clamps typed scores above the max, and explains it", async () => {
    const { user } = render(ScoreEntryPanel, { props: { work: TARGET } });

    const input = screen.getByRole("spinbutton", { name: "Score" });
    await user.type(input, "12");

    expect(input).toHaveValue(10);
    expect(screen.getByRole("alert")).toHaveTextContent("Max is 10 — set to 10.0");
  });

  it("truncates typing beyond two decimals and says so", async () => {
    const { user } = render(ScoreEntryPanel, { props: { work: TARGET } });

    const input = screen.getByRole("spinbutton", { name: "Score" });
    await user.type(input, "8.555");

    expect(input).toHaveValue(8.55);
    expect(screen.getByRole("alert")).toHaveTextContent("Set to 8.55");
  });

  it("saves a new score", async () => {
    const { user, details } = await enterScoreFor("The Empire Strikes Back");

    await user.type(screen.getByRole("spinbutton", { name: "Score" }), "8.5");
    await user.click(screen.getByRole("button", { name: "Save score" }));

    expect(screen.queryByRole("spinbutton", { name: "Score" })).not.toBeInTheDocument();
    expect(await details.findByText("8.5")).toBeInTheDocument();
    // The club average the server worked out from the 8 and the new 8.5.
    expect(await details.findByText("8.25")).toBeInTheDocument();
  });

  it("changes an existing score, prefilled with the current one", async () => {
    const { user, details } = await enterScoreFor("12 Angry Men");

    const input = screen.getByRole("spinbutton", { name: "Score" });
    expect(input).toHaveValue(10);
    await user.clear(input);
    await user.type(input, "7");
    await user.click(screen.getByRole("button", { name: "Save score" }));

    // The member's score and, once the server has it, the club average.
    await waitFor(() => {
      expect(details.getAllByText("7")).toHaveLength(2);
    });
  });

  it("autofocuses a prefilled field without selecting it, so typing keeps the score", async () => {
    const { user } = render(ScoreEntryPanel, {
      props: { work: TARGET, reviewId: "rev1", score: 8.5, autofocus: true },
    });

    const input = screen.getByRole("spinbutton", { name: "Score" });
    await waitFor(() => {
      expect(input).toHaveFocus();
    });
    await user.keyboard("5");

    // Only the kept digits are checked: jsdom loses the caret when the field
    // flips back to a number, so where the new one lands differs from a browser.
    expect(input).not.toHaveValue(5);
  });

  it("follows a score saved from elsewhere", async () => {
    const rendered = render(ScoreEntryPanel, {
      props: { work: TARGET, reviewId: "rev1", score: 6 },
    });

    const input = screen.getByRole("spinbutton", { name: "Score" });
    expect(input).toHaveValue(6);

    await rendered.rerender({ work: TARGET, reviewId: "rev1", score: 8 });
    expect(input).toHaveValue(8);
  });

  it("offers no removal until a score has actually been saved", () => {
    render(ScoreEntryPanel, { props: { work: TARGET } });

    expect(screen.queryByRole("button", { name: "Remove my score" })).not.toBeInTheDocument();
  });

  it("removes a score once the inline confirm is accepted", async () => {
    const { user, details } = await enterScoreFor("12 Angry Men");

    await user.click(screen.getByRole("button", { name: "Remove my score" }));
    expect(screen.getByText(/Remove your score\?/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove" }));

    expect(screen.queryByRole("spinbutton", { name: "Score" })).not.toBeInTheDocument();
    expect(await details.findByRole("button", { name: "Rate this movie" })).toBeInTheDocument();
    expect(details.getByText(/No scores yet/)).toBeInTheDocument();
  });

  it("keeps the score when the removal confirm is dismissed", async () => {
    const { user, details } = await enterScoreFor("12 Angry Men");

    await user.click(screen.getByRole("button", { name: "Remove my score" }));
    await user.click(screen.getByRole("button", { name: "Keep it" }));

    expect(screen.getByRole("button", { name: "Remove my score" })).toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: "Score" })).toHaveValue(10);
    expect(details.getByRole("button", { name: "Edit score" })).toBeInTheDocument();
  });

  it("emits assist from the labeled button when eligible", async () => {
    // The panel doesn't open the flow itself: its host swaps it in.
    const rendered = render(ScoreEntryPanel, {
      props: { work: TARGET },
      ...withAssist(true),
    });
    const { user } = rendered;

    const assist = await screen.findByRole("button", {
      name: /Compare to decide/u,
    });
    await user.click(assist);
    expect(rendered.emitted().assist).toHaveLength(1);
  });

  describe("copying a score from another club", () => {
    const DUNE = { id: "target", type: WorkType.MOVIE, externalId: "438631" };

    it("fills the dial with the score the user gave the same work in another club", async () => {
      withMemberScores([memberScore({})]);
      const { user, pinia } = render(ScoreEntryPanel, { props: { work: DUNE } });
      logIn(pinia);

      await user.click(
        await screen.findByRole("button", { name: "Use your 7.5 from Friday Films" }),
      );

      expect(screen.getByRole("spinbutton", { name: "Score" })).toHaveValue(7.5);
      expect(screen.getByRole("button", { name: "Save score" })).toBeEnabled();
    });

    it("offers each other club's score, most recent first", async () => {
      withMemberScores([
        memberScore({ clubId: "2", clubName: "Friday Films", score: 7.5 }),
        memberScore({
          clubId: "3",
          clubName: "Work Club",
          score: 9,
          scoredDate: "2025-01-01T00:00:00.000Z",
        }),
      ]);
      const { pinia } = render(ScoreEntryPanel, { props: { work: DUNE } });
      logIn(pinia);

      const offers = await screen.findAllByRole("button", { name: /^Use your/u });
      expect(offers.map((offer) => offer.textContent?.trim())).toStrictEqual([
        "Use your 9 from Work Club",
        "Use your 7.5 from Friday Films",
      ]);
    });

    it("ignores this club's own score, other works, and other media", async () => {
      withMemberScores([
        memberScore({ clubId: "1", clubName: "Test club", workId: "target" }),
        memberScore({ externalId: "999" }),
        memberScore({ type: WorkType.TV }),
        memberScore({ clubId: "3", clubName: "Work Club", score: 6 }),
      ]);
      const { pinia } = render(ScoreEntryPanel, { props: { work: DUNE } });
      logIn(pinia);

      expect(
        await screen.findByRole("button", { name: "Use your 6 from Work Club" }),
      ).toBeInTheDocument();
      expect(screen.getAllByRole("button", { name: /^Use your/u })).toHaveLength(1);
    });

    it("leaves out a score that already matches the one saved here", async () => {
      withMemberScores([
        memberScore({ score: 7.5 }),
        memberScore({ clubId: "3", clubName: "Work Club", score: 6 }),
      ]);
      const { pinia } = render(ScoreEntryPanel, {
        props: { work: DUNE, reviewId: "rev1", score: 7.5 },
      });
      logIn(pinia);

      await screen.findByRole("button", { name: "Use your 6 from Work Club" });
      expect(
        screen.queryByRole("button", { name: "Use your 7.5 from Friday Films" }),
      ).not.toBeInTheDocument();
    });

    it("offers nothing for a work with no external id to match on", async () => {
      withMemberScores([memberScore({ externalId: undefined })]);
      const { pinia } = render(ScoreEntryPanel, {
        props: { work: { id: "target", type: WorkType.MOVIE } },
      });
      logIn(pinia);

      await waitFor(() => {
        expect(screen.getByRole("spinbutton", { name: "Score" })).toBeInTheDocument();
      });
      expect(screen.queryByRole("button", { name: /^Use your/u })).not.toBeInTheDocument();
    });
  });

  it("hides the assist button when the user is not eligible", () => {
    render(ScoreEntryPanel, {
      props: { work: TARGET },
      ...withAssist(false),
    });

    expect(screen.queryByRole("button", { name: /Compare to decide/u })).not.toBeInTheDocument();
  });
});
