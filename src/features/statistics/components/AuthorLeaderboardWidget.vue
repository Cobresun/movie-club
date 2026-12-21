<template>
  <WidgetShell
    v-if="hasElements(topAuthors)"
    title="Most read authors"
    subtitle="Ranked by how often your club reviews them"
    outer-class="w-full"
    inner-class="h-full rounded-xl bg-lowBackground p-4 sm:p-5"
  >
    <PersonLeaderboard :entries="topAuthors" item-noun="book" />
  </WidgetShell>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { hasElements } from "../../../../lib/checks/checks.js";
import { computeTopAuthors } from "../statsComputers";
import { type BookData } from "../types";
import PersonLeaderboard from "./PersonLeaderboard.vue";
import WidgetShell from "@/common/components/WidgetShell.vue";

const { bookData } = defineProps<{
  bookData: BookData[];
}>();

const topAuthors = computed(() => computeTopAuthors(bookData));
</script>
