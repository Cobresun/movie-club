<template>
  <WidgetShell
    v-if="topNames.length > 0"
    :title="title"
    subtitle="Ranked by appearances in your club's reviews"
  >
    <PersonLeaderboard
      :entries="topNames"
      :item-noun="clubTypeConfig(clubType).noun"
      empty-message="No credits available yet."
    />
  </WidgetShell>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { type ClubType } from "../../../../lib/types/generated/db";
import { computeTopNames } from "../statsComputers";
import { type WorkStatsData } from "../types";
import PersonLeaderboard from "./PersonLeaderboard.vue";
import { clubTypeConfig } from "@/common/clubType";
import WidgetShell from "@/common/components/WidgetShell.vue";

const { works, namesOf, clubType } = defineProps<{
  works: WorkStatsData[];
  /** The people one work credits by name, e.g. its authors. */
  namesOf: (work: WorkStatsData) => readonly string[];
  /** The widget's heading, e.g. "Most Read Authors". */
  title: string;
  clubType: ClubType;
}>();

const topNames = computed(() => computeTopNames(works, namesOf));
</script>
