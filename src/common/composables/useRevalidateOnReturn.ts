import { useQueryClient } from "@tanstack/vue-query";
import { onBeforeUnmount, onMounted } from "vue";

import { startPageSession } from "@/common/pageSession";

/**
 * Revalidates as a reload would when the page comes back into view.
 *
 * Installed to an iPhone's home screen the app has no reload button, and iOS
 * resumes it from memory, sometimes days later, rather than loading it again.
 * Without this it keeps showing what it had when it was last open.
 */
export function useRevalidateOnReturn() {
  const queryClient = useQueryClient();

  const onVisibilityChange = () => {
    if (document.visibilityState !== "visible") return;
    startPageSession();
    queryClient.refetchQueries({ type: "active", stale: true }).catch(console.error);
  };

  onMounted(() => {
    document.addEventListener("visibilitychange", onVisibilityChange);
  });
  onBeforeUnmount(() => {
    document.removeEventListener("visibilitychange", onVisibilityChange);
  });
}
