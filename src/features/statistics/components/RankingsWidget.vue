<template>
  <WidgetShell
    :title="`Ranked ${clubTypeStats(clubType).pluralNoun.toLowerCase()}`"
    :subtitle="SUBTITLES[mode]"
    outer-class="w-full"
    inner-class="h-full rounded-xl bg-lowBackground p-4 sm:p-5"
  >
    <template #controls>
      <SegmentedToggle v-model="mode" :options="modeOptions" />
    </template>

    <ol class="divide-y divide-white/10">
      <li v-for="work in rankings[mode]" :key="work.id" class="py-2.5 first:pt-0 last:pb-0">
        <WorkRow :title="work.title" :image-url="work.imageUrl">
          <span class="flex flex-wrap gap-x-2.5">
            <span v-for="{ memberId, name, score } in work.scores" :key="memberId">
              {{ firstName(name) }} <span class="font-semibold text-white">{{ score }}</span>
            </span>
          </span>
          <template #value>{{ headline(work) }}</template>
        </WorkRow>
      </li>
    </ol>
  </WidgetShell>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { hasElements, isDefined } from "../../../../lib/checks/checks.js";
import { type Member } from "../../../../lib/types/club";
import { type ClubType } from "../../../../lib/types/generated/db";
import { type ModeOption, useAvailableMode } from "../composables/useAvailableMode";
import { computeWorkRankings } from "../statsComputers";
import { type RankedWork, type WorkRankings, type WorkStatsData } from "../types";
import SegmentedToggle from "./SegmentedToggle.vue";
import WorkRow from "./WorkRow.vue";
import { clubTypeStats } from "@/common/clubType";
import WidgetShell from "@/common/components/WidgetShell.vue";
import { firstName } from "@/common/memberName";

type Mode = keyof WorkRankings;

const MODE_OPTIONS: ModeOption<Mode>[] = [
  { value: "highest", label: "Highest" },
  { value: "lowest", label: "Lowest" },
  { value: "divisive", label: "Divisive" },
];

const SUBTITLES: Record<Mode, string> = {
  highest: "The club's best averages",
  lowest: "The club's worst averages",
  divisive: "The widest spread around the average",
};

const { workData, members, clubType } = defineProps<{
  workData: WorkStatsData[];
  members: Member[];
  clubType: ClubType;
}>();

const rankings = computed(() => computeWorkRankings(workData, members));

const modeOptions = computed(() =>
  MODE_OPTIONS.filter(({ value }) => hasElements(rankings.value[value])),
);

const mode = useAvailableMode(modeOptions, "highest");

/** The figure the open tab ranks by. */
const headline = ({ average, spread }: RankedWork) =>
  mode.value === "divisive" && isDefined(spread) ? `±${spread.toFixed(1)}` : average.toFixed(1);
</script>
