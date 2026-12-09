import { onUnmounted, toValue, watchEffect, type MaybeRefOrGetter } from "vue";

const SITE_TITLE = "Movie Club";

// The page that last set the title. When `<router-view>` swaps two titled
// pages, the incoming one sets its title before the outgoing one unmounts, so
// only the page that still owns the title may put back the site's.
let activeOwner: symbol | undefined;

/** Names the browser tab after the page while it is shown. */
export function usePageTitle(title: MaybeRefOrGetter<string | undefined>) {
  const owner = Symbol("usePageTitle");
  watchEffect(() => {
    activeOwner = owner;
    document.title = toValue(title) ?? SITE_TITLE;
  });
  onUnmounted(() => {
    if (activeOwner !== owner) return;
    activeOwner = undefined;
    document.title = SITE_TITLE;
  });
}
