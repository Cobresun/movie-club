import { screen, waitFor, within } from "@testing-library/vue";

import { AwardsStep, type ClubAwards } from "../../../../lib/types/awards";
import { type DetailedMovieData } from "../../../../lib/types/movie";
import ResultView from "../views/ResultView.vue";
import YearView from "../views/YearView.vue";
import { awardsApi } from "@/mocks/awards";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { server } from "@/mocks/server";
import { render } from "@/tests/utils";

mockIntersectionObserver();

const movieData: DetailedMovieData = {
  kind: "movie",
  actors: [],
  majorCastNames: [],
  directors: [],
  genres: [],
  production_companies: [],
  production_countries: [],
};

const clubAward: ClubAwards = {
  year: 2024,
  step: AwardsStep.Presentation,
  awards: [
    {
      title: "Best Picture",
      nominations: [
        {
          movieId: 1,
          movieTitle: "Inception",
          posterUrl: "https://test.com/i.jpg",
          nominatedBy: ["2"],
          ranking: { "2": 1, "1": 1 },
          movieData,
        },
      ],
    },
  ],
};

const props = { clubAward, clubSlug: "test-club", year: "2024" };

describe("ResultView", () => {
  it("renders each award with a Reveal button during presentation", async () => {
    render(ResultView, { props });

    expect(await screen.findByRole("heading", { name: "Ceremony" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reveal" })).toBeInTheDocument();
  });

  it("advances the step to Completed once every award is revealed", async () => {
    server.use(...awardsApi([clubAward]));

    const { user } = render(YearView, { props: { clubSlug: "test-club", year: "2024" } });

    await user.click(await screen.findByRole("button", { name: "Reveal" }));

    const progress = screen.getByRole("list", { name: "Awards progress" });
    await waitFor(() => {
      expect(within(progress).getAllByRole("listitem").at(-1)).toHaveTextContent("Ceremony (done)");
    });
  });
});
