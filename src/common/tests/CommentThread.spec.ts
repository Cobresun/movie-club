import { isInaccessible, screen, waitFor } from "@testing-library/vue";

import CommentThread from "../components/CommentThread.vue";
import { comment, commentsApi } from "@/mocks/comments";
import memberData from "@/mocks/data/member.json";
import { giphyApi } from "@/mocks/giphy";
import { server } from "@/mocks/server";
import { logIn, render } from "@/tests/utils";

const CLUB_SLUG = "test-club";
const WORK_ID = "movie-123";

/** A comment by somebody other than the signed-in member. */
const theirComment = (content: string, spoiler = false, gifId?: string) =>
  comment({ id: `their-${content}`, workId: WORK_ID, userName: "Alice", content, spoiler, gifId });

/** A comment the signed-in member wrote, so the owner controls show up. */
const myComment = (content: string, spoiler = false, gifId?: string) =>
  comment({
    id: `mine-${content}`,
    workId: WORK_ID,
    userId: memberData.id,
    userName: memberData.name,
    content,
    spoiler,
    gifId,
  });

const GIFS = [
  { id: "partyParrot1", title: "Party Parrot", width: 200, height: 150 },
  { id: "sadCat2", title: "Sad Cat", width: 200, height: 280 },
];

const renderThread = () =>
  render(CommentThread, { props: { workId: WORK_ID, clubSlug: CLUB_SLUG } });

