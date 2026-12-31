import { isInaccessible, screen } from "@testing-library/vue";

import { type WorkCommentDto } from "../../../../lib/types/lists";
import SharedReviewComments from "../components/SharedReviewComments.vue";
import { render } from "@/tests/utils";

const makeComment = (overrides: Partial<WorkCommentDto> = {}): WorkCommentDto => ({
  id: "c1",
  workId: "w1",
  userId: "u1",
  userName: "Ada",
  content: "Loved the cinematography.",
  createdDate: new Date().toISOString(),
  spoiler: false,
  ...overrides,
});

describe("SharedReviewComments", () => {
  it("renders each comment's author and content", () => {
    render(SharedReviewComments, {
      props: {
        comments: [
          makeComment({ id: "c1", userName: "Ada", content: "Great pacing." }),
          makeComment({ id: "c2", userName: "Linus", content: "Slow middle." }),
        ],
      },
    });

    expect(screen.getByText("Ada")).toBeInTheDocument();
    expect(screen.getByText("Great pacing.")).toBeInTheDocument();
    expect(screen.getByText("Linus")).toBeInTheDocument();
    expect(screen.getByText("Slow middle.")).toBeInTheDocument();
  });

  it("flags spoiler comments and blurs them until clicked", async () => {
    const { user } = render(SharedReviewComments, {
      props: {
        comments: [
          makeComment({
            id: "c1",
            content: "The killer was the butler.",
            spoiler: true,
          }),
        ],
      },
    });

    expect(screen.getByText(/Spoiler/)).toBeInTheDocument();
    // The blur is visual only, so aria-hidden is what actually keeps the
    // spoiler from being read out before the reader asks for it.
    const hidden = screen.getByText("The killer was the butler.");
    expect(isInaccessible(hidden)).toBe(true);

    await user.click(screen.getByRole("button", { name: "Show spoiler" }));

    expect(isInaccessible(screen.getByText("The killer was the butler."))).toBe(false);
  });

  it("does not blur non-spoiler comments", () => {
    render(SharedReviewComments, {
      props: { comments: [makeComment({ content: "No spoilers here." })] },
    });

    expect(screen.queryByText(/Spoiler/)).not.toBeInTheDocument();
    expect(isInaccessible(screen.getByText("No spoilers here."))).toBe(false);
  });

  it("renders nothing in the list when there are no comments", () => {
    render(SharedReviewComments, { props: { comments: [] } });

    // The "Reviews" heading is always present; no comment cards render.
    expect(screen.getByText("Reviews")).toBeInTheDocument();
    expect(screen.queryByText(/Spoiler/)).not.toBeInTheDocument();
  });

  it("shows a comment's GIF", () => {
    render(SharedReviewComments, {
      props: { comments: [makeComment({ content: "", gifId: "sadCat2" })] },
    });

    expect(screen.getByRole("img", { name: "GIF" })).toBeInTheDocument();
  });

  it("doesn't show a spoiler comment's GIF until it is clicked", async () => {
    const { user } = render(SharedReviewComments, {
      props: { comments: [makeComment({ content: "", gifId: "sadCat2", spoiler: true })] },
    });

    expect(screen.queryByAltText("GIF")).not.toBeInTheDocument();

    expect(screen.getByText("Hidden GIF")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show spoiler" }));

    expect(screen.getByRole("img", { name: "GIF" })).toBeInTheDocument();
  });
});
