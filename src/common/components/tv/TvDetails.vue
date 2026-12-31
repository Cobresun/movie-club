<template>
  <div v-if="hasValue(tv?.airDate)">
    <span class="block text-xs font-medium tracking-wide text-gray-500 uppercase">{{
      tv.level === "episode" ? "Aired" : "First aired"
    }}</span>
    <span class="text-sm text-gray-200">{{ formatDate(tv.airDate) }}</span>
  </div>
  <div v-if="hasElements(tv?.creators)">
    <span class="block text-xs font-medium tracking-wide text-gray-500 uppercase">{{
      tv.creators.length > 1 ? "Creators" : "Creator"
    }}</span>
    <span class="text-sm text-gray-200">{{ listLabel(tv.creators) }}</span>
  </div>
  <div v-if="hasElements(tv?.networks)">
    <span class="block text-xs font-medium tracking-wide text-gray-500 uppercase">{{
      tv.networks.length > 1 ? "Networks" : "Network"
    }}</span>
    <span class="text-sm text-gray-200">{{ listLabel(tv.networks) }}</span>
  </div>
  <div v-if="hasValue(tv?.status)">
    <span class="block text-xs font-medium tracking-wide text-gray-500 uppercase">Status</span>
    <span class="text-sm text-gray-200">{{ tv.status }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { hasElements, hasValue } from "@/../lib/checks/checks";
import { type DetailedWorkListItem } from "@/../lib/types/lists";
import { asTv } from "@/common/clubType/tv/data";
import { listLabel } from "@/common/listLabel";
import { formatDate } from "@/common/workDisplay";

const { work } = defineProps<{ work: DetailedWorkListItem }>();

const tv = computed(() => asTv(work.externalData));
</script>
