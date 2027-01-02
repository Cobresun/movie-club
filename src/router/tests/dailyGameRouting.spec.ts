// This spec exercises the real router, so the suite-wide `vue-router` mock in
// setup.ts (which replaces createRouter entirely) has to be lifted.
vi.unmock("vue-router");

describe("daily game routing", () => {
  it.each([
    "/play",
    "/play/tv",
    "/reelated/tv?utm_source=share",
    "/reelated/tv/archive",
    "/reelated/tv/2026-12-20",
  ])("sends %s to the movie game", async (link) => {
    const { default: router } = await import("@/router");

    await router.push(link);

    expect(router.currentRoute.value.path).toBe("/reelated");
  });
});
