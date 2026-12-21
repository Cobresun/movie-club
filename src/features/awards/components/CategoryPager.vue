<template>
  <section :aria-label="label">
    <nav
      v-if="awards.length > 1"
      ref="tabs"
      aria-label="Categories"
      class="relative flex gap-2 overflow-x-auto px-1 py-2 sm:flex-wrap sm:justify-center"
    >
      <button
        v-for="award in awards"
        :key="award.title"
        type="button"
        class="duration-fast ease-standard flex shrink-0 items-center gap-1 rounded-full px-4 py-2 text-sm font-semibold transition active:scale-95"
        :class="
          award.title === current.title
            ? 'bg-primary text-text'
            : 'bg-lowBackground text-gray-300 hover:brightness-125'
        "
        :aria-current="award.title === current.title ? 'true' : undefined"
        @click="open(award)"
      >
        <mdicon v-if="isDone(award)" name="check" :size="16" aria-hidden="true" />
        {{ award.title }}
        <span v-if="isDone(award)" class="sr-only">(done)</span>
      </button>
    </nav>

    <h2
      ref="heading"
      tabindex="-1"
      class="mt-4 mb-1 scroll-mt-4 text-2xl font-bold wrap-break-word outline-hidden"
    >
      {{ current.title }}
    </h2>

    <slot :award="current" />

    <div
      v-if="isDone(current)"
      class="bg-lowBackground animate-fade-up sticky bottom-20 z-10 mx-auto mt-6 flex w-fit max-w-full items-center gap-3 rounded-full py-2 pr-2 pl-5 text-sm shadow-lg shadow-black/40 md:bottom-4"
    >
      <template v-if="next">
        <span class="truncate text-gray-300">
          {{ doneCount }} of {{ awards.length }}
          {{ awards.length === 1 ? "category" : "categories" }}
        </span>
        <v-btn class="min-h-10 shrink-0 rounded-full px-2" @click="open(next)">
          Next<span class="sr-only">: {{ next.title }}</span>
          <mdicon name="chevron-right" :size="20" aria-hidden="true" />
        </v-btn>
      </template>
      <slot v-else name="finished" />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";

import { type NonEmptyArray } from "../../../../lib/checks/checks.js";
import { type Award } from "../../../../lib/types/awards";

/**
 * Walks a member through the year's categories one at a time. It opens on the
 * first one they have left, and offers the next once this one is done.
 */
const {
  awards,
  isDone,
  follow = undefined,
} = defineProps<{
  label: string;
  awards: NonEmptyArray<Award>;
  isDone: (award: Award) => boolean;
  /** The title of a category to go to whenever it changes. */
  follow?: string;
}>();

defineSlots<{
  default: (props: { award: Award }) => unknown;
  /** Shown in place of the next button once every category is done. */
  finished: () => unknown;
}>();

const currentTitle = ref((awards.find((award) => !isDone(award)) ?? awards[0]).title);
const current = computed(
  () => awards.find((award) => award.title === currentTitle.value) ?? awards[0],
);

const doneCount = computed(() => awards.filter(isDone).length);

// The next unfinished category, wrapping round to any that were skipped.
const next = computed(() => {
  const index = awards.indexOf(current.value);
  return [...awards.slice(index + 1), ...awards.slice(0, index)].find((award) => !isDone(award));
});

const tabs = ref<HTMLElement>();
const centerCurrentTab = () => {
  const tab = tabs.value?.children[awards.indexOf(current.value)];
  if (!tabs.value || !(tab instanceof HTMLElement)) return;
  tabs.value.scrollLeft = tab.offsetLeft - (tabs.value.clientWidth - tab.offsetWidth) / 2;
};
onMounted(centerCurrentTab);

const heading = ref<HTMLElement>();
const open = async (award: Award) => {
  currentTitle.value = award.title;
  await nextTick();
  centerCurrentTab();
  heading.value?.focus({ preventScroll: true });
  heading.value?.scrollIntoView({ block: "nearest" });
};

watch(
  () => follow,
  async (title) => {
    const award = awards.find((candidate) => candidate.title === title);
    if (award && award !== current.value) await open(award);
  },
);
</script>
