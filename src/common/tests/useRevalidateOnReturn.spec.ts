import { http, HttpResponse } from "msw";

import { type ClubPreview } from "../../../lib/types/club";
import { useRevalidateOnReturn } from "@/common/composables/useRevalidateOnReturn";
import club from "@/mocks/data/club";
import { server } from "@/mocks/server";
import { useClub } from "@/service/useClub";
import { withSetup } from "@/tests/utils";

const returnToApp = () => {
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
};

describe("useRevalidateOnReturn", () => {
  it("shows what changed while the app was away when it comes back into view", async () => {
    const { result, unmount } = withSetup(() => {
      useRevalidateOnReturn();
      return useClub(club.slug);
    });
    await vi.waitFor(() => expect(result.data.value?.clubName).toBe(club.clubName));

    server.use(
      http.get("/api/club/:id", () =>
        HttpResponse.json<ClubPreview>({ ...club, clubName: "Renamed while away" }),
      ),
    );
    returnToApp();

    await vi.waitFor(() => expect(result.data.value?.clubName).toBe("Renamed while away"));
    unmount();
  });
});
