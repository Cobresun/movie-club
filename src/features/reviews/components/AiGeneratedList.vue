<template>
  <div class="mt-6 w-full text-left">
    <Transition name="fade" mode="out-in">
      <div v-if="hasElements(items)" key="loaded" class="bg-lowBackground rounded-xl p-4">
        <div class="mb-3 flex items-center gap-2 text-sm text-gray-300">
          <mdicon name="creation" size="18" class="text-purple-300" />
          <span class="font-semibold">{{ title }}</span>
        </div>
        <ol class="flex flex-col gap-2 transition-opacity" :class="{ 'opacity-50': isFetching }">
          <slot :items="items" />
        </ol>
        <p v-if="isError" class="mt-3 text-xs text-red-400">
          Couldn't regenerate. Showing the previous {{ noun }}.
        </p>
        <div class="mt-3 flex justify-end">
          <button
            class="flex items-center gap-1.5 text-xs text-gray-400 underline-offset-2 hover:text-gray-200 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
            :disabled="isFetching"
            @click="emit('generate')"
          >
            <mdicon v-if="isFetching" name="loading" size="14" class="animate-spin" />
            <span>{{ isFetching ? "Regenerating…" : "Regenerate" }}</span>
          </button>
        </div>
      </div>

      <!-- A defined-but-empty result means the request succeeded but the model
           didn't recognize the work; `items` is undefined until a fetch completes. -->
      <div v-else-if="isDefined(items)" key="unrecognized" class="flex flex-col gap-2">
        <p class="text-sm text-red-400">
          We couldn't recognize this {{ mediaNoun }}, so we couldn't generate {{ what }} for it.
        </p>
        <button
          class="ai-shimmer-button flex items-center justify-center gap-2 rounded-lg py-3 text-sm font-semibold text-white"
          disabled
        >
          <mdicon name="creation" />
          <span>Generate {{ what }}</span>
        </button>
      </div>

      <div v-else-if="isError" key="error" class="flex flex-col gap-2">
        <p class="text-sm text-red-400">Couldn't generate {{ noun }}. Please try again.</p>
        <button
          class="ai-shimmer-button flex items-center justify-center gap-2 rounded-lg py-3 text-sm font-semibold text-white"
          :class="{ loading: isFetching }"
          @click="emit('generate')"
        >
          <mdicon name="creation" />
          <span>Try again</span>
        </button>
      </div>

      <button
        v-else
        key="idle"
        class="ai-shimmer-button flex w-full items-center justify-center gap-2 rounded-lg py-3 text-sm font-semibold text-white"
        :class="{ loading: isFetching }"
        :disabled="isFetching"
        @click="emit('generate')"
      >
        <mdicon name="creation" />
        <span>{{ isFetching ? `Generating ${noun}…` : `Generate ${what}` }}</span>
      </button>
    </Transition>
  </div>
</template>

<script setup lang="ts" generic="T">
import { hasElements, isDefined } from "../../../../lib/checks/checks.js";

defineProps<{
  /** Undefined until the first fetch completes; empty when the work wasn't recognized. */
  items: readonly T[] | undefined;
  isFetching: boolean;
  isError: boolean;
  /** The panel heading: "Discussion questions". */
  title: string;
  /** What the button generates: "discussion questions". */
  what: string;
  /** The short plural used in status messages: "questions". */
  noun: string;
  /** Singular media noun from the club-type registry ("movie", "book"). */
  mediaNoun: string;
}>();

defineSlots<{
  default: (props: { items: readonly T[] }) => unknown;
}>();

const emit = defineEmits<{ generate: [] }>();
</script>

<style scoped>
@property --ai-angle {
  syntax: "<angle>";
  initial-value: 0deg;
  inherits: false;
}

.ai-shimmer-button {
  position: relative;
  background: #222831; /* theme background */
  z-index: 0;
  isolation: isolate;
  transition: filter var(--motion-base) var(--ease-standard);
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

.ai-shimmer-button:hover:not(:disabled) {
  filter: brightness(1.15);
}

.ai-shimmer-button:disabled {
  cursor: not-allowed;
}

@keyframes ai-spin {
  to {
    --ai-angle: 360deg;
  }
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity var(--motion-base) var(--ease-standard);
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
