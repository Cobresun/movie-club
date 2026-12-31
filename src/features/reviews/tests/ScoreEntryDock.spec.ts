import { screen, waitFor, within } from "@testing-library/vue";
import { http, HttpResponse } from "msw";

import { WorkType } from "../../../../lib/types/generated/db";
import { type DetailedReviewListItem } from "../../../../lib/types/lists";
import ScoreEntryDock from "../components/ScoreEntryDock.vue";
import { ScoreAssistKey } from "../scoreAssist";
import ReviewView from "../views/ReviewView.vue";
import memberData from "@/mocks/data/member.json";
import reviews from "@/mocks/data/reviews";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { scoredReviewsApi } from "@/mocks/reviews";
import { server } from "@/mocks/server";
import { logIn, render, setViewport } from "@/tests/utils";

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

/** A work the mock user has scored, for the assist candidate pool. */
function memberScore(id: string, score: number) {
  return {
    workId: id,
    clubId: "1",
    clubName: "Test club",
    clubSlug: "test-club",
    type: "movie",
    title: `Movie ${id}`,
    score,
    scoredDate: "2024-05-28T04:46:37.751Z",
  };
}

/** Provide the Score Assist eligibility gate the entry panel reads. */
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
  setViewport(true);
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

describe("ScoreEntryDock", () => {
  it("expands from the CTA, saves the score, and collapses back", async () => {
    const { user, details } = await enterScoreFor("The Empire Strikes Back");

    // Expanded in place: the CTA gave way to the panel.
    expect(details.queryByRole("button", { name: /Rate this movie/u })).not.toBeInTheDocument();

    // The dock focuses the field once its expansion finishes; typing before
    // that lands lets the delayed focus interrupt the keystrokes mid-value.
    const input = await details.findByRole("spinbutton", { name: "Score" });
    await waitFor(() => expect(input).toHaveFocus());
    await user.type(input, "8.5");
    await user.click(details.getByRole("button", { name: "Save score" }));

    // Saving collapses the panel and restores the CTA.
    await waitFor(() => {
      expect(details.queryByRole("spinbutton")).not.toBeInTheDocument();
    });
    expect(await details.findByRole("button", { name: /Edit score/u })).toBeInTheDocument();
    // The club average the server worked out from the 8 and the new 8.5.
    expect(await details.findByText("8.25")).toBeInTheDocument();
  });

  it("labels the CTA as an edit when the user already has a review", () => {
    render(ScoreEntryDock, {
      props: { target: makeTarget(), score: 7, reviewId: "review-1" },
      ...withAssist(false),
    });

    expect(screen.getByRole("button", { name: /Edit score/u })).toBeInTheDocument();
  });

  it("swaps to the assist flow in place and prefills the dial with its suggestion", async () => {
    server.use(
      http.get("/api/member/scores", () =>
        HttpResponse.json([2, 3, 4, 5, 6, 7].map((n) => memberScore(`m${n}`, n))),
      ),
    );
    const { user, details } = await enterScoreFor("The Empire Strikes Back");

    await user.click(await details.findByRole("button", { name: /Compare to decide/u }));

    // The dial gave way to the comparison flow inside the same panel.
    await expect(details.findByText("Which movie did you like more?")).resolves.toBeInTheDocument();
    expect(details.queryByRole("spinbutton")).not.toBeInTheDocument();

    // Finishing the flow swaps back to the dial pre-filled with the
    // suggestion (the first pivot's score, 5) — nothing is saved yet.
    await user.click(details.getByRole("button", { name: "Too close to call" }));
    await expect(details.findByRole("spinbutton", { name: "Score" })).resolves.toHaveValue(5);
    expect(details.queryByText("6.5")).not.toBeInTheDocument();

    // Saving is still the user's call; it persists and collapses the dock
    // back to the CTA.
    await user.click(details.getByRole("button", { name: "Save score" }));
    expect(await details.findByRole("button", { name: /Edit score/u })).toBeInTheDocument();
    // The club average the server worked out from the 8 and the new 5.
    expect(await details.findByText("6.5")).toBeInTheDocument();
  });

  it("collapses on Escape without letting the event reach the drawer", async () => {
    const drawerEscape = vi.fn<() => void>();
    window.addEventListener("keydown", drawerEscape);

    const { user } = render(ScoreEntryDock, {
      props: { target: makeTarget() },
      ...withAssist(false),
    });

    await user.click(screen.getByRole("button", { name: /Rate this movie/u }));
    await expect(screen.findByRole("spinbutton", { name: "Score" })).resolves.toBeInTheDocument();

    await user.keyboard("{Escape}");

    await waitFor(() => {
      expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /Rate this movie/u })).toBeInTheDocument();
    // The capture-phase handler stopped propagation, so a bubble-phase
    // listener (VSideDrawer's close-on-escape) never saw the key.
    expect(drawerEscape).not.toHaveBeenCalled();

    window.removeEventListener("keydown", drawerEscape);
  });
});