describe("CommentThread", () => {
  it("renders the Comments heading", () => {
    renderThread();

    expect(screen.getByText("Comments")).toBeInTheDocument();
  });

  it("shows empty state message when there are no comments", async () => {
    renderThread();

    await expect(screen.findByText(/No comments yet/i)).resolves.toBeInTheDocument();
  });

  it("renders existing comments", async () => {
    server.use(...commentsApi([theirComment("Great movie!")]));

    renderThread();

    await expect(screen.findByText("Great movie!")).resolves.toBeInTheDocument();
    expect(screen.getByText("Alice")).toBeInTheDocument();
  });

  it("send button is disabled until a comment is typed", async () => {
    const rendered = renderThread();

    expect(screen.getByRole("button", { name: /send/i })).toBeDisabled();

    await rendered.user.type(screen.getByPlaceholderText("Write a comment…"), "Hello world");

    expect(screen.getByRole("button", { name: /send/i })).not.toBeDisabled();
  });

  it("adds a typed comment to the thread and clears the box", async () => {
    server.use(...commentsApi());

    const rendered = renderThread();

    const textarea = await screen.findByPlaceholderText("Write a comment…");
    await rendered.user.type(textarea, "Hello world");
    await rendered.user.click(screen.getByRole("button", { name: /send/i }));

    await expect(screen.findByText("Hello world")).resolves.toBeInTheDocument();
    expect(textarea).toHaveValue("");
  });

  it("shows spoiler label for comments marked as spoiler", async () => {
    server.use(...commentsApi([theirComment("The ending is wild!", true)]));

    renderThread();

    await expect(screen.findByText("Spoiler")).resolves.toBeInTheDocument();
  });

  it("hides spoiler content from assistive tech until it is revealed", async () => {
    server.use(...commentsApi([theirComment("Secret ending revealed", true)]));

    const rendered = renderThread();

    // The blur is visual only, so aria-hidden is what actually keeps the
    // spoiler from being read out before the member asks for it.
    const spoiler = await screen.findByText("Secret ending revealed");
    expect(isInaccessible(spoiler)).toBe(true);

    await rendered.user.click(screen.getByRole("button", { name: "Show spoiler" }));

    expect(isInaccessible(screen.getByText("Secret ending revealed"))).toBe(false);
    expect(screen.queryByRole("button", { name: "Show spoiler" })).not.toBeInTheDocument();
  });

  it("shows the author their own spoiler comment unmasked", async () => {
    server.use(...commentsApi([myComment("My own spoiler", true)]));

    const rendered = renderThread();
    logIn(rendered.pinia);

    await expect(screen.findByText("My own spoiler")).resolves.toBeInTheDocument();
  });

  it("shows edit and delete buttons only for the current user's comments", async () => {
    server.use(...commentsApi([myComment("My comment"), theirComment("Other comment")]));

    const rendered = renderThread();
    logIn(rendered.pinia);

    // Only the owned comment gets an edit/delete pair.
    await expect(screen.findAllByRole("button", { name: "Edit comment" })).resolves.toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Delete comment" })).toHaveLength(1);
  });

  it("saves an edit back to the thread", async () => {
    server.use(...commentsApi([myComment("Edit me")]));

    const rendered = renderThread();
    logIn(rendered.pinia);

    await rendered.user.click(await screen.findByRole("button", { name: "Edit comment" }));

    const editBox = screen.getByDisplayValue("Edit me");
    await rendered.user.clear(editBox);
    await rendered.user.type(editBox, "Edited after all");
    await rendered.user.click(screen.getByRole("button", { name: /save/i }));

    await expect(screen.findByText("Edited after all")).resolves.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /save/i })).not.toBeInTheDocument();
  });

  it("leaves the comment alone when an edit is cancelled", async () => {
    server.use(...commentsApi([myComment("Cancel this")]));

    const rendered = renderThread();
    logIn(rendered.pinia);

    await rendered.user.click(await screen.findByRole("button", { name: "Edit comment" }));

    const editBox = screen.getByDisplayValue("Cancel this");
    await rendered.user.clear(editBox);
    await rendered.user.type(editBox, "Never mind");
    await rendered.user.click(screen.getByRole("button", { name: /cancel/i }));

    expect(screen.queryByRole("button", { name: /save/i })).not.toBeInTheDocument();
    expect(screen.getByText("Cancel this")).toBeInTheDocument();
  });

  it("takes a comment off the thread once the delete is confirmed", async () => {
    server.use(...commentsApi([myComment("Delete me"), theirComment("Keep me")]));

    const rendered = renderThread();
    logIn(rendered.pinia);

    await rendered.user.click(await screen.findByRole("button", { name: "Delete comment" }));
    await rendered.user.click(await screen.findByRole("button", { name: /^delete$/i }));

    await screen.findByText("Keep me");
    expect(screen.queryByText("Delete me")).not.toBeInTheDocument();
  });

  it("keeps the comment when the delete is called off", async () => {
    server.use(...commentsApi([myComment("Delete me")]));

    const rendered = renderThread();
    logIn(rendered.pinia);

    await rendered.user.click(await screen.findByRole("button", { name: "Delete comment" }));
    await expect(screen.findByText("Delete Comment")).resolves.toBeInTheDocument();

    await rendered.user.click(screen.getByRole("button", { name: /cancel/i }));

    expect(screen.getByText("Delete me")).toBeInTheDocument();
  });

  describe("GIFs", () => {
    it("posts a GIF picked from GIPHY's trending GIFs, with no text", async () => {
      server.use(...commentsApi(), ...giphyApi(GIFS));

      const rendered = renderThread();

      await rendered.user.click(screen.getByRole("button", { name: "Add a GIF" }));
      await rendered.user.click(await screen.findByRole("button", { name: "Party Parrot" }));

      expect(screen.queryByRole("group", { name: "Choose a GIF" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Remove GIF" })).toBeInTheDocument();

      await rendered.user.click(screen.getByRole("button", { name: /send/i }));

      await expect(screen.findByRole("img", { name: "GIF" })).resolves.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Remove GIF" })).not.toBeInTheDocument();
    });

    it("searches GIPHY for what the member types", async () => {
      server.use(...commentsApi(), ...giphyApi(GIFS));

      const rendered = renderThread();

      await rendered.user.click(screen.getByRole("button", { name: "Add a GIF" }));
      await screen.findByRole("button", { name: "Party Parrot" });
      await rendered.user.type(screen.getByRole("searchbox", { name: "Search GIFs" }), "cat");

      await waitFor(() => {
        expect(screen.getByRole("button", { name: "Sad Cat" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Party Parrot" })).not.toBeInTheDocument();
      });
    });

    it("says so when GIPHY has nothing for the search", async () => {
      server.use(...commentsApi(), ...giphyApi(GIFS));

      const rendered = renderThread();

      await rendered.user.click(screen.getByRole("button", { name: "Add a GIF" }));
      await rendered.user.type(
        await screen.findByRole("searchbox", { name: "Search GIFs" }),
        "zebra",
      );

      await expect(screen.findByText("No GIFs found.")).resolves.toBeInTheDocument();
    });

    it("closes the picker on Escape and returns focus to the GIF button", async () => {
      server.use(...commentsApi(), ...giphyApi(GIFS));

      const rendered = renderThread();

      await rendered.user.click(screen.getByRole("button", { name: "Add a GIF" }));
      await rendered.user.type(await screen.findByRole("searchbox", { name: "Search GIFs" }), "c");
      await rendered.user.keyboard("{Escape}");

      expect(screen.queryByRole("group", { name: "Choose a GIF" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Add a GIF" })).toHaveFocus();
    });

    it("can't send once the attached GIF is removed and there is no text", async () => {
      server.use(...commentsApi(), ...giphyApi(GIFS));

      const rendered = renderThread();

      await rendered.user.click(screen.getByRole("button", { name: "Add a GIF" }));
      await rendered.user.click(await screen.findByRole("button", { name: "Party Parrot" }));
      expect(screen.getByRole("button", { name: /send/i })).not.toBeDisabled();

      await rendered.user.click(screen.getByRole("button", { name: "Remove GIF" }));

      expect(screen.getByRole("button", { name: /send/i })).toBeDisabled();
    });

    it("doesn't show a spoiler GIF, even to assistive tech, until it is revealed", async () => {
      server.use(...commentsApi([theirComment("", true, "sadCat2")]));

      const rendered = renderThread();

      const placeholder = await screen.findByText("Hidden GIF");
      expect(isInaccessible(placeholder)).toBe(true);
      expect(screen.queryByAltText("GIF")).not.toBeInTheDocument();

      await rendered.user.click(screen.getByRole("button", { name: "Show spoiler" }));

      expect(screen.getByRole("img", { name: "GIF" })).toBeInTheDocument();
    });

    it("takes the GIF off a comment when the edit removes it", async () => {
      server.use(...commentsApi([myComment("With a GIF", false, "sadCat2")]));

      const rendered = renderThread();
      logIn(rendered.pinia);

      await expect(screen.findByRole("img", { name: "GIF" })).resolves.toBeInTheDocument();
      await rendered.user.click(screen.getByRole("button", { name: "Edit comment" }));
      await rendered.user.click(screen.getByRole("button", { name: "Remove GIF" }));
      await rendered.user.click(screen.getByRole("button", { name: /save/i }));

      await expect(screen.findByText("With a GIF")).resolves.toBeInTheDocument();
      expect(screen.queryByRole("img", { name: "GIF" })).not.toBeInTheDocument();
    });
  });
});
