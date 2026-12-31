import { screen, waitFor } from "@testing-library/vue";
import { http, HttpResponse } from "msw";

import { WorkType } from "../../../../lib/types/generated/db";
import { type DetailedWorkListItem, type ListInsertDto } from "../../../../lib/types/lists";
import { server } from "@/mocks/server";
import { useAddListItem, useList } from "@/service/useList";
import { withSetup } from "@/tests/utils";

const inception: ListInsertDto = { type: WorkType.MOVIE, title: "Inception", externalId: "1" };

const addInception = () => {
  const { result, unmount } = withSetup(() => useAddListItem("test-club", "list-1"));
  result.mutate(inception);
  return unmount;
};

describe("useAddListItem", () => {
  it("shows a success toast even when the host unmounts before the request settles", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let items: DetailedWorkListItem[] = [];
    server.use(
      http.get("/api/club/test-club/list/list-1", () =>
        HttpResponse.json<DetailedWorkListItem[]>(items),
      ),
      http.post("/api/club/test-club/list/list-1/items", async () => {
        await gate; // hold the response open until after we unmount
        items = [{ ...inception, id: "new", createdDate: "2024-05-01T00:00:00.000Z" }];
        return HttpResponse.json({ id: "new" });
      }),
    );

    // The Add modal closes (unmounts) the instant the mutation is fired.
    addInception()();
    release();

    await expect(screen.findByText('Added "Inception" to the list')).resolves.toBeInTheDocument();
    const { result: list } = withSetup(() => useList("test-club", "list-1"));
    await waitFor(() => {
      expect(list.data.value?.map((item) => item.title)).toStrictEqual(["Inception"]);
    });
  });

  it("shows an error toast when the request fails", async () => {
    server.use(
      http.post("/api/club/test-club/list/list-1/items", () =>
        HttpResponse.json({ message: "boom" }, { status: 500 }),
      ),
    );

    addInception();

    await expect(
      screen.findByText('Failed to add "Inception". Please try again.'),
    ).resolves.toBeInTheDocument();
  });
});
