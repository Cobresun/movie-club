<template>
  <div>
    <v-bottom-sheet
      v-if="!isDesktop"
      content-class="p-8"
      :z-index="zIndex"
      :label="label"
      @close="emit('close')"
    >
      <slot />
    </v-bottom-sheet>

    <template v-if="isDesktop">
      <v-backdrop :z-index="zIndex" :visible="isVisible" @close="handleClose" />

      <Transition name="fade" appear @after-leave="onTransitionEnd">
        <div
          v-if="isVisible"
          role="dialog"
          aria-modal="true"
          :aria-label="label"
          class="bg-background fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-lg p-8"
          :class="[
            zIndexClass(zIndex),
            {
              'w-full max-w-md': size === 'sm',
              'h-2/3 w-1/2': size === 'default',
              'h-3/4 w-2/3': size === 'lg',
              'h-full w-full': size === 'full',
            },
          ]"
          @click.stop
        >
          <slot />
        </div>
      </Transition>
    </template>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";

import { useBodyScrollLock } from "../composables/useBodyScrollLock";
import { useIsDesktop } from "../composables/useIsDesktop.js";
import { type ZIndex, zIndexClass } from "../zIndex.js";
import VBackdrop from "./VBackdrop.vue";
import VBottomSheet from "./VBottomSheet.vue";

type ModalSize = "default" | "sm" | "lg" | "full";

const {
  size = "default",
  zIndex = "50",
  label = undefined,
} = defineProps<{
  size?: ModalSize;
  zIndex?: ZIndex;
  /** The dialog's accessible name. */
  label?: string;
}>();

const emit = defineEmits<{
  (e: "close"): void;
}>();

const isDesktop = useIsDesktop();

const isVisible = ref(true);

const handleClose = () => {
  isVisible.value = false;
};

const onTransitionEnd = () => {
  emit("close");
};

const onEscapeKey = (e: KeyboardEvent) => {
  if (e.key !== "Escape") return;
  if (isDesktop.value) {
    handleClose();
  } else {
    emit("close");
  }
};

onMounted(() => document.addEventListener("keydown", onEscapeKey));
onUnmounted(() => document.removeEventListener("keydown", onEscapeKey));

useBodyScrollLock(isVisible, isDesktop);
</script>

<style scoped>
.fade-enter-active,
.fade-leave-active {
  transition: opacity var(--motion-base) var(--ease-standard);
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
