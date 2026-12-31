import { screen } from "@testing-library/vue";
import { http, HttpResponse } from "msw";
import type * as VueRouter from "vue-router";
import { type Router, useRouter } from "vue-router";

import ClubSwitcher from "../components/ClubSwitcher.vue";
import { type ClubPreview, DEFAULT_CLUB_SETTINGS } from "@/../lib/types/club";
import { ClubType } from "@/../lib/types/generated/db";
import { server } from "@/mocks/server";
import { logIn, render, setRouteMatched } from "@/tests/utils";

// useRoute is mocked (setup.ts) to report the current club as "test-club".
const makeClub = (slug: string, name: string, type = ClubType.MOVIE): ClubPreview => ({
  clubId: slug,
  clubName: name,
  slug,
  slugUpdatedAt: undefined,
  type,
  personal: false,
  settings: DEFAULT_CLUB_SETTINGS,
});

const testClub = makeClub("test-club", "Test Club");
const otherClub = makeClub("other-club", "Other Club");
const bookClub = makeClub("book-club", "Book Club", ClubType.BOOK);

const memberOf = (...clubs: ClubPreview[]) => {
  server.use(http.get("/api/member/clubs", () => HttpResponse.json(clubs)));
};

const renderSignedIn = () => {
  const rendered = render(ClubSwitcher);
  logIn(rendered.pinia);
  return rendered;
};

// A real router so navigation runs real guards (which `useBackButtonClose`
// depends on to detect that the overlay closed because of a navigation).
const makeRealRouter = async () => {
  const { createMemoryHistory, createRouter } =
    await vi.importActual<typeof VueRouter>("vue-router");
  const stub = { template: "<div />" };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", name: "Home", component: stub },
      { path: "/club/:clubSlug", name: "ClubHome", component: stub },
      { path: "/club/:clubSlug/reviews", name: "Reviews", component: stub },
      { path: "/club/:clubSlug/statistics", name: "Statistics", component: stub },
      { path: "/club/:clubSlug/awards", name: "Awards", component: stub },
      { path: "/club/:clubSlug/club", name: "Club", component: stub },
      { path: "/new", name: "NewClub", component: stub },
    ],
  });
  await router.push({ name: "Reviews", params: { clubSlug: "test-club" } });
  return router;
};

const openSheet = async (user: ReturnType<typeof render>["user"]) => {
  await user.click(await screen.findByRole("button", { name: /Club menu/ }));
};

describe("ClubSwitcher", () => {
  let back: ReturnType<typeof vi.spyOn>;
  let router: Router;

  beforeEach(async () => {
    // matchMedia is mocked to `matches: false`, so `useIsDesktop` reports mobile
    // and the bottom-sheet path renders.
    vi.spyOn(window.history, "pushState").mockImplementation(() => {});
    back = vi.spyOn(window.history, "back").mockImplementation(() => {});

    memberOf(testClub, otherClub);

    router = await makeRealRouter();
    vi.mocked(useRouter).mockReturnValue(router);
    setRouteMatched(undefined, "Reviews");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("switches to the chosen club without the navigation being undone", async () => {
    const { user } = renderSignedIn();

    await openSheet(user);
    await user.click(await screen.findByRole("button", { name: /Other Club/ }));

    // The route actually changed to the selected club...
    expect(router.currentRoute.value.params.clubSlug).toBe("other-club");
    // ...and the overlay's history cleanup did not pop the entry we just added,
    // which would cancel the switch.
    expect(back).not.toHaveBeenCalled();
  });

  it("keeps you in the section you were reading", async () => {
    await router.push({ name: "Statistics", params: { clubSlug: "test-club" } });
    setRouteMatched(undefined, "Statistics");

    const { user } = renderSignedIn();

    await openSheet(user);
    await user.click(await screen.findByRole("button", { name: /Other Club/ }));

    expect(router.currentRoute.value.name).toBe("Statistics");
    expect(router.currentRoute.value.params.clubSlug).toBe("other-club");
  });

  it("falls back to reviews when the target club has no awards", async () => {
    memberOf(testClub, bookClub);
    await router.push({ name: "Awards", params: { clubSlug: "test-club" } });
    setRouteMatched(undefined, "Awards");

    const { user } = renderSignedIn();

    await openSheet(user);
    await user.click(await screen.findByRole("button", { name: /Book Club/ }));

    expect(router.currentRoute.value.name).toBe("Reviews");
    expect(router.currentRoute.value.params.clubSlug).toBe("book-club");
  });

  describe("the club panel", () => {
    it("opens the club page from the club row", async () => {
      const { user } = renderSignedIn();

      await openSheet(user);
      await user.click(screen.getByRole("button", { name: /Members & settings/ }));

      expect(router.currentRoute.value.name).toBe("Club");
      expect(router.currentRoute.value.params.clubSlug).toBe("test-club");
      // The sheet's history cleanup must not undo the navigation it just made.
      expect(back).not.toHaveBeenCalled();
    });

    it("leaves members and inviting to the club page", async () => {
      const { user } = renderSignedIn();

      await openSheet(user);

      expect(screen.queryByRole("button", { name: /Invite people/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Club settings/ })).not.toBeInTheDocument();
    });
  });

  describe("with a single club", () => {
    beforeEach(() => {
      memberOf(testClub);
    });

    it("opens the same panel, without a list to switch between", async () => {
      const { user } = renderSignedIn();

      await openSheet(user);

      expect(screen.getByRole("button", { name: /Members & settings/ })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /New club or diary/ })).toBeInTheDocument();
      expect(screen.queryByText("Your clubs")).not.toBeInTheDocument();
    });
  });
});
