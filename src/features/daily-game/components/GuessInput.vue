<template>
  <div class="relative flex flex-col gap-1.5 text-left">
    <label :for="inputId" class="text-compact font-medium text-white/60">Guess a {{ noun }}</label>
    <div class="flex gap-2">
      <div
        ref="field"
        class="bg-lowBackground focus-within:ring-primary rounded-field flex min-w-0 grow items-center ring-1 ring-white/12 ring-inset focus-within:ring-2"
      >
        <mdicon name="magnify" :size="21" class="ml-3 text-white/40" aria-hidden="true" />
        <input
          :id="inputId"
          v-model="query"
          type="text"
          role="combobox"
          autocomplete="off"
          placeholder="Start typing a title"
          aria-autocomplete="list"
          :aria-expanded="isOpen"
          :aria-controls="listId"
          :aria-activedescendant="isOpen ? optionId(activeIndex) : undefined"
          class="text-md min-h-12.5 min-w-0 grow bg-transparent px-3 text-white placeholder-white/35 focus:outline-hidden"
          @input="onType"
          @focus="open = true"
          @blur="open = false"
          @keydown.down.prevent="move(1)"
          @keydown.up.prevent="move(-1)"
          @keydown.enter.prevent="onEnter"
          @keydown.esc="open = false"
        />
      </div>
      <!-- Sits beside the field, e.g. the hint button. -->
      <slot />
    </div>
    <transition
      enter-active-class="transition duration-fast ease-standard"
      enter-from-class="-translate-y-1 opacity-0"
    >
      <ul
        v-show="isOpen"
        :id="listId"
        role="listbox"
        :aria-label="`Matching ${noun}s`"
        class="bg-secondary rounded-field absolute inset-x-0 top-full z-10 mt-1 overflow-hidden shadow-lg ring-1 ring-white/12"
      >
        <!-- mousedown is prevented so the input keeps focus (and the list stays open) until the click lands. -->
        <li
          v-for="(work, index) in matches"
          :id="optionId(index)"
          :key="work.id"
          role="option"
          :aria-selected="index === activeIndex"
          class="flex cursor-pointer items-center gap-3 px-3.5 py-1.5"
          :class="{ 'bg-primary/40': index === activeIndex }"
          @mousedown.prevent
          @click="pick(index)"
          @mouseenter="activeIndex = index"
        >
          <img
            v-if="hasValue(work.imageUrl)"
            :src="work.imageUrl"
            alt=""
            class="bg-background/40 h-9 w-6 shrink-0 rounded-xs object-cover"
          />
          <span>
            {{ work.title }}
            <span v-if="isDefined(work.year)" class="text-white/60">({{ work.year }})</span>
          </span>
        </li>
      </ul>
    </transition>
    <p v-if="query.trim().length > 1 && !hasElements(matches)" class="text-sm text-white/60">
      No {{ noun }} in this game matches “{{ query.trim() }}”.
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useId, useTemplateRef } from "vue";

import { hasElements, hasValue, isDefined } from "@/../lib/checks/checks";
import { type DailyGameWork } from "@/../lib/types/dailyGame";
import { searchPool } from "@/features/daily-game/game";

const { pool, noun } = defineProps<{ pool: readonly DailyGameWork[]; noun: string }>();

const emit = defineEmits<{
  (e: "pick", work: DailyGameWork): void;
}>();

const inputId = useId();
const listId = useId();
const optionId = (index: number) => `${listId}-option-${index}`;

const field = useTemplateRef<HTMLDivElement>("field");

const query = ref("");
const activeIndex = ref(0);
const open = ref(false);

const matches = computed(() => searchPool(query.value, pool));
const isOpen = computed(() => open.value && hasElements(matches.value));

const onType = () => {
  activeIndex.value = 0;
  open.value = true;
};

const move = (step: number) => {
  if (!hasElements(matches.value)) return;
  open.value = true;
  const count = matches.value.length;
  activeIndex.value = (activeIndex.value + step + count) % count;
};

const pick = (index: number) => {
  const work = matches.value.at(index);
  if (!isDefined(work)) return;
  emit("pick", work);
  query.value = "";
};

const onEnter = () => {
  if (isOpen.value) pick(activeIndex.value);
};

// Imperative classList so a second shake while the first is still running
// restarts it: remove, force a reflow, re-add.
const shake = () => {
  const el = field.value;
  if (!isDefined(el)) return;
  el.classList.remove("field-shake");
  void el.offsetWidth;
  el.classList.add("field-shake");
};

defineExpose({ shake });
</script>

<style scoped>
.field-shake {
  animation: field-shake var(--motion-slow) var(--ease-standard);
}

@keyframes field-shake {
  20%,
  60% {
    transform: translateX(-0.4rem);
  }
  40%,
  80% {
    transform: translateX(0.4rem);
  }
}
</style>
