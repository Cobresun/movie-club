<template>
  <!-- Rows that survive a mode switch glide to their new rank; leavers drop
       out at once so the move starts clean. -->
  <TransitionGroup
    tag="ol"
    class="divide-y divide-white/10"
    move-class="transition-transform duration-slow ease-emphasized"
    leave-active-class="hidden"
  >
    <li
      v-for="(entry, index) in entries"
      :key="entry.name"
      class="py-1 text-left first:pt-0 last:pb-0"
    >
      <button
        type="button"
        :aria-expanded="expanded.has(entry.name)"
        class="duration-fast ease-standard flex w-full items-center gap-3 rounded-lg px-1 py-1.5 text-left transition-colors hover:bg-white/5"
        @click="toggle(entry.name)"
      >
        <span class="w-4 shrink-0 text-center text-sm font-semibold text-slate-300">
          {{ index + 1 }}
        </span>
        <img
          v-if="hasValue(entry.profileImageUrl)"
          v-lazy-load
          :src="entry.profileImageUrl"
          :alt="entry.name"
          class="h-10 w-10 shrink-0 rounded-full object-cover"
        />
        <span class="min-w-0 flex-1">
          <span class="block truncate font-medium text-white">{{ entry.name }}</span>
          <span class="block text-xs text-slate-300">
            {{ entry.workCount }} {{ entry.workCount === 1 ? itemNoun : `${itemNoun}s` }}
          </span>
        </span>
        <span class="shrink-0 text-lg font-bold text-white tabular-nums">
          {{ entry.averageScore.toFixed(1) }}
        </span>
        <mdicon
          :name="expanded.has(entry.name) ? 'chevron-up' : 'chevron-down'"
          :size="20"
          class="shrink-0 text-slate-300"
        />
      </button>

      <ul
        v-if="expanded.has(entry.name)"
        :aria-label="`${entry.name}'s ${itemNoun}s`"
        class="space-y-0.5 pb-2 pl-8 text-sm text-slate-300"
      >
        <li v-for="work in entry.works" :key="work">{{ work }}</li>
      </ul>
    </li>
  </TransitionGroup>
</template>

<script setup lang="ts">
import { ref } from "vue";

import { hasValue } from "../../../../lib/checks/checks.js";
import { type PersonStats } from "../statsComputers";

const { entries, itemNoun = "film" } = defineProps<{
  entries: PersonStats[];
  /** Singular noun for the per-person count ("film", "book"). */
  itemNoun?: string;
}>();

const expanded = ref(new Set<string>());

function toggle(name: string): void {
  if (!expanded.value.delete(name)) expanded.value.add(name);
}
</script>
