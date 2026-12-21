<template>
  <div class="mx-auto w-11/12 max-w-6xl space-y-10 pb-10">
    <section
      v-for="section in sections"
      :key="section.key"
      :aria-labelledby="hasValue(section.title) ? `statistics-${section.key}` : undefined"
    >
      <h2
        v-if="hasValue(section.title)"
        :id="`statistics-${section.key}`"
        class="mb-4 text-left text-xl font-bold text-white"
      >
        {{ section.title }}
      </h2>
      <!-- Widgets pair up on desktop and grow, so one whose neighbor has no
           data to show fills the row. -->
      <div class="flex flex-wrap gap-4">
        <component
          :is="widget.component"
          v-for="widget in section.widgets"
          :key="widget.key"
          v-bind="widget.props"
          class="min-w-0 grow basis-full"
          :class="widget.wide ? '' : 'lg:basis-2/5'"
        />
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { hasValue } from "../../../../lib/checks/checks.js";
import { Member } from "../../../../lib/types/club";
import { ClubType } from "../../../../lib/types/generated/db";
import { STAT_SECTIONS, type StatWidgetContext } from "../statisticsWidgets";
import { isBookStats, isMovieStats, type HistogramData, type WorkStatsData } from "../types";
import { useUser } from "@/service/useUser";

const { workData, members, histogramData, clubType } = defineProps<{
  workData: WorkStatsData[];
  members: Member[];
  histogramData: HistogramData[];
  clubType: ClubType;
}>();

// Read here rather than threaded through every parent view: the shared
// (public) statistics page renders the same widgets, and a signed-in viewer
// who happens to be a member of that club gets their own scope there too.
const currentUser = useUser();

// Media-specific widgets read metadata off the narrowed slice: TMDB scores for
// movies, authors for books. Which widgets appear, in what order and under
// which heading, is driven by the per-club-type STAT_SECTIONS registry.
const context = computed<StatWidgetContext>(() => ({
  workData,
  movieData: workData.filter(isMovieStats),
  bookData: workData.filter(isBookStats),
  members,
  histogramData,
  clubType,
  currentUserId: currentUser.value?.id,
}));

const sections = computed(() =>
  STAT_SECTIONS[clubType]
    .filter((section) => section.visible?.(context.value) ?? true)
    .map(({ key, title, widgets }) => ({
      key,
      title,
      widgets: widgets
        .filter((widget) => widget.visible?.(context.value) ?? true)
        .map((widget) => ({
          key: widget.key,
          component: widget.component,
          props: widget.props(context.value),
          wide: widget.wide ?? false,
        })),
    })),
);
</script>
