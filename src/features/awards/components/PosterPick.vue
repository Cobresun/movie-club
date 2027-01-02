<template>
  <PosterButton
    :title="title"
    :subtitle="subtitle"
    :poster-url="posterUrl"
    :highlighted="picked"
    :aria-pressed="picked"
    :aria-label="label"
    :disabled="disabled"
    :class="{ bounce: bouncing }"
    @click="pick"
    @animationend.self="bouncing = false"
  >
    <slot />
    <template #badge>
      <Transition name="pop">
        <span
          v-if="picked"
          class="ring-background absolute -top-2 -right-2 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-yellow-300 text-lg font-extrabold text-black ring-3"
          aria-hidden="true"
        >
          <slot name="badge" />
        </span>
      </Transition>
    </template>
  </PosterButton>
</template>

<script setup lang="ts">
import { ref } from "vue";

import PosterButton from "./PosterButton.vue";
import { hapticTick } from "@/common/haptics";

const { disabled = false, subtitle = undefined } = defineProps<{
  title: string;
  subtitle?: string;
  posterUrl: string;
  label: string;
  picked: boolean;
  disabled?: boolean;
}>();

const emit = defineEmits<{ (e: "pick"): void }>();

const bouncing = ref(false);
const pick = () => {
  bouncing.value = true;
  hapticTick();
  emit("pick");
};
</script>

<style scoped>
@keyframes bounce {
  35% {
    transform: scale(1.06);
  }
  70% {
    transform: scale(0.985);
  }
}

.bounce {
  animation: bounce var(--motion-spring) var(--ease-standard);
}
</style>
