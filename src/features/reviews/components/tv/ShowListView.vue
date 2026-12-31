<template>
  <div class="mx-auto flex w-full max-w-5xl flex-col gap-3 md:px-6">
    <div v-if="shows.length === 0 && pending.length === 0" class="text-gray-400">
      No shows match the current filters.
    </div>

    <PendingShowRow
      v-for="review in pending"
      :key="`pending-${review.externalId ?? review.id}`"
      :review="review"
      @pending="awaitShow"
    />
    <ShowRow
      v-for="show in shows"
      :key="show.showId"
      ref="rows"
      :show="show"
      :open="isOpen(show.showId)"
      :just-added="awaitedShowIds.has(show.showId)"
      :members="members"
      :delete-review="deleteReview"
      :revealed-work-ids="revealedWorkIds"
      :has-rated="hasRated"
      :current-user-id="currentUserId"
      @toggle="toggle(show.showId)"
      @toggle-reveal="emit('toggle-reveal', $event)"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef } from "vue";

import { isDefined } from "../../../../../lib/checks/checks.js";
import { DetailedReviewListItem } from "../../../../../lib/types/lists";
import { buildShowTree, isPendingShow, lastScoredShow } from "../../tv/reviewTree";
import PendingShowRow from "./PendingShowRow.vue";
import ShowRow from "./ShowRow.vue";
import { Member } from "@/../lib/types/club";

const props = defineProps<{
  reviews: DetailedReviewListItem[];
  deleteReview: (workId: string) => void;
  members: Member[];
  revealedWorkIds: Set<string>;
  hasRated: (workId: string) => boolean;
  currentUserId?: string;
}>();

const emit = defineEmits<{
  (e: "toggle-reveal", workId: string): void;
}>();

const pending = computed(() => props.reviews.filter(isPendingShow));
const shows = computed(() => buildShowTree(props.reviews));

// A visit opens on the show the club scored most recently, on the season the
// club is in — or, before anyone has scored, on the newest show.
const initial = lastScoredShow(shows.value) ?? shows.value.at(0);
const initialShowId = initial?.showId;
/** Shows the reader has opened or closed; the rest are as they started. */
const toggledShows = ref<ReadonlyMap<string, boolean>>(new Map());
/** Shows seen while they were still on their way onto the list. */
const awaitedShowIds = ref<ReadonlySet<string>>(new Set());

// A show that was pending opens, glowing, the moment it lands — ready to
// score — taking the placeholder's place at the top of the list.
const isOpen = (showId: string) =>
  toggledShows.value.get(showId) ?? (awaitedShowIds.value.has(showId) || showId === initialShowId);

const setOpen = (showId: string, open: boolean) => {
  toggledShows.value = new Map([...toggledShows.value, [showId, open]]);
};

const toggle = (showId: string) => setOpen(showId, !isOpen(showId));

const awaitShow = (showId: string) => {
  awaitedShowIds.value = new Set([...awaitedShowIds.value, showId]);
  toggledShows.value = new Map([...toggledShows.value].filter(([id]) => id !== showId));
};

const rows = useTemplateRef<InstanceType<typeof ShowRow>[]>("rows");

/** Opens a show's card and its details, where the show is scored — the way
 * the gallery opens a movie it has just started reviewing. */
const openReview = (workId: string) => {
  const show = shows.value.find((candidate) => candidate.workId === workId);
  if (!isDefined(show)) return;
  setOpen(show.showId, true);
  rows.value?.find((row) => row.workId === workId)?.openDetails();
};

defineExpose({ openReview });
</script>
