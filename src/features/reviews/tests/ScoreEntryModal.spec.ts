import { screen, waitFor, within } from "@testing-library/vue";
import { http, HttpResponse } from "msw";

import ReviewView from "../views/ReviewView.vue";
import memberData from "@/mocks/data/member.json";
import reviews from "@/mocks/data/reviews";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { scoredReviewsApi } from "@/mocks/reviews";
import { server } from "@/mocks/server";
import { logIn, render } from "@/tests/utils";

mockIntersectionObserver();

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

/** Enough works scored elsewhere for the assist to compare against. */
function withMemberScores() {
  server.use(
    http.get("/api/member/scores", () =>
      HttpResponse.json([2, 3, 4, 5, 6, 7].map((n) => memberScore(`m${n}`, n))),
    ),
  );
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

describe("ScoreEntryModal", () => {
  it("shows the dial for the target work and closes after saving", async () => {
    const { user, details } = await enterScoreFor("The Empire Strikes Back");

    const modal = within(screen.getByRole("dialog", { name: "Score The Empire Strikes Back" }));
    expect(modal.getByRole("heading", { name: "The Empire Strikes Back" })).toBeInTheDocument();
    await user.type(modal.getByRole("spinbutton", { name: "Score" }), "8.5");
    await user.click(modal.getByRole("button", { name: "Save score" }));

    expect(
      screen.queryByRole("dialog", { name: "Score The Empire Strikes Back" }),
    ).not.toBeInTheDocument();
    // The club average the server worked out from the 8 and the new 8.5.
    expect(await details.findByText("8.25")).toBeInTheDocument();
  });

  it("swaps to the assist flow in place instead of stacking a second overlay", async () => {
    withMemberScores();
    const { user, details } = await enterScoreFor("The Empire Strikes Back");

    await user.click(await screen.findByRole("button", { name: /Compare to decide/u }));

    // The dial gave way to the comparison flow inside the same overlay.
    await expect(screen.findByText("Which movie did you like more?")).resolves.toBeInTheDocument();
    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save score" })).not.toBeInTheDocument();

    // Finishing the flow swaps back to the dial pre-filled with the
    // suggestion (the first pivot's score, 5); the modal stays open and
    // nothing is saved until the user says so.
    await user.click(screen.getByRole("button", { name: "Too close to call" }));
    await expect(screen.findByRole("spinbutton", { name: "Score" })).resolves.toHaveValue(5);
    expect(details.getByRole("button", { name: "Rate this movie" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Save score" }));

    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
    // The club average the server worked out from the 8 and the new 5.
    expect(await details.findByText("6.5")).toBeInTheDocument();
  });

  it("names the score the comparisons settled on", async () => {
    withMemberScores();
    const { user } = await enterScoreFor("The Empire Strikes Back");
    await user.click(await screen.findByRole("button", { name: /Compare to decide/u }));

    // Preferred to everything it is put against, it lands just above the
    // member's top score of 7.
    await user.click(
      await screen.findByRole("button", { name: "I liked The Empire Strikes Back more" }),
    );
    await user.click(screen.getByRole("button", { name: "I liked The Empire Strikes Back more" }));

    expect(await screen.findByText("We picked 7.5/10")).toBeInTheDocument();
    await expect(screen.findByRole("spinbutton", { name: "Score" })).resolves.toHaveValue(7.5);
  });

  it("changes a score the member already has to the suggestion", async () => {
    withMemberScores();
    const { user, details } = await enterScoreFor("12 Angry Men");
    await user.click(await screen.findByRole("button", { name: /Compare to decide/u }));

    await user.click(await screen.findByRole("button", { name: "Too close to call" }));
    await user.click(await screen.findByRole("button", { name: "Save score" }));

    // The member's score and, once the server has it, the club average.
    await waitFor(() => {
      expect(details.getAllByText("5")).toHaveLength(2);
    });
  });
});
