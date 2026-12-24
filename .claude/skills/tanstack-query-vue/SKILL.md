---
name: tanstack-query-vue
description: TanStack Query (Vue Query) v5 patterns for data fetching, caching, mutations, and optimistic updates. Use for any work involving service composables, query keys, or server state management.
---

# TanStack Query (Vue Query) v5 — Project Reference

**Version:** `@tanstack/vue-query` v5. Every API takes a single options object; there are no positional `(queryKey, options)` overloads.

Full API reference: [tanstack.com/query/v5/docs](https://tanstack.com/query/v5/docs/framework/vue/overview).

---

## Query Client Configuration

Configured in `src/main.ts`. Key defaults:

- `refetchOnWindowFocus: false`
- `gcTime`: 1 week. It must be at least the persister's `maxAge`, or restored queries are garbage-collected straight away
- `refetchOnMount`: custom — always refetches an invalidated query, otherwise counts fetches per query hash in an in-memory map and stops refetching after the first couple of mounts
- **Persistence:** IndexedDB (`idb-keyval` behind `createAsyncStoragePersister`), 1-week maxAge. Deliberately **not** localStorage: no ~5MB quota to silently blow past on a large club's cached lists, and no synchronous main-thread serialization
- **What is persisted:** `shouldDehydrateQuery` keeps only successful queries (`defaultShouldDehydrateQuery`), drops `["admin", …]`, and of `["user", …]` keeps only `["user", "clubs"]`. A pending query would be dehydrated with its in-flight promise, which serializes to `{}` and makes the next restore throw and wipe the cache. The auth store also starts `["user", "clubs"]` alongside the session check on a browser whose last session was signed in, so a cold load pays for one round trip rather than two back to back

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

Prefix matching for invalidation: `invalidateQueries({ queryKey: ["club"] })` invalidates all queries starting with `"club"`.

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

**Placeholder while a key changes** (`useAdminMetrics`): `placeholderData: keepPreviousData` keeps the last key's data on screen and sets `isPlaceholderData` until the new key resolves.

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
      queryClient.invalidateQueries({ queryKey: ["user", "clubs"] }).catch(console.error);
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
    await queryClient.cancelQueries({ queryKey: ["club", toValue(clubSlug)], exact: true });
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
  onSettled: () => queryClient.invalidateQueries({ queryKey: ["club", toValue(clubSlug)], exact: true }).catch(console.error),
});
```

---

## Conventions

- **Naming:** `use[Resource]` for queries, `use[Action][Resource]` for mutations (e.g., `useCreateClub`, `useDeleteListItem`)
- **Type the response where it is fetched:** `http.get<T>(...)`, and `useQuery` infers its data from the `queryFn`. A hook whose callers read the error's status names it, as `useQuery<T, HttpError>(...)` or a `UseQueryReturnType<T, HttpError>` return type (`HttpError` and the `http` client are in `src/common/http.ts`)
- **Don't leave an `invalidateQueries()` promise floating.** Return it from `onSettled` (`Promise.all([...])` for several) to keep the mutation pending until the refetch lands, or end it with `.catch(console.error)` to let the mutation settle at once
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

1. **API shape:**
   - Filters are objects: `invalidateQueries({ queryKey })`, `cancelQueries({ queryKey, exact: true })`.
   - `isPending` (`status === "pending"`) means "no data yet". `isLoading` means `isPending && isFetching`, so it stays `false` for a disabled query or while the persisted cache is restoring. Use `isPending` for skeletons. Mutations have `isPending`, not `isLoading`.
   - `useQuery` has no `onSuccess`/`onError`/`onSettled`. React to data with a `computed` or `watch`. Mutations keep all three.
   - `placeholderData: keepPreviousData` (imported from `@tanstack/vue-query`), read with `isPlaceholderData`.
   - `useInfiniteQuery` needs `initialPageParam`; `pageParam` has no default and is typed from it.
   - The default error type is `Error`.
   - `queryClient.isRestoring` is typed optional. Narrow it with `isDefined` before reading it.
2. **Only the clubs list of the user's queries is persisted:** every other `["user", …]` query is excluded from dehydration, so it never survives a reload
3. **Refetch suppression:** custom `refetchOnMount` counts fetches per query hash and goes quiet after the first couple of mounts, so a component that mounts repeatedly in one session will _not_ refetch. Invalidate explicitly after a mutation rather than expecting a remount to refresh anything
4. **Reactive keys:** Build a key that reads an argument in a `computed` (`computed(() => listKey(toValue(clubSlug), …))`). A key on `queryClient` (`invalidateQueries`, `setQueryData`) is read once, so pass it `toValue(...)` directly
