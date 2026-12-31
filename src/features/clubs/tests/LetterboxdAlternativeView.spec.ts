import { screen, within } from "@testing-library/vue";

import LetterboxdAlternativeView from "../views/LetterboxdAlternativeView.vue";
import { render } from "@/tests/utils";

describe("LetterboxdAlternativeView", () => {
  it("compares Movie Club with Letterboxd topic by topic", () => {
    render(LetterboxdAlternativeView);

    const table = screen.getByRole("table", { name: "Movie Club vs. Letterboxd" });
    const row = within(table).getByRole("row", { name: /^What you can review/ });
    expect(
      within(row).getByRole("cell", { name: "Movies, Books, TV shows, Video games, and Albums" }),
    ).toBeVisible();
  });

  it("sends a visitor to start a club", () => {
    render(LetterboxdAlternativeView);

    expect(screen.getByRole("link", { name: "Start your club for free" })).toHaveAttribute(
      "href",
      "/newClub",
    );
  });
});
