import { screen } from "@testing-library/vue";
import { http, HttpResponse } from "msw";

import { type FunFact, type FunFactsResponse } from "../../../../lib/types/lists";
import FunFacts from "../components/FunFacts.vue";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { server } from "@/mocks/server";
import { render } from "@/tests/utils";

mockIntersectionObserver();

const props = { clubSlug: "test-club", workId: "work-1", mediaNoun: "movie" };

const factsHandler = (facts: FunFact[]) =>
  http.post("/api/club/:id/reviews/:workId/fun-facts", () =>
    HttpResponse.json<FunFactsResponse>({ facts }),
  );

describe("FunFacts", () => {
  it("lists each generated fact under its kind", async () => {
    server.use(
      factsHandler([
        { kind: "trivia", text: "The spinning hallway was a rotating set." },
        { kind: "revealed", text: "The director said the ending is deliberately ambiguous." },
      ]),
    );
    const { user } = render(FunFacts, { props });

    await user.click(screen.getByRole("button", { name: /Generate fun facts/ }));

    await expect(screen.findByText("Fun facts & trivia")).resolves.toBeInTheDocument();
    const facts = screen.getAllByRole("listitem").map((item) => item.textContent?.trim());
    expect(facts).toStrictEqual([
      "TriviaThe spinning hallway was a rotating set.",
      "RevealedThe director said the ending is deliberately ambiguous.",
    ]);
  });

  it("replaces the facts when regenerated", async () => {
    server.use(factsHandler([{ kind: "trivia", text: "First pass" }]));
    const { user } = render(FunFacts, { props });

    await user.click(screen.getByRole("button", { name: /Generate fun facts/ }));
    await screen.findByText("First pass");

    server.use(factsHandler([{ kind: "revealed", text: "Second pass" }]));
    await user.click(screen.getByRole("button", { name: "Regenerate" }));

    await expect(screen.findByText("Second pass")).resolves.toBeInTheDocument();
    expect(screen.queryByText("First pass")).not.toBeInTheDocument();
  });

  it("explains that the work could not be recognized when the model returns nothing", async () => {
    server.use(factsHandler([]));
    const { user } = render(FunFacts, { props: { ...props, mediaNoun: "book" } });

    await user.click(screen.getByRole("button", { name: /Generate fun facts/ }));

    await expect(
      screen.findByText(/We couldn't recognize this book, so we couldn't generate fun facts/),
    ).resolves.toBeInTheDocument();
  });

  it("offers a retry when the request fails", async () => {
    server.use(
      http.post(
        "/api/club/:id/reviews/:workId/fun-facts",
        () => new HttpResponse(null, { status: 500 }),
      ),
    );
    const { user } = render(FunFacts, { props });

    await user.click(screen.getByRole("button", { name: /Generate fun facts/ }));

    await expect(
      screen.findByText("Couldn't generate facts. Please try again."),
    ).resolves.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Try again/ })).toBeInTheDocument();
  });
});
