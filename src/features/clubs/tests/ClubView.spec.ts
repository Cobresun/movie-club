import { screen, waitFor } from "@testing-library/vue";
import { http, HttpResponse } from "msw";
import { z } from "zod";

import ClubView from "../views/ClubView.vue";
import { type ClubPreview } from "@/../lib/types/club";
import club from "@/mocks/data/club";
import members from "@/mocks/data/members.json";
import { server } from "@/mocks/server";
import { logIn, render } from "@/tests/utils";

describe("ClubView", () => {
  it("shows a members skeleton while members are loading", async () => {
    server.use(
      http.get("/api/club/:id/members", async () => {
        await new Promise(() => {
          /* never resolves */
        });
        return HttpResponse.json([]);
      }),
    );

    render(ClubView);

    expect(await screen.findByRole("status", { name: "Loading members" })).toBeInTheDocument();
  });

  it("names the club and counts its members", async () => {
    render(ClubView);

    expect(await screen.findByRole("heading", { name: "Test club" })).toBeInTheDocument();
    expect(await screen.findByText(`Movie club · ${members.length} members`)).toBeInTheDocument();
  });

  it("lists every member with their email", async () => {
    render(ClubView);

    expect(await screen.findByText("dev")).toBeInTheDocument();
    members.forEach((member) => {
      expect(screen.getByText(member.name)).toBeInTheDocument();
      expect(screen.getByText(member.email)).toBeInTheDocument();
    });
  });

  describe("inviting", () => {
    it("copies the club link from the invite row", async () => {
      const { user } = render(ClubView);

      await user.click(await screen.findByRole("button", { name: /Invite people/ }));

      // `userEvent.setup()` (inside render) installs the clipboard jsdom lacks.
      expect(await navigator.clipboard.readText()).toContain("/join-club/test-invite-token");
    });
  });

  describe("removing a member", () => {
    it("confirms before removing", async () => {
      const { user } = render(ClubView);

      await user.click(await screen.findByRole("button", { name: "Remove cole" }));

      expect(await screen.findByText("Remove cole?")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Remove" })).toBeInTheDocument();
    });

    it("drops the member as soon as the removal is confirmed", async () => {
      server.use(
        http.delete("/api/club/:id/members/:memberId", async () => {
          await new Promise(() => {
            /* never resolves */
          });
          return new HttpResponse(null, { status: 200 });
        }),
      );
      const { user } = render(ClubView);

      await user.click(await screen.findByRole("button", { name: "Remove cole" }));
      await user.click(await screen.findByRole("button", { name: "Remove" }));

      expect(screen.queryByText("Remove cole?")).not.toBeInTheDocument();
      await waitFor(() => {
        expect(screen.queryByText("cole")).not.toBeInTheDocument();
      });
    });

    it("puts the member back when the removal fails", async () => {
      server.use(
        http.delete(
          "/api/club/:id/members/:memberId",
          () => new HttpResponse(null, { status: 500 }),
        ),
      );
      const { user } = render(ClubView);

      await user.click(await screen.findByRole("button", { name: "Remove cole" }));
      await user.click(await screen.findByRole("button", { name: "Remove" }));

      expect(await screen.findByRole("button", { name: "Remove cole" })).toBeInTheDocument();
    });

    it("does not offer to remove yourself", async () => {
      const { pinia } = render(ClubView);
      logIn(pinia);

      expect(await screen.findByRole("button", { name: "Remove cole" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Remove user" })).not.toBeInTheDocument();
    });
  });

  describe("club settings", () => {
    it("shows the club's name and link", async () => {
      render(ClubView);

      expect(await screen.findByText("Club name")).toBeInTheDocument();
      expect(screen.getByText("Club link")).toBeInTheDocument();
      expect(screen.getByText("test-club")).toBeInTheDocument();
    });

    it("saves an edited club name", async () => {
      // Keeps the name it is sent, so a fresh visit shows what was saved.
      let clubName = club.clubName;
      server.use(
        http.get("/api/club/:id", () => HttpResponse.json<ClubPreview>({ ...club, clubName })),
        http.put("/api/club/:id/name", async ({ request }) => {
          const { name } = z.object({ name: z.string() }).parse(await request.json());
          clubName = name;
          return new HttpResponse(null, { status: 200 });
        }),
      );
      const { user, unmount } = render(ClubView);

      await user.click(await screen.findByRole("button", { name: /Club name/ }));
      const nameInput = screen.getByLabelText("Club name");
      await user.clear(nameInput);
      await user.type(nameInput, "Renamed Club");
      await user.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findAllByText("Club name updated successfully")).not.toHaveLength(0);
      unmount();
      render(ClubView);

      expect(await screen.findByRole("heading", { name: "Renamed Club" })).toBeInTheDocument();
    });

    it("shows the new club name while the save is still in flight", async () => {
      server.use(
        http.put("/api/club/:id/name", async () => {
          await new Promise(() => {
            /* never resolves */
          });
          return new HttpResponse(null, { status: 200 });
        }),
      );
      const { user } = render(ClubView);

      await user.click(await screen.findByRole("button", { name: /Club name/ }));
      const nameInput = screen.getByLabelText("Club name");
      await user.clear(nameInput);
      await user.type(nameInput, "Renamed Club");
      await user.click(screen.getByRole("button", { name: "Save" }));

      expect(await screen.findByRole("heading", { name: "Renamed Club" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Club name.*Renamed Club/ })).toBeInTheDocument();
    });

    it("reopens the name editor on what was typed when the save fails", async () => {
      server.use(http.put("/api/club/:id/name", () => new HttpResponse(null, { status: 500 })));
      const { user } = render(ClubView);

      await user.click(await screen.findByRole("button", { name: /Club name/ }));
      const nameInput = screen.getByLabelText("Club name");
      await user.clear(nameInput);
      await user.type(nameInput, "Renamed Club");
      await user.click(screen.getByRole("button", { name: "Save" }));

      expect(await screen.findByText("Failed to update club name")).toBeInTheDocument();
      expect(screen.getByLabelText("Club name")).toHaveValue("Renamed Club");
      expect(screen.getByRole("heading", { name: "Test club" })).toBeInTheDocument();
    });

    it("rejects a club link that ends with a hyphen", async () => {
      const { user } = render(ClubView);

      await user.click(await screen.findByRole("button", { name: /Club link/ }));
      const slugInput = screen.getByLabelText("Club link");
      await user.clear(slugInput);
      await user.type(slugInput, "movie-night-");
      await user.click(screen.getByRole("button", { name: "Save" }));

      expect(await screen.findByText("Link cannot start or end with a hyphen")).toBeInTheDocument();
    });

    it("rejects a club link that breaks the slug rules", async () => {
      const { user } = render(ClubView);

      await user.click(await screen.findByRole("button", { name: /Club link/ }));

      const slugInput = screen.getByLabelText("Club link");
      await user.clear(slugInput);
      await user.type(slugInput, "Not A Slug");
      await user.click(screen.getByRole("button", { name: "Save" }));

      expect(
        await screen.findByText("Only lowercase letters, numbers, and hyphens allowed"),
      ).toBeInTheDocument();
    });

    it("offers the experimental awards switch", async () => {
      render(ClubView);

      expect(await screen.findByLabelText("Awards")).toBeInTheDocument();
    });

    it("offers the experimental fun facts switch", async () => {
      render(ClubView);

      expect(await screen.findByLabelText("Fun facts & trivia")).toBeInTheDocument();
    });
  });

  it("says so when leaving the club fails", async () => {
    server.use(
      http.delete("/api/club/:id/members/self", () => new HttpResponse(null, { status: 500 })),
    );
    const { user } = render(ClubView);

    await user.click(await screen.findByRole("button", { name: "Leave club" }));
    await user.click(screen.getByRole("button", { name: "Leave" }));

    expect(await screen.findAllByText("Failed to leave club")).not.toHaveLength(0);
    expect(screen.queryByText("Leave club?")).not.toBeInTheDocument();
  });

  it("confirms before leaving the club", async () => {
    const { user } = render(ClubView);

    await user.click(await screen.findByRole("button", { name: "Leave club" }));

    expect(screen.getByText("Leave club?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Leave" })).toBeInTheDocument();
  });
});
