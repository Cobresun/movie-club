<template>
  <button
    type="button"
    class="duration-fast ease-standard focus-visible:ring-primary relative h-full w-40 rounded-lg transition focus-visible:ring-4 focus-visible:outline-hidden enabled:active:scale-[0.97] disabled:opacity-40"
    :aria-pressed="picked"
    :aria-label="label"
    :disabled="disabled"
    @click="pick"
  >
    <WorkPosterCard :title="title" :poster-url="posterUrl" :highlighted="picked">
      <slot />
    </WorkPosterCard>
    <Transition name="badge">
      <span
        v-if="picked"
        class="absolute -top-3 -right-3 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-yellow-300 text-lg font-extrabold text-black shadow-lg"
        aria-hidden="true"
      >
        <slot name="badge" />
      </span>
    </Transition>
  </button>
</template>

<script setup lang="ts">
import WorkPosterCard from "@/common/components/WorkPosterCard.vue";
import { hapticTick } from "@/common/haptics";

const { disabled = false } = defineProps<{
  title: string;
  posterUrl: string;
  label: string;
  picked: boolean;
  disabled?: boolean;
}>();

const emit = defineEmits<{ (e: "pick"): void }>();

const pick = () => {
  hapticTick();
  emit("pick");
};
</script>

<style scoped>
.badge-enter-active {
  transition: transform var(--motion-slow) var(--ease-spring);
}

.badge-enter-from {
  transform: scale(0);
}
</style>
