import { screen } from "@testing-library/vue";

import { ensure } from "../../../../lib/checks/checks.js";
import { ClubType } from "../../../../lib/types/generated/db";
import { CATEGORY_SOURCES } from "../categorySources";
import CategoryWidget from "../components/CategoryWidget.vue";
import { makeBook, makeExternalBook, makeMovie } from "./fixtures";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { render } from "@/tests/utils";

mockIntersectionObserver();

const source = ensure(CATEGORY_SOURCES[ClubType.MOVIE], "movies have genres");

const workData = [
  makeMovie({ id: "1", average: 4, genres: ["Action"] }),
  makeMovie({ id: "2", average: 5, genres: ["Action"] }),
  makeMovie({ id: "3", average: 6, genres: ["Action", "Western"] }),
  makeMovie({ id: "4", average: 9, genres: ["Crime"] }),
  makeMovie({ id: "5", average: 8, genres: ["Crime"] }),
];

const props = { workData, source, clubType: ClubType.MOVIE };

const rows = () => screen.getAllByRole("listitem").map((row) => row.textContent?.trim());

describe("CategoryWidget", () => {
  it("opens on the most frequent, each with its count and average", () => {
    render(CategoryWidget, { props });

    expect(screen.getByRole("heading", { name: "Genres" })).toBeInTheDocument();
    const [first, second, third] = screen.getAllByRole("listitem");
    expect(first).toHaveTextContent(/Action\s*3 movies\s*5.0/);
    expect(second).toHaveTextContent(/Crime\s*2 movies\s*8.5/);
    expect(third).toHaveTextContent(/Western\s*1 movie\s*6.0/);
  });

  it("ranks by score, leaving out genres with a single movie", async () => {
    const { user } = render(CategoryWidget, { props });

    await user.click(screen.getByRole("tab", { name: "Best" }));
    expect(rows()).toHaveLength(2);
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("Crime");

    await user.click(screen.getByRole("tab", { name: "Worst" }));
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("Action");
  });

  it("reads subjects for a book club", () => {
    render(CategoryWidget, {
      props: {
        workData: [makeBook({ externalData: makeExternalBook({ subjects: ["Fantasy"] }) })],
        source: ensure(CATEGORY_SOURCES[ClubType.BOOK], "books have subjects"),
        clubType: ClubType.BOOK,
      },
    });

    expect(screen.getByRole("heading", { name: "Subjects" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Most read" })).toBeInTheDocument();
    expect(screen.getByRole("listitem")).toHaveTextContent(/Fantasy\s*1 book\s*7.0/);
  });

  it("renders nothing when no work carries a category", () => {
    render(CategoryWidget, { props: { ...props, workData: [makeMovie()] } });

    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });
});
