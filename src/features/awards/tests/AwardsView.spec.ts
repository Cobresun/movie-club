import { screen, waitFor, within } from "@testing-library/vue";
import { http, HttpResponse } from "msw";
import { useRoute, useRouter } from "vue-router";

import AwardsView from "../views/AwardsView.vue";
import { awardsApi, awardsYear } from "@/mocks/awards";
import { server } from "@/mocks/server";
import { render } from "@/tests/utils";

const withYears = (...years: number[]) =>
  server.use(...awardsApi(years.map((year) => awardsYear(year))));

describe("AwardsView", () => {
  it("renders a year option for each available awards year", async () => {
    withYears(2024, 2023);
    useRoute().params.year = "2024";

    render(AwardsView);

    expect(await screen.findByRole("option", { name: "2024" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "2023" })).toBeInTheDocument();
  });

  it("lands on the most recent year rather than an empty year selector", async () => {
    withYears(2024, 2023);

    render(AwardsView);

    const router = vi.mocked(useRouter());
    await waitFor(() => {
      expect(router.replace.mock.calls).toContainEqual([
        { name: "AwardsYear", params: { clubSlug: "test-club", year: "2024" } },
      ]);
    });
  });

  it("keeps the year the route already names", async () => {
    withYears(2024, 2023);
    useRoute().params.year = "2023";

    render(AwardsView);

    expect(await screen.findByRole("combobox", { name: "Awards year" })).toHaveValue("2023");
    expect(vi.mocked(useRouter()).replace).toHaveBeenCalledTimes(0);
  });

  it("explains itself when the club has no awards years yet", async () => {
    withYears();

    render(AwardsView);

    expect(await screen.findByText("No awards yet")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "How awards work" })).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(vi.mocked(useRouter()).replace).toHaveBeenCalledTimes(0);
  });

  it("explains how awards work whenever a member asks", async () => {
    withYears(2024);
    useRoute().params.year = "2024";

    const { user } = render(AwardsView);

    await user.click(await screen.findByRole("button", { name: "How awards work" }));

    const guide = within(await screen.findByRole("dialog")).getByRole("list", {
      name: "How awards work",
    });
    expect(
      within(guide)
        .getAllByRole("listitem")
        .map((step) => step.textContent),
    ).toStrictEqual([
      expect.stringContaining("Categories"),
      expect.stringContaining("Nominations"),
      expect.stringContaining("Voting"),
      expect.stringContaining("Ceremony"),
    ]);
  });

  it("opens a year the club reviewed movies in and takes the club to it", async () => {
    server.use(...awardsApi([], [2023, 2025]));

    const { user } = render(AwardsView);

    await user.click(await screen.findByRole("button", { name: "Start your first awards" }));
    const year = await screen.findByRole("combobox", { name: "Year" });
    expect(year).toHaveValue("2025");
    expect(
      within(year)
        .getAllByRole("option")
        .map((option) => option.textContent?.trim()),
    ).toStrictEqual(["2025", "2023"]);
    expect(screen.getByRole("radio", { name: "Suggested categories" })).toBeChecked();

    await user.selectOptions(year, "2023");
    await user.click(screen.getByRole("button", { name: "Start 2023 awards" }));

    expect(await screen.findByRole("option", { name: "2023" })).toBeInTheDocument();
    expect(vi.mocked(useRouter()).push.mock.calls).toContainEqual([
      { name: "AwardsYear", params: { clubSlug: "test-club", year: "2023" } },
    ]);
  });

  it("only offers years that do not have awards yet", async () => {
    server.use(...awardsApi([awardsYear(2024)], [2024, 2023]));
    useRoute().params.year = "2024";

    const { user } = render(AwardsView);

    await user.click(await screen.findByRole("button", { name: "New awards" }));

    const year = await screen.findByRole("combobox", { name: "Year" });
    expect(
      within(year)
        .getAllByRole("option")
        .map((option) => option.textContent?.trim()),
    ).toStrictEqual(["2023"]);
  });

  it("explains that there is nothing to open before the club has reviewed a movie", async () => {
    withYears();

    const { user } = render(AwardsView);

    await user.click(await screen.findByRole("button", { name: "Start your first awards" }));

    expect(
      await screen.findByText(
        "The club hasn't reviewed any movies yet. Once it has, you can hold awards for that year.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Start \d{4} awards$/ })).not.toBeInTheDocument();
  });

  it("explains that every reviewed year already has awards", async () => {
    server.use(...awardsApi([awardsYear(2024)], [2024]));
    useRoute().params.year = "2024";

    const { user } = render(AwardsView);

    await user.click(await screen.findByRole("button", { name: "New awards" }));

    expect(
      await screen.findByText("Every year the club reviewed movies in already has awards."),
    ).toBeInTheDocument();
  });

  it("offers last year's categories when starting a new year", async () => {
    server.use(
      ...awardsApi(
        [
          awardsYear(2024, {
            awards: [
              { title: "Best Picture", nominations: [] },
              { title: "Funniest Movie", nominations: [] },
            ],
          }),
        ],
        [2024, 2025],
      ),
    );
    useRoute().params.year = "2024";

    const { user } = render(AwardsView);

    await user.click(await screen.findByRole("button", { name: "New awards" }));

    expect(
      await screen.findByRole("radio", { name: "The same categories as 2024" }),
    ).toHaveAccessibleDescription("Best Picture, Funniest Movie");
  });

  it("deletes the year on show after confirming", async () => {
    withYears(2024, 2023);
    useRoute().params.year = "2024";

    const { user } = render(AwardsView);

    await user.click(await screen.findByRole("button", { name: "More for the 2024 awards" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete 2024 awards" }));
    expect(screen.getByRole("heading", { name: "Delete 2024 awards?" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => {
      expect(vi.mocked(useRouter()).push.mock.calls).toContainEqual([{ name: "Awards" }]);
    });
    expect(screen.queryByRole("option", { name: "2024" })).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: "2023" })).toBeInTheDocument();
  });

  it("puts the club's only year back when it can't be deleted", async () => {
    withYears(2024);
    useRoute().params.year = "2024";
    const { user } = render(AwardsView);
    await user.click(await screen.findByRole("button", { name: "More for the 2024 awards" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete 2024 awards" }));
    // The refetch that follows fails too, so only the rollback can restore it.
    server.use(
      http.delete("/api/club/:id/awards/:year", () => new HttpResponse(null, { status: 500 })),
      http.get("/api/club/:id/awards/years", () => new HttpResponse(null, { status: 500 })),
    );

    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(await screen.findByRole("option", { name: "2024" })).toBeInTheDocument();
    expect(screen.queryByText("No awards yet")).not.toBeInTheDocument();
  });

  it("starts the club over when it deletes its only year", async () => {
    withYears(2024);
    useRoute().params.year = "2024";

    const { user } = render(AwardsView);

    await user.click(await screen.findByRole("button", { name: "More for the 2024 awards" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete 2024 awards" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(await screen.findByText("No awards yet")).toBeInTheDocument();
    await waitFor(() => {
      expect(vi.mocked(useRouter()).push.mock.calls).toContainEqual([{ name: "Awards" }]);
    });
  });
});
