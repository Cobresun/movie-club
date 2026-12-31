<template>
  <!-- Rows that survive a re-sort (a member filter, a mode switch) glide to
       their new rank; leavers drop out at once so the move starts clean. -->
  <TransitionGroup
    tag="div"
    class="space-y-3"
    move-class="transition-transform duration-slow ease-emphasized"
    leave-active-class="hidden"
  >
    <div
      v-for="(entry, index) in entries"
      :key="entry.name"
      class="bg-background/50 hover:bg-background/80 overflow-hidden rounded-lg border border-slate-700/30 px-4 py-3 transition-colors hover:border-slate-600/50"
    >
      <button
        type="button"
        :aria-expanded="expanded.has(index)"
        class="flex w-full cursor-pointer items-center gap-4 text-left"
        @click="toggle(index)"
      >
        <span class="relative h-10 w-10 shrink-0">
          <img
            v-if="entry.profileImageUrl"
            v-lazy-load
            :src="entry.profileImageUrl"
            :alt="entry.name"
            class="h-10 w-10 rounded-full object-cover"
          />
          <span
            v-else
            class="flex h-10 w-10 items-center justify-center rounded-full text-sm font-bold"
            :class="{
              'bg-amber-500/20 text-amber-400': index === 0,
              'bg-slate-400/20 text-slate-300': index === 1,
              'bg-orange-600/20 text-orange-400': index === 2,
              'bg-slate-600/20 text-slate-400': index > 2,
            }"
          >
            {{ index + 1 }}
          </span>
          <span
            v-if="entry.profileImageUrl"
            class="text-3xs absolute -right-1 -bottom-1 flex h-5 w-5 items-center justify-center rounded-full font-bold"
            :class="{
              'bg-amber-500/20 text-amber-400': index === 0,
              'bg-slate-400/20 text-slate-300': index === 1,
              'bg-orange-600/20 text-orange-400': index === 2,
              'bg-slate-600/20 text-slate-400': index > 2,
            }"
          >
            {{ index + 1 }}
          </span>
        </span>

        <span class="min-w-0 flex-1">
          <span class="flex items-center justify-between gap-2">
            <span class="truncate font-medium text-white">
              {{ entry.name }}
            </span>
            <span class="flex shrink-0 items-center gap-3">
              <span class="text-xs text-slate-400">
                {{ countLabel(entry.workCount, itemNoun) }}
              </span>
              <span
                class="min-w-10 text-right text-sm font-semibold"
                :class="{
                  'text-emerald-400': entry.averageScore >= 7.5,
                  'text-primary': entry.averageScore >= 5 && entry.averageScore < 7.5,
                  'text-rose-400': entry.averageScore < 5,
                }"
              >
                {{ entry.averageScore.toFixed(1) }}
              </span>
              <mdicon
                :name="expanded.has(index) ? 'chevron-up' : 'chevron-down'"
                size="18"
                class="text-slate-500"
              />
            </span>
          </span>

          <span class="mt-2 block h-1.5 w-full overflow-hidden rounded-full bg-slate-700/50">
            <span
              class="animate-bar-grow block h-full rounded-full transition-all duration-500"
              :class="{
                'bg-emerald-500/70': entry.averageScore >= 7.5,
                'bg-primary/70': entry.averageScore >= 5 && entry.averageScore < 7.5,
                'bg-rose-500/70': entry.averageScore < 5,
              }"
              :style="{ width: barWidth(entry.averageScore) + '%', '--i': index }"
            />
          </span>
        </span>
      </button>

      <div v-if="expanded.has(index)" class="mt-2 flex flex-wrap gap-1 pl-14">
        <span
          v-for="(work, workIndex) in entry.works"
          :key="workIndex"
          class="text-3xs inline-block max-w-40 truncate rounded bg-slate-700/40 px-1.5 py-0.5 text-slate-400"
        >
          {{ work }}
        </span>
      </div>
    </div>
  </TransitionGroup>

  <p v-if="entries.length === 0" class="py-4 text-center text-sm text-slate-500">
    {{ emptyMessage }}
  </p>
</template>

<script setup lang="ts">
import { ref } from "vue";

import { type PersonStats } from "../statsComputers";
import { countLabel } from "@/common/countLabel";

defineProps<{
  entries: PersonStats[];
  emptyMessage: string;
  /** Singular noun for the per-person count ("film", "book"). */
  itemNoun: string;
}>();

const expanded = ref(new Set<number>());

function toggle(index: number): void {
  const next = new Set(expanded.value);
  if (next.has(index)) {
    next.delete(index);
  } else {
    next.add(index);
  }
  expanded.value = next;
}

function barWidth(score: number): number {
  return (score / 10) * 100;
}
</script>
