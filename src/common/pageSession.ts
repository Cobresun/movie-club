import { type Query } from "@tanstack/vue-query";

import { isDefined } from "../../lib/checks/checks.js";

// Tracks how many times each query has fetched during *this* page session.
// It lives in memory and is empty on every load, which is the whole point:
// combined with the persister in main.ts it gives stale-while-revalidate on a
// hard refresh. The persister rehydrates cached data (instant paint), the empty
// map forces a background revalidate on the first mount(s), and repeat
// navigation within the session stays quiet. A fixed staleTime can't do this —
// it can't tell "remounted during the session" from "reloaded the page" — so
// collaborative data (scores, lists, awards, comments) would otherwise go stale
// across refreshes.
const fetchedMap = new Map<string, number>();

export const refetchOnMount = (query: Query) => {
  if (query.state.isInvalidated) {
    return true;
  }
  const refetchTimes = fetchedMap.get(query.queryHash);
  if (isDefined(refetchTimes) && refetchTimes > 1) {
    return false;
  }
  fetchedMap.set(query.queryHash, (refetchTimes ?? 0) + 1);
  return true;
};

/** Revalidates each query on its next mount(s), as a page load would. */
export const startPageSession = () => {
  fetchedMap.clear();
};
