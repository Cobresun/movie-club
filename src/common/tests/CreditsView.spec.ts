import { screen, within } from "@testing-library/vue";

import CreditsView from "../views/CreditsView.vue";
import { render } from "@/tests/utils";

describe("CreditsView", () => {
  it("credits TMDB with its logo and the notice its API terms require", () => {
    render(CreditsView);

    const tmdb = screen.getByRole("region", { name: "Movie and TV data" });
    expect(within(tmdb).getByRole("img", { name: "TMDB" })).toBeInTheDocument();
    expect(
      within(tmdb).getByText(
        "This application uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.",
      ),
    ).toBeInTheDocument();
  });

  it("credits JustWatch for where to watch", () => {
    render(CreditsView);

    const watch = screen.getByRole("region", { name: "Where to watch" });
    expect(within(watch).getByRole("link", { name: "JustWatch" })).toBeInTheDocument();
  });

  it("credits Google Books for the book data", () => {
    render(CreditsView);

    const books = screen.getByRole("region", { name: "Book data" });
    expect(within(books).getByRole("link", { name: "Google Books" })).toBeInTheDocument();
  });
});
