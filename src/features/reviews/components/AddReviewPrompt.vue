<template>
  <v-modal size="lg" label="Add review" @close="emit('close')">
    <WorkSearchSkeleton v-if="listsLoading" />
    <WorkSearchPrompt
      v-else
      :club-type="clubType"
      default-list-title="From your lists"
      :default-list="combinedListSearchIndex"
      @close="emit('close')"
      @select-from-default="selectFromDefault"
      @select-from-search="selectFromSearch"
    />
  </v-modal>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { hasValue } from "../../../../lib/checks/checks";
import { type ClubType } from "../../../../lib/types/generated/db";
import WorkSearchPrompt from "../../../common/components/WorkSearchPrompt.vue";
import WorkSearchSkeleton from "../../../common/components/WorkSearchSkeleton.vue";
import { workSubtitle, workTypeForClub } from "@/common/clubType";
import { useClubSlug, useReviewsListId } from "@/service/useClub";
import { useAddToReviewsList, useAllUserListItems, useQueueReview } from "@/service/useList";
import { WorkSearchResult } from "@/service/useMediaSearch";

const { clubType } = defineProps<{ clubType: ClubType }>();

const emit = defineEmits<{
  (e: "close"): void;
}>();

const clubId = useClubSlug();
const { data: listItems, isPending: listsLoading } = useAllUserListItems(clubId);
const reviewsListId = useReviewsListId(clubId);

const combinedListSearchIndex = computed<WorkSearchResult[]>(
  () =>
    listItems.value?.map((item) => ({
      externalId: item.externalId ?? "",
      title: item.title,
      subtitle: workSubtitle(item.externalData),
      imageUrl: item.imageUrl,
    })) ?? [],
);

const { mutate: queueReview } = useQueueReview(clubId);
const { mutate: addFromSearch } = useAddToReviewsList(clubId);

// Both writes put the work on the reviews page optimistically, so the prompt
// closes on the pick rather than on the round trip.
const selectFromDefault = (work: WorkSearchResult) => {
  const sourceItem = listItems.value?.find((item) => item.externalId === work.externalId);
  if (!sourceItem || !hasValue(reviewsListId.value)) return;
  queueReview({
    workId: sourceItem.id,
    sourceListId: sourceItem.sourceListId,
    reviewsListId: reviewsListId.value,
  });
  emit("close");
};

const selectFromSearch = (work: WorkSearchResult) => {
  if (!hasValue(reviewsListId.value)) return;
  addFromSearch({
    insertDto: {
      type: workTypeForClub(clubType),
      title: work.title,
      externalId: work.externalId,
      imageUrl: work.imageUrl,
    },
    reviewsListId: reviewsListId.value,
  });
  emit("close");
};
</script>
