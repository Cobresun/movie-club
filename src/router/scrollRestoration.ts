import { type Router } from "vue-router";
import { type ScrollRestorationPluginOptions } from "vue-router/experimental";

import { PRERENDERED_ID } from "@/common/prerendered";

/**
 * Options for vue-router's `ScrollRestoration` plugin: every new page starts
 * at the top, and no positions are saved.
 *
 * Overlays like the bottom sheet and details drawer push a history entry that
 * keeps the URL (see useBackButtonClose) and pop it on close. vue-router still
 * completes a navigation for that popstate, and scrolling there would yank the
 * list underneath to the top, so a navigation that keeps the path (an overlay
 * or a query change) leaves the scroll where it is. So does the app taking over
 * a page the build prerendered, which the visitor may already be reading.
 */
export function scrollRestorationOptions(router: Router): ScrollRestorationPluginOptions {
  const isPrerendered = document.getElementById(PRERENDERED_ID) !== null;
  let shownPath = isPrerendered ? window.location.pathname : undefined;
  return {
    router,
    setupListeners: () => undefined,
    capture: () => null,
    restore: (_entry, { to }) => {
      if (to.path === shownPath) return;
      shownPath = to.path;
      window.scrollTo({ top: 0, left: 0 });
    },
  };
}
