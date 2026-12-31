<template>
  <button
    type="button"
    class="ai-shimmer-button bg-background transition-filter duration-base ease-standard relative isolate z-0 flex items-center justify-center gap-2 rounded-lg py-3 text-sm font-semibold text-white enabled:hover:brightness-115 disabled:cursor-not-allowed"
    :class="{ loading }"
    :disabled="disabled"
  >
    <mdicon name="creation" />
    <span><slot /></span>
  </button>
</template>

<script setup lang="ts">
defineProps<{
  /** Spins the border faster while a generation is running. */
  loading?: boolean;
  disabled?: boolean;
}>();
</script>

<style scoped>
@property --ai-angle {
  syntax: "<angle>";
  initial-value: 0deg;
  inherits: false;
}

.ai-shimmer-button::before {
  content: "";
  position: absolute;
  inset: -2px;
  z-index: -1;
  border-radius: inherit;
  padding: 2px;
  background: conic-gradient(from var(--ai-angle), #ff4ecd, #6e7bff, #4ecdff, #b14eff, #ff4ecd);
  -webkit-mask:
    linear-gradient(#000 0 0) content-box,
    linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask-composite: exclude;
  animation: ai-spin 4s linear infinite;
}

.ai-shimmer-button.loading::before {
  animation-duration: 1.4s;
}

@keyframes ai-spin {
  to {
    --ai-angle: 360deg;
  }
}
</style>
