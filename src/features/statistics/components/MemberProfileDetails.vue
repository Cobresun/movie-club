<template>
  <div class="bg-background/50 mt-1 mb-2 space-y-5 rounded-lg p-4 text-left">
    <div class="grid grid-cols-1 gap-3 lg:grid-cols-3 lg:gap-4">
      <dl
        v-for="group in factGroups"
        :key="group[0].label"
        class="grid grid-cols-2 gap-x-4 gap-y-3 lg:grid-cols-1"
      >
        <div v-for="fact in group" :key="fact.label" class="min-w-0">
          <dt class="text-xs text-slate-300">{{ fact.label }}</dt>
          <dd class="flex items-baseline gap-1.5 text-sm">
            <span class="truncate font-medium text-white" :title="fact.name">{{ fact.name }}</span>
            <span class="shrink-0 text-slate-300 tabular-nums">{{ fact.value }}</span>
          </dd>
        </div>
      </dl>
    </div>

    <div v-if="hasElements(outlierLists)" class="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <section v-for="list in outlierLists" :key="list.title">
        <h4 class="text-sm font-semibold text-white">{{ list.title }}</h4>
        <p class="mb-2 text-xs text-slate-300">{{ list.subtitle }}</p>
        <ul class="space-y-2" :aria-label="list.title">
          <li v-for="work in list.works" :key="work.id">
            <WorkRow :title="work.title" :image-url="work.imageUrl">
              Gave it {{ work.memberScore.toFixed(1) }} · club {{ work.clubAverage.toFixed(1) }}
              <template #value><SignedScore :value="work.difference" /></template>
            </WorkRow>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { hasElements, isDefined } from "../../../../lib/checks/checks.js";
import { type MemberProfile } from "../memberProfiles";
import { type CategoryStats, type MemberPairSimilarity, type MemberPick } from "../types";
import SignedScore from "./SignedScore.vue";
import WorkRow from "./WorkRow.vue";

const { profile, categoryNoun = "" } = defineProps<{
  profile: MemberProfile;
  /** Names the category facts; clubs without categories have none to show. */
  categoryNoun?: string;
}>();

interface Fact {
  label: string;
  name: string;
  value: string;
}

const pickFact = (label: string, pick: MemberPick): Fact => ({
  label,
  name: pick.title,
  value: pick.value.toFixed(1),
});
const categoryFact = (label: string, stats: CategoryStats): Fact => ({
  label: `${label} ${categoryNoun}`,
  name: stats.category,
  value: stats.averageScore.toFixed(1),
});
const matchFact = (label: string, pair: MemberPairSimilarity): Fact => ({
  label,
  name: pair.memberB.name,
  value: `${Math.round(pair.similarityPercent)}%`,
});

/** Each group is a pair of opposites; one without data drops out. */
const factGroups = computed(() => {
  const { picks, favoriteCategory, leastFavoriteCategory, closest, furthest } = profile;
  return [
    [
      isDefined(picks) ? pickFact("Best pick", picks.best) : undefined,
      isDefined(picks) && picks.pickCount > 1 ? pickFact("Worst pick", picks.worst) : undefined,
    ],
    [
      isDefined(favoriteCategory) ? categoryFact("Favorite", favoriteCategory) : undefined,
      isDefined(leastFavoriteCategory)
        ? categoryFact("Least favorite", leastFavoriteCategory)
        : undefined,
    ],
    [
      isDefined(closest) ? matchFact("Scores most like", closest) : undefined,
      isDefined(furthest) ? matchFact("Scores least like", furthest) : undefined,
    ],
  ]
    .map((group) => group.filter(isDefined))
    .filter(hasElements);
});

const outlierLists = computed(() =>
  [
    {
      title: "Guilty pleasures",
      subtitle: "The only one 2+ points above the club",
      works: profile.guiltyPleasures,
    },
    {
      title: "Curmudgeon moments",
      subtitle: "The only one 2+ points below the club",
      works: profile.curmudgeonMoments,
    },
  ].filter(({ works }) => hasElements(works)),
);
</script>
