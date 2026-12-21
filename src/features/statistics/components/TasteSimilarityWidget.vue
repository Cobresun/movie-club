<template>
  <WidgetShell
    v-if="hasElements(pairs)"
    title="Taste matches"
    subtitle="Whose scores line up, and whose clash"
    outer-class="w-full"
    inner-class="h-full rounded-xl bg-lowBackground p-4 sm:p-5"
  >
    <div class="space-y-5 divide-y divide-white/10 text-left">
      <section
        v-for="{ label, pair, listLabel, works } in pairs"
        :key="label"
        :aria-label="label"
        class="not-last:pb-5"
      >
        <div class="flex items-center gap-3">
          <div class="flex shrink-0 -space-x-2">
            <v-avatar :src="pair.memberA.image" :name="pair.memberA.name" :size="40" />
            <v-avatar :src="pair.memberB.image" :name="pair.memberB.name" :size="40" />
          </div>
          <div class="min-w-0 flex-1">
            <p class="text-xs text-slate-300">{{ label }}</p>
            <p class="truncate font-medium text-white">
              {{ firstName(pair.memberA.name) }} & {{ firstName(pair.memberB.name) }}
            </p>
          </div>
          <p class="shrink-0 text-right">
            <span class="block text-lg leading-tight font-bold text-white tabular-nums">
              {{ Math.round(pair.similarityPercent) }}%
            </span>
            <span class="block text-xs text-slate-300">similar</span>
          </p>
        </div>
        <p class="mt-3 text-sm text-slate-300">
          {{ pair.avgDifference.toFixed(1) }} points apart on average across
          {{ pair.sharedCount }} shared reviews
        </p>
        <h4 class="mt-3 mb-1 text-xs font-semibold text-slate-300">{{ listLabel }}</h4>
        <ul class="space-y-1 text-sm">
          <li v-for="work in works" :key="work.id" class="flex justify-between gap-3">
            <span class="truncate text-white" :title="work.title">{{ work.title }}</span>
            <span class="shrink-0 text-slate-300 tabular-nums">
              {{ work.scoreA }} vs {{ work.scoreB }}
            </span>
          </li>
        </ul>
      </section>
    </div>
  </WidgetShell>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { hasElements, isDefined } from "../../../../lib/checks/checks.js";
import { type Member } from "../../../../lib/types/club";
import { computeTasteSimilarity } from "../statsComputers";
import { type WorkStatsData } from "../types";
import VAvatar from "@/common/components/VAvatar.vue";
import WidgetShell from "@/common/components/WidgetShell.vue";
import { firstName } from "@/common/memberName";

const { workData, members } = defineProps<{
  workData: WorkStatsData[];
  members: Member[];
}>();

const pairs = computed(() => {
  const { mostSimilar, leastSimilar } = computeTasteSimilarity(workData, members);
  if (!isDefined(mostSimilar) || !isDefined(leastSimilar)) return [];
  const closest = {
    label: "Closest match",
    pair: mostSimilar,
    listLabel: "Agreed on",
    works: mostSimilar.bestAgreements,
  };
  // With one comparable pair, it is both the closest and the furthest apart.
  if (mostSimilar === leastSimilar) return [closest];
  return [
    closest,
    {
      label: "Furthest apart",
      pair: leastSimilar,
      listLabel: "Clashed over",
      works: leastSimilar.worstAgreements,
    },
  ];
});
</script>
