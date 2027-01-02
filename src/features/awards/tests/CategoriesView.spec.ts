import { screen, within } from "@testing-library/vue";

import { AwardNomineeType, AwardsStep, type ClubAwards } from "../../../../lib/types/awards";
import CategoriesView from "../views/CategoriesView.vue";
import YearView from "../views/YearView.vue";
import { awardCategory, awardNominee, awardsApi, awardsYear } from "@/mocks/awards";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { server } from "@/mocks/server";
import { render } from "@/tests/utils";

mockIntersectionObserver();

const clubAward: ClubAwards = {
  year: 2024,
  step: AwardsStep.CategorySelect,
  awards: [
    awardCategory("Best Picture"),
    awardCategory("Best Director", { nomineeType: AwardNomineeType.Director }),
  ],
  revealed: [],
};

const props = { clubAward, clubSlug: "test-club", year: "2024" };

describe("CategoriesView", () => {
  it("lists the existing categories with controls to reorder and remove them", async () => {
    render(CategoriesView, { props });

    const list = await screen.findByRole("list", { name: "Categories" });
    const [first, second] = within(list).getAllByRole("listitem");
    expect(first).toHaveTextContent("Best Picture");
    expect(second).toHaveTextContent("Best Director");
    expect(second).toHaveTextContent("Director");
    expect(
      within(first).getByRole("button", { name: "Move Best Picture down" }),
    ).toBeInTheDocument();
    expect(within(first).queryByRole("button", { name: /up$/ })).not.toBeInTheDocument();
    expect(
      within(second).getByRole("button", { name: "Remove Best Director" }),
    ).toBeInTheDocument();
  });

  it("suggests only categories the year does not have yet, including Actor", () => {
    render(CategoriesView, { props });

    expect(screen.getByRole("button", { name: "Add Worst Picture" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add Best Actor" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add Best Picture" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add Best Director" })).not.toBeInTheDocument();
  });

  it("clears the field and resets the type once a new category is added", async () => {
    server.use(...awardsApi([clubAward]));

    const { user } = render(CategoriesView, { props });

    const typeGroup = screen.getByRole("group", { name: "Nominee type" });
    await user.click(within(typeGroup).getByRole("radio", { name: "Actor" }));
    const field = screen.getByRole("textbox", { name: "New category" });
    await user.type(field, "Best Supporting Actor{Enter}");

    expect(field).toHaveValue("");
    expect(within(typeGroup).getByRole("radio", { name: "Movie" })).toBeChecked();
    expect(screen.queryByText(/already a category/)).not.toBeInTheDocument();
  });

  it("adds an Actor category via the form and displays its badge", async () => {
    server.use(...awardsApi([awardsYear(2024, { awards: [awardCategory("Best Picture")] })]));

    const { user } = render(YearView, { props: { clubSlug: "test-club", year: "2024" } });

    const typeGroup = await screen.findByRole("group", { name: "Nominee type" });
    await user.click(within(typeGroup).getByRole("radio", { name: "Actor" }));
    await user.type(screen.getByRole("textbox", { name: "New category" }), "Best Lead{Enter}");

    const list = await screen.findByRole("list", { name: "Categories" });
    const items = within(list).getAllByRole("listitem");
    expect(items[1]).toHaveTextContent("Best Lead");
    expect(items[1]).toHaveTextContent("Actor");
  });

  it("lets an empty category change type when editing, and locks type once nominations exist", async () => {
    server.use(
      ...awardsApi([
        awardsYear(2024, {
          awards: [
            awardCategory("Best Lead"),
            awardCategory("Best Actor", {
              nomineeType: AwardNomineeType.Actor,
              nominations: [awardNominee(10, { title: "Brad Pitt", nominatedBy: ["1"] })],
            }),
          ],
        }),
      ]),
    );

    const { user } = render(YearView, { props: { clubSlug: "test-club", year: "2024" } });

    await user.click(await screen.findByRole("button", { name: "Rename Best Lead" }));
    const editableTypes = screen.getByRole("group", { name: "Nominee type for Best Lead" });
    await user.click(within(editableTypes).getByRole("radio", { name: "Director" }));
    await user.click(screen.getByRole("button", { name: "Save name" }));

    const list = await screen.findByRole("list", { name: "Categories" });
    const [first] = within(list).getAllByRole("listitem");
    expect(first).toHaveTextContent("Best Lead");
    expect(first).toHaveTextContent("Director");

    await user.click(screen.getByRole("button", { name: "Rename Best Actor" }));
    const lockedTypes = screen.getByRole("group", { name: "Nominee type for Best Actor" });
    expect(within(lockedTypes).getByRole("radio", { name: "Director" })).toBeDisabled();
    expect(screen.getByText("Type can't change once nominations exist")).toBeInTheDocument();
  });

  it.each([
    ["a duplicate, whatever its case", "best picture", '"best picture" is already a category'],
    ["a blank name", "   ", "Give the category a name"],
  ])("explains why it refuses %s", async (_label, typed, message) => {
    const { user } = render(CategoriesView, { props });

    const field = screen.getByRole("textbox", { name: "New category" });
    await user.type(field, typed);
    await user.click(screen.getByRole("button", { name: "Add" }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(field).toHaveValue(typed);
  });

  it("keeps the rename open and explains why it refuses another category's name", async () => {
    const { user } = render(CategoriesView, { props });

    await user.click(screen.getByRole("button", { name: "Rename Best Director" }));
    const field = screen.getByRole("textbox", { name: "New name for Best Director" });
    await user.clear(field);
    await user.type(field, "best picture{Enter}");

    expect(await screen.findByText('"best picture" is already a category')).toBeInTheDocument();
    expect(field).toHaveValue("best picture");
  });

  it("leaves the name alone when a rename is cancelled", async () => {
    const { user } = render(CategoriesView, { props });

    await user.click(screen.getByRole("button", { name: "Rename Best Picture" }));
    await user.keyboard(" of the Year{Escape}");

    expect(screen.getByText("Best Picture")).toBeInTheDocument();
    expect(
      screen.queryByRole("textbox", { name: "New name for Best Picture" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rename Best Picture" })).toHaveFocus();
  });
});
