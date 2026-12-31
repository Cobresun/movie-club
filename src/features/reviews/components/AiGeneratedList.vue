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
        <AiShimmerButton disabled>Generate {{ what }}</AiShimmerButton>
      </div>

      <div v-else-if="isError" key="error" class="flex flex-col gap-2">
        <p class="text-sm text-red-400">Couldn't generate {{ noun }}. Please try again.</p>
        <AiShimmerButton :loading="isFetching" @click="emit('generate')">Try again</AiShimmerButton>
      </div>

      <AiShimmerButton
        v-else
        key="idle"
        class="w-full"
        :loading="isFetching"
        :disabled="isFetching"
        @click="emit('generate')"
      >
        {{ isFetching ? `Generating ${noun}…` : `Generate ${what}` }}
      </AiShimmerButton>
    </Transition>
  </div>
</template>

<script setup lang="ts" generic="T">
import { hasElements, isDefined } from "../../../../lib/checks/checks.js";
import AiShimmerButton from "./AiShimmerButton.vue";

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
.fade-enter-active,
.fade-leave-active {
  transition: opacity var(--motion-base) var(--ease-standard);
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
