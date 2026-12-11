import { usePageTitle } from "@/common/composables/usePageTitle";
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
});
