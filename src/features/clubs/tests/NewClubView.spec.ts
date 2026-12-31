import { screen } from "@testing-library/vue";
import { http, HttpResponse } from "msw";
import { useRouter } from "vue-router";
import { z } from "zod";

import NewClubView from "../views/NewClubView.vue";
import { DEFAULT_CLUB_SETTINGS } from "@/../lib/types/club";
import { ClubType } from "@/../lib/types/generated/db";
import { server } from "@/mocks/server";
import { useAuthStore } from "@/stores/auth";
import { render, logIn } from "@/tests/utils";

describe("NewClubView", () => {
  it("asks a logged-out visitor to sign up to start a club", async () => {
    const { pinia, user } = render(NewClubView);

    expect(screen.getByRole("heading", { name: "Start your own club" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Sign up to start a club" }));

    expect(vi.mocked(useAuthStore(pinia).signUp)).toHaveBeenCalledWith();
  });

  it("explains what a club is and names both ways in", async () => {
    const { pinia } = render(NewClubView);
    logIn(pinia);

    expect(await screen.findByText("You're not in a club yet")).toBeInTheDocument();
    expect(screen.getByText("Start a club")).toBeInTheDocument();
    expect(screen.getByText("Join one you were invited to")).toBeInTheDocument();
  });

  it("drops the onboarding framing when the user is already in a club", async () => {
    const { pinia } = render(NewClubView);
    logIn(pinia);
    const authStore = useAuthStore(pinia);
    authStore.userClubs = [
      {
        clubId: "1",
        clubName: "Test Club",
        slug: "test-club",
        slugUpdatedAt: undefined,
        type: ClubType.MOVIE,
        personal: false,
        settings: DEFAULT_CLUB_SETTINGS,
      },
    ];

    expect(await screen.findByText("New club")).toBeInTheDocument();
    expect(screen.queryByText("You're not in a club yet")).not.toBeInTheDocument();
  });

  it("shows the club name input when logged in", async () => {
    const { pinia } = render(NewClubView);
    logIn(pinia);

    await expect(screen.findByRole("textbox", { name: "Club name" })).resolves.toBeInTheDocument();
  });

  it("shows a validation error when submitting with no club name", async () => {
    const { pinia, user } = render(NewClubView);
    logIn(pinia);

    await user.click(await screen.findByRole("button", { name: /Create club/i }));

    expect(screen.getByText("Club name is required")).toBeInTheDocument();
  });

  it("says so when the club can't be created", async () => {
    server.use(http.post("/api/club", () => new HttpResponse(null, { status: 500 })));
    const { pinia, user } = render(NewClubView);
    logIn(pinia);

    await user.type(await screen.findByRole("textbox", { name: "Club name" }), "My New Club");
    await user.click(screen.getByRole("button", { name: /Create club/i }));

    expect(await screen.findAllByText("Failed to create club")).not.toHaveLength(0);
  });

  it("holds a club name to the length a club can be renamed to", async () => {
    const { pinia, user } = render(NewClubView);
    logIn(pinia);

    await user.type(await screen.findByRole("textbox", { name: "Club name" }), "a".repeat(101));
    await user.click(screen.getByRole("button", { name: /Create club/i }));

    expect(screen.getByText("Name must be 100 characters or fewer")).toBeInTheDocument();
  });

  it("offers every club type a club can be created as", async () => {
    const { pinia } = render(NewClubView);
    logIn(pinia);

    expect(await screen.findByRole("button", { name: "Movies" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Books" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "TV shows" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Video games" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Albums" })).toBeInTheDocument();
  });

  it("moves the selection to the club type you pick", async () => {
    const { pinia, user } = render(NewClubView);
    logIn(pinia);

    // Movies is the default, so picking TV has to deselect it — the selected
    // state is what tells you which type the club will be created as.
    expect(
      await screen.findByRole("button", { name: "Movies", pressed: true }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "TV shows" }));

    expect(screen.getByRole("button", { name: "TV shows", pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Movies", pressed: false })).toBeInTheDocument();
  });

  it("hands the new club's invite link over before the club itself", async () => {
    server.use(
      http.post("/api/club", async ({ request }) => {
        const { name } = z.object({ name: z.string() }).parse(await request.json());
        return HttpResponse.json({ clubId: "123", slug: name.toLowerCase().replace(/ /g, "-") });
      }),
    );

    const { pinia, user } = render(NewClubView);
    logIn(pinia);

    await user.type(await screen.findByRole("textbox", { name: "Club name" }), "My New Club");
    await user.click(screen.getByRole("button", { name: /Create club/i }));

    const router = vi.mocked(useRouter());
    await vi.waitFor(() => {
      expect(router.push.mock.calls).toContainEqual([
        { name: "ClubInvite", params: { clubSlug: "my-new-club" } },
      ]);
    });
  });

  describe("starting a diary", () => {
    it("opens a diary on its reviews, named for what it tracks when left unnamed", async () => {
      server.use(
        http.post("/api/club", async ({ request }) => {
          const { name } = z.object({ name: z.string() }).parse(await request.json());
          return HttpResponse.json({ clubId: "9", slug: name.toLowerCase().replace(/ /g, "-") });
        }),
      );
      const { pinia, user } = render(NewClubView);
      logIn(pinia);

      await user.click(await screen.findByRole("button", { name: "Just me" }));
      await user.click(screen.getByRole("button", { name: "Start diary" }));

      const router = vi.mocked(useRouter());
      await vi.waitFor(() => {
        expect(router.push.mock.calls).toContainEqual([
          { name: "Reviews", params: { clubSlug: "my-movie-diary" } },
        ]);
      });
      expect(screen.queryByText("Club name is required")).not.toBeInTheDocument();
    });

    it("says a diary stays private and where a movie diary's history can come from", async () => {
      const { pinia, user } = render(NewClubView);
      logIn(pinia);

      await user.click(await screen.findByRole("button", { name: "Just me" }));

      expect(screen.getByRole("button", { name: "Just me", pressed: true })).toBeInTheDocument();
      expect(
        screen.getByText(
          "Just your scores, never shared. You can bring your Letterboxd history in next.",
        ),
      ).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Books" }));

      expect(screen.getByText("Just your scores, never shared.")).toBeInTheDocument();
      expect(screen.getByPlaceholderText("My reading diary")).toBeInTheDocument();
    });
  });

  describe("joining by invite", () => {
    const paste = async (value: string) => {
      const { pinia, user } = render(NewClubView);
      logIn(pinia);
      await user.type(await screen.findByRole("textbox", { name: "Invite link" }), value);
      await user.click(screen.getByRole("button", { name: "Join" }));
      return vi.mocked(useRouter());
    };

    it("accepts a pasted invite URL", async () => {
      const router = await paste("https://movieclub.app/join-club/abc-123");

      expect(router.push.mock.calls).toContainEqual([
        { name: "JoinClub", params: { inviteToken: "abc-123" } },
      ]);
    });

    it("accepts a bare token", async () => {
      const router = await paste("abc-123");

      expect(router.push.mock.calls).toContainEqual([
        { name: "JoinClub", params: { inviteToken: "abc-123" } },
      ]);
    });

    it("explains when the pasted text is not an invite", async () => {
      const router = await paste("not an invite");

      expect(screen.getByText("That doesn't look like an invite link.")).toBeInTheDocument();
      expect(router.push.mock.calls).toStrictEqual([]);
    });
  });
});
