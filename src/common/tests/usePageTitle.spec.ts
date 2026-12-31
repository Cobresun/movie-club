import { dropServedTitle, usePageTitle } from "@/common/composables/usePageTitle";
import { withSetup } from "@/tests/utils";

describe("usePageTitle", () => {
  it("keeps the incoming page's title when the outgoing page unmounts after it", () => {
    const outgoing = withSetup(() => usePageTitle("Reelated archive"));
    const incoming = withSetup(() => usePageTitle("Reelated"));
    outgoing.unmount();

    expect(document.title).toBe("Reelated");

    incoming.unmount();
    expect(document.title).toBe("Movie Club");
  });

  it("drops the title the build served once the visitor is redirected off that page", () => {
    document.title = "Movie Club: Rate and review movies with your friends";
    dropServedTitle();

    expect(document.title).toBe("Movie Club");
  });

  it("leaves a title the page on screen has set", () => {
    const page = withSetup(() => usePageTitle("Reelated"));
    dropServedTitle();

    expect(document.title).toBe("Reelated");
    page.unmount();
  });
});
