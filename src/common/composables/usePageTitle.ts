import { onUnmounted, toValue, watchEffect, type MaybeRefOrGetter } from "vue";

import { isDefined } from "@/../lib/checks/checks";
import { SITE_NAME } from "@/common/seo";

// The page that last set the title. When `<router-view>` swaps two titled
// pages, the incoming one sets its title before the outgoing one unmounts, so
// only the page that still owns the title may put back the site's.
let activeOwner: symbol | undefined;

/** Names the browser tab after the page while it is shown. */
export function usePageTitle(title: MaybeRefOrGetter<string | undefined>) {
  // The build renders some pages to HTML (src/prerender.ts) with no document.
  if (typeof document === "undefined") return;
  const owner = Symbol("usePageTitle");
  watchEffect(() => {
    activeOwner = owner;
    document.title = toValue(title) ?? SITE_NAME;
  });
  onUnmounted(() => {
    if (activeOwner !== owner) return;
    activeOwner = undefined;
    document.title = SITE_NAME;
  });
}

/**
 * Drops a title no page on screen has set. The build serves some URLs with
 * their own title, which is the wrong one for a visitor redirected elsewhere:
 * a member opening "/" goes straight to their club.
 */
export function dropServedTitle() {
  if (!isDefined(activeOwner)) document.title = SITE_NAME;
}
