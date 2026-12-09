import { http, HttpResponse } from "msw";

import { isDefined } from "../../lib/checks/checks.js";
import { type ClubPreview, type Member } from "../../lib/types/club";
import {
  type ClubListSummary,
  type DetailedReviewListItem,
  type DetailedWorkListItem,
  type ImportItemResult,
  type ImportItemsResponse,
  importItemsSchema,
} from "../../lib/types/lists";
import club from "./data/club";
import members from "./data/members.json";

export const diary: ClubPreview = {
  ...club,
  clubName: "My movie diary",
  personal: true,
  reviewsListId: "reviews",
};

export const WATCH_LIST_ID = "watch";

/**
 * A movie diary that keeps what an import sends it, so a test can import and
 * then read the diary back through its reviews and lists, as the API would
 * answer. A work already on a list stays as it was, as on the server.
 */
export const diaryApi = () => {
  const [member] = members;
  const reviews: DetailedReviewListItem[] = [];
  const watchList: DetailedWorkListItem[] = [];

  return [
    http.get("/api/club/:id", () => HttpResponse.json<ClubPreview>(diary)),
    http.get("/api/club/:id/members", () => HttpResponse.json<Member[]>([member])),
    http.get("/api/club/:id/list", () =>
      HttpResponse.json<ClubListSummary[]>([
        { id: WATCH_LIST_ID, title: "Watch List", systemType: null, itemCount: watchList.length },
      ]),
    ),
    http.get("/api/club/:id/list/reviews", () =>
      HttpResponse.json<DetailedReviewListItem[]>(
        reviews.toSorted((a, b) => b.createdDate.localeCompare(a.createdDate)),
      ),
    ),
    http.get(`/api/club/:id/list/${WATCH_LIST_ID}`, () =>
      HttpResponse.json<DetailedWorkListItem[]>(watchList),
    ),
    http.post("/api/club/:id/list/:listId/import", async ({ request, params }) => {
      const { items } = importItemsSchema.parse(await request.json());
      const target = params.listId === diary.reviewsListId ? reviews : watchList;
      const results = items.map((item): ImportItemResult => {
        if (target.some((existing) => existing.externalId === item.work.externalId)) {
          return "existing";
        }
        const id = `w-${reviews.length + watchList.length + 1}`;
        const work = { ...item.work, id, createdDate: item.addedDate };
        if (target === reviews) {
          reviews.push({
            ...work,
            scores: !isDefined(item.score)
              ? {}
              : {
                  [member.id]: { id: `r-${id}`, created_date: item.addedDate, score: item.score },
                },
          });
        } else {
          watchList.push(work);
        }
        return "added";
      });
      return HttpResponse.json<ImportItemsResponse>({ results });
    }),
  ];
};
