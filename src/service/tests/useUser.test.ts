import { http } from "msw";

import { useUser, useUserClubs } from "../useUser";
import memberData from "@/mocks/data/member.json";
import { server } from "@/mocks/server";
import { logIn, withSetup } from "@/tests/utils";

describe("useUser", () => {
  it("returns undefined when no user is in auth store", () => {
    const { result } = withSetup(() => useUser());

    expect(result.value).toBeUndefined();
  });

  it("maps the session user onto the club-facing user", () => {
    const { result, pinia } = withSetup(() => useUser());
    logIn(pinia);

    expect(result.value).toMatchObject({
      id: memberData.id,
      name: memberData.name,
      email: memberData.email,
      image: memberData.image,
    });
  });
});

describe("useUserClubs", () => {
  it("does not fetch clubs when the user is not logged in", async () => {
    server.use(
      http.get("/api/member/clubs", () => {
        throw new Error("A logged-out user has no clubs to fetch");
      }),
    );

    const { result } = withSetup(() => useUserClubs());

    await vi.waitFor(() => {
      expect(result.status.value).toBe("pending");
      expect(result.fetchStatus.value).toBe("idle");
    });
  });
});
