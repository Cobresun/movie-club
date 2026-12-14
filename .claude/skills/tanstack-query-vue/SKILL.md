---
name: tanstack-query-vue
description: TanStack Query (Vue Query) v4 patterns for data fetching, caching, mutations, and optimistic updates. Use for any work involving service composables, query keys, or server state management.
---

# TanStack Query (Vue Query) v4 — Project Reference

**Version:** `@tanstack/vue-query` v4 (NOT v5 — API differs significantly).

**Always consult [tanstack.com/query/v4/docs](https://tanstack.com/query/v4/docs) for full API reference.**

---

## Query Client Configuration

Configured in `src/main.ts`. Key defaults:

- `refetchOnWindowFocus: false`
- `cacheTime`: 1 week
- `refetchOnMount`: custom — always refetches an invalidated query, otherwise counts fetches per query hash in an in-memory map and stops refetching after the first couple of mounts
- **Persistence:** IndexedDB (`idb-keyval` behind `createAsyncStoragePersister`), 1-week maxAge. Deliberately **not** localStorage: no ~5MB quota to silently blow past on a large club's cached lists, and no synchronous main-thread serialization
- **User queries excluded from persistence:** `shouldDehydrateQuery` filters out `queryKey[0] === "user"`. The auth store instead starts `["user", "clubs"]` alongside the session check on a browser whose last session was signed in, so a cold load pays for one round trip rather than two back to back

The persister and that in-memory map are one mechanism: the map is empty on every page load, so a hard refresh paints instantly from IndexedDB and then revalidates in the background, while navigation within the session stays quiet. A fixed `staleTime` can't express that — it can't distinguish a remount from a reload.

---

## Query Key Convention

Always use **string arrays** (not objects). Patterns:

| Pattern                   | Example                              | Used for           |
| ------------------------- | ------------------------------------ | ------------------ |
| `[resource, id]`          | `["club", toValue(clubSlug)]`                 | Single resource    |
| `[resource, id, sub]`     | `["dailyGame", clubType, "archive"]` | Nested resource    |
| `[resource, id, subId]`   | `["list", clubSlug, listId]`         | Sub-resource by id |
| `[domain, action, param]` | `["tmdb", "search", query]`          | External API       |

`src/service/useList.ts` exports key factories — `clubListsKey`, `listKey`, `reviewsListKey`, `workDetailsKey`. Call those instead of re-typing the array; a mutation that invalidates a hand-written key that has drifted fails silently.

Prefix matching for invalidation: `invalidateQueries(["club"])` invalidates all queries starting with `"club"`.

---

## useQuery Patterns

**Hook arguments are reactive.** Take every id a hook uses (slug, list id, work id, year, date) as `MaybeRefOrGetter<T>`, build the key in a `computed`, and read the id with `toValue` wherever it is used: in the `queryFn`, and in a mutation's `mutationFn`, `onMutate` and `onSettled` when they run. A plain string is captured once, so a reused router view keeps showing the first value. Callers pass a string, a ref or a getter.

```typescript
export function useClub(clubSlug: MaybeRefOrGetter<string>) {
  return useQuery<ClubPreview>({
    queryKey: computed(() => ["club", toValue(clubSlug)]),
    queryFn: async () => fetchClub(toValue(clubSlug)),
  });
}
```

**Conditional fetching with `enabled`** — `enabled` takes a ref or a getter. Pass a flag argument on as `() => toValue(enabled)`; `toValue(enabled)` alone reads it once.

```typescript
export function useUserClubs() {
  const auth = useAuthStore();
  const isLoggedIn = computed(() => auth.isLoggedIn);
  return useQuery<ClubPreview[]>({
    queryKey: ["user", "clubs"],
    enabled: isLoggedIn,
    queryFn: async () => (await auth.request.get<ClubPreview[]>("/api/member/clubs")).data,
  });
}
```

**Ids that resolve later** — guard the empty case with `enabled` so the query doesn't fire against a not-yet-resolved id:

```typescript
export function useList(
  clubSlug: MaybeRefOrGetter<string>,
  listId: MaybeRefOrGetter<string>,
): UseQueryReturnType<DetailedWorkListItem[], HttpError> {
  const listIdRef = computed(() => toValue(listId));
  return useQuery({
    queryKey: computed(() => listKey(toValue(clubSlug), listIdRef.value)),
    queryFn: async () =>
      (
        await http.get<DetailedWorkListItem[]>(
          `/api/club/${toValue(clubSlug)}/list/${listIdRef.value}`,
        )
      ).data,
    enabled: () => listIdRef.value !== "",
  });
}
```

This matters where an id comes from another query — a list view reading `reviewsListId` off the club preview through `useReviewsListId`, which is `undefined` until the club loads.

---

## useMutation Patterns

### Pattern 1: Simple invalidation (most common)

```typescript
export function useCreateClub() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (...) => auth.request.post(`/api/club`, body),
    onSuccess: () => {
      queryClient.invalidateQueries(["user", "clubs"]).catch(console.error);
    },
  });
}
```

### Pattern 2: Optimistic update + settle refetch

```typescript
return useMutation({
  mutationFn: ({ workId, score }) => auth.request.post(...),
  onMutate: async ({ workId, score }) => {
    // An in-flight refetch would otherwise land on top of the optimistic write.
    await queryClient.cancelQueries({ queryKey: reviewsListKey(toValue(clubSlug)) });
    queryClient.setQueryData<DetailedReviewListItem[]>(reviewsListKey(toValue(clubSlug)), (current) =>
      current?.map(item => item.id === workId ? { ...item, updatedField } : item),
    );
  },
  onSettled: () => queryClient.invalidateQueries({ queryKey: reviewsListKey(toValue(clubSlug)) }),
});
```

### Pattern 3: Full rollback (cancel + snapshot + restore on error)

`useUpdateClubSettings` (`useClub.ts`) is the full version: it also writes the club's entry in the clubs list and restores both on error.

```typescript
return useMutation({
  mutationFn: (newSettings) => auth.request.post(...),
  onMutate: async (newSettings) => {
    await queryClient.cancelQueries(["club", toValue(clubSlug)], { exact: true });
    const previous = queryClient.getQueryData<ClubPreview>(["club", toValue(clubSlug)]);
    if (isDefined(previous)) {
      queryClient.setQueryData<ClubPreview>(["club", toValue(clubSlug)], withUpdate(previous, newSettings));
    }
    return { previous };
  },
  onError: (_error, _variables, context) => {
    if (isDefined(context?.previous)) {
      queryClient.setQueryData(["club", toValue(clubSlug)], context.previous);
    }
  },
  onSettled: () => queryClient.invalidateQueries(["club", toValue(clubSlug)], { exact: true }).catch(console.error),
});
```

---

## Conventions

- **Naming:** `use[Resource]` for queries, `use[Action][Resource]` for mutations (e.g., `useCreateClub`, `useDeleteListItem`)
- **Always** provide generic type parameter: `useQuery<ReturnType>(...)`, `useQuery<ReturnType, HttpError>(...)` (`HttpError` and the `http` client are in `src/common/http.ts`)
- **Always** `.catch(console.error)` on `invalidateQueries()` calls to prevent unhandled rejections
- **Optimistic IDs:** Use `OPTIMISTIC_WORK_ID = "temp"` constant for temporary items (defined in `src/service/useList.ts`)
- **Component-level callbacks:** Mutations accept inline `onSuccess` at call site for navigation/UI side effects
- **Imports:** `import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query"`

---

## Testing

- Register `VueQueryPlugin` in test globals (handled by custom `render` in `src/tests/utils.ts`)
- VueQueryPlugin auto-creates a default QueryClient for tests
- Persistence is not wired up in tests — the IndexedDB persister lives in `src/main.ts`, which tests never run, so there is no cache to clear between them
- Use MSW for API mocking (`src/mocks/server`, started in `src/tests/setup.ts`) — do not mock query hooks directly

---

## Common Gotchas

1. **v4 vs v5 API:** This project uses v4. Key differences from v5: `cacheTime` (not `gcTime`), array-form `invalidateQueries(["key"])` (not always object-form), `isLoading` (not `isPending` for queries), `onSuccess`/`onError`/`onSettled` callbacks exist on useQuery (removed in v5)
2. **User queries never persisted:** `queryKey[0] === "user"` is excluded from dehydration, so auth-dependent data never survives a reload
3. **Refetch suppression:** custom `refetchOnMount` counts fetches per query hash and goes quiet after the first couple of mounts, so a component that mounts repeatedly in one session will _not_ refetch. Invalidate explicitly after a mutation rather than expecting a remount to refresh anything
4. **Reactive keys:** Build a key that reads an argument in a `computed` (`computed(() => listKey(toValue(clubSlug), …))`). A key on `queryClient` (`invalidateQueries`, `setQueryData`) is read once, so pass it `toValue(...)` directly
