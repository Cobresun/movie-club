import { nextTick, onMounted, toValue, type MaybeRefOrGetter } from "vue";
import { useRouter } from "vue-router";

import { watchUntil } from "@/common/composables/watchUntil";
import { PRERENDERED_ID } from "@/common/prerendered";

/**
 * Takes down the content the build prerendered for this page once the app is
 * showing its own copy. Until then the session check and the page's chunk
 * would leave a blank screen.
 */
export function usePrerenderHandover(isPageShown: MaybeRefOrGetter<boolean>) {
  const router = useRouter();
  onMounted(async () => {
    const prerendered = document.getElementById(PRERENDERED_ID);
    if (prerendered === null) return;
    // A navigation that fails (its chunk didn't load) has nothing to show
    // instead, so the prerendered page stays.
    try {
      await router.isReady();
    } catch {
      return;
    }
    await watchUntil(
      () => toValue(isPageShown),
      (shown) => shown,
    );
    await nextTick();
    prerendered.remove();
  });
}
