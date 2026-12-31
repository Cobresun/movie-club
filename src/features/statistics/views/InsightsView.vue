<template>
  <div class="space-y-6 pb-6">
    <component
      :is="widget.component"
      v-for="widget in widgets"
      :key="widget.key"
      v-bind="widget.props"
    />
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { Member } from "../../../../lib/types/club";
import { ClubType } from "../../../../lib/types/generated/db";
import { STAT_WIDGETS, type StatWidgetContext } from "../statisticsWidgets";
import { type WorkStatsData } from "../types";
import { useUser } from "@/service/useUser";

const { workData, members, clubType } = defineProps<{
  workData: WorkStatsData[];
  members: Member[];
  clubType: ClubType;
}>();

// Read here rather than threaded through every parent view: the shared
// (public) statistics page renders the same widgets, and a signed-in viewer
// who happens to be a member of that club gets their own scope there too.
const currentUser = useUser();

const context = computed<StatWidgetContext>(() => ({
  workData,
  members,
  clubType,
  currentUserId: currentUser.value?.id,
}));

const widgets = computed(() =>
  STAT_WIDGETS[clubType]
    .filter((widget) => widget.visible?.(context.value) ?? true)
    .map((widget) => ({
      key: widget.key,
      component: widget.component,
      props: widget.props(context.value),
    })),
);
</script>
