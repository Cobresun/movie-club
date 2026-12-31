<template>
  <div class="grow text-left">
    <delete-confirmation-modal
      :show="showDeleteConfirmation"
      title="Remove from list"
      :message="`Remove ${work.title} from this list?`"
      confirm-label="Remove"
      @confirm="confirmDelete"
      @cancel="showDeleteConfirmation = false"
    />

    <WorkPosterHero
      :poster-url="posterUrl"
      :backdrop-path="backdropPath"
      :title="work.title"
      :year="displayYear"
      :is-desktop="isDesktop"
    >
      <template v-if="hasValue(metaLine)" #meta>{{ metaLine }}</template>
      <template #date>
        <span v-if="isDefined(addedByMember)" class="inline-flex items-center gap-2">
          <VAvatar :src="addedByMember.image" :name="addedByMember.name" :size="20" />
          <span>
            Added by {{ addedByMember.name }} on
            {{ formatDate(work.createdDate) }}
          </span>
        </span>
        <template v-else>Added {{ formatDate(work.createdDate) }}</template>
      </template>
    </WorkPosterHero>

    <div class="-mt-2 flex flex-wrap gap-2">
      <!-- A menu of actions, so nothing is ever selected. -->
      <Listbox
        v-if="otherLists.length > 0"
        :model-value="null"
        @update:model-value="(id: string) => emit('move-to-list', id)"
      >
        <div class="relative">
          <ListboxButton
            class="bg-lowBackground flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-gray-200 transition hover:brightness-110"
          >
            <mdicon name="swap-horizontal" size="16" />
            <span>Move to list</span>
            <mdicon name="chevron-down" size="16" />
          </ListboxButton>
          <ListboxOptions
            class="bg-background absolute top-full left-0 z-20 mt-1 max-h-64 w-56 overflow-y-auto rounded-lg border border-gray-700 py-1 shadow-lg focus:outline-hidden"
          >
            <ListboxOption
              v-for="list in otherLists"
              :key="list.id"
              v-slot="{ active }"
              :value="list.id"
              as="template"
            >
              <li
                class="cursor-pointer truncate px-4 py-2 text-sm"
                :class="{ 'bg-lowBackground': active }"
              >
                {{ list.title }}
              </li>
            </ListboxOption>
          </ListboxOptions>
        </div>
      </Listbox>
      <AddedByListbox
        v-if="members.length > 0"
        :members="members"
        :added-by-member="addedByMember"
        @change="(userId) => emit('change-added-by', userId)"
      >
        <ListboxButton
          class="bg-lowBackground flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-gray-200 transition hover:brightness-110"
        >
          <mdicon name="account-outline" size="16" />
          <span>Change who added</span>
          <mdicon name="chevron-down" size="16" />
        </ListboxButton>
      </AddedByListbox>
      <button
        type="button"
        class="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-red-400 transition hover:bg-red-500/10"
        @click="showDeleteConfirmation = true"
      >
        <mdicon name="delete-outline" size="16" />
        <span>Remove from list</span>
      </button>
    </div>

    <section v-if="hasValue(overview)" class="mt-5">
      <SectionHeader title="Synopsis" />
      <WorkDescription :key="work.id" :overview="overview" />
    </section>

    <CastList :actors="castActors" class="mt-6" />

    <section v-if="hasDetails" class="mt-6">
      <SectionHeader title="Details" />
      <div class="grid grid-cols-2 gap-x-4 gap-y-3">
        <component :is="layout.details" v-if="isDefined(layout.details)" :work="work" />
        <WorkFacts :facts="facts" />
        <component :is="layout.rating" v-if="isDefined(layout.rating)" :work="work" has-rated />
      </div>
    </section>

    <!-- Keyed off the external id, so it shows before cached metadata fills in. -->
    <WatchProviders :type="work.type" :external-id="work.externalId" class="mt-4" />

    <CommentThread :work-id="work.id" :club-slug="clubSlug" />

    <div
      class="bg-background sticky bottom-0 -mx-4 mt-6 border-t border-gray-700/60 px-4 pt-3 pb-2"
    >
      <div class="flex items-center gap-2">
        <button
          v-if="canReview && isDefined(finishedVerb)"
          type="button"
          class="bg-primary text-text flex flex-1 items-center justify-center gap-2 rounded-lg py-3 font-bold tracking-wide transition hover:brightness-110 active:scale-98"
          :aria-describedby="reviewHintId"
          @click="emit('review')"
        >
          <mdicon name="check" size="20" />
          <span>Mark as {{ finishedVerb }}</span>
        </button>
        <button
          type="button"
          class="flex items-center justify-center gap-2 rounded-lg py-3 font-bold tracking-wide transition hover:brightness-110 active:scale-98"
          :class="[
            canReview ? 'shrink-0 px-4' : 'flex-1',
            isNextWork ? 'bg-highlightBackground text-slate-900' : 'bg-lowBackground text-gray-200',
          ]"
          :aria-pressed="isNextWork"
          @click="toggleNextWork"
        >
          <mdicon :name="isNextWork ? 'pin' : 'pin-outline'" size="20" />
          <span>Up next</span>
        </button>
      </div>
      <p v-if="canReview" :id="reviewHintId" class="mt-2 text-center text-xs text-gray-400">
        Moves it to Reviews so the club can score it.
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Listbox, ListboxButton, ListboxOption, ListboxOptions } from "@headlessui/vue";
import { computed, ref, useId } from "vue";

import { hasElements, hasValue, isDefined } from "../../../../lib/checks/checks.js";
import { Member } from "../../../../lib/types/club";
import { DetailedWorkListItem } from "../../../../lib/types/lists";
import {
  clubTypeConfig,
  workBackdropPath,
  workFacts,
  workMetaLine,
  workOverview,
  workActors,
  workPosterUrl,
  workSubtitle,
} from "@/common/clubType";
import AddedByListbox from "@/common/components/AddedByListbox.vue";
import CastList from "@/common/components/CastList.vue";
import CommentThread from "@/common/components/CommentThread.vue";
import DeleteConfirmationModal from "@/common/components/DeleteConfirmationModal.vue";
import SectionHeader from "@/common/components/SectionHeader.vue";
import VAvatar from "@/common/components/VAvatar.vue";
import WatchProviders from "@/common/components/WatchProviders.vue";
import WorkDescription from "@/common/components/WorkDescription.vue";
import WorkFacts from "@/common/components/WorkFacts.vue";
import WorkPosterHero from "@/common/components/WorkPosterHero.vue";
import { WORK_DETAILS_LAYOUTS } from "@/common/workDetailsLayouts";
import { formatDate } from "@/common/workDisplay";
import { useClub } from "@/service/useClub";
import { useWorkDetails } from "@/service/useList";

const props = defineProps<{
  work: DetailedWorkListItem;
  clubSlug: string;
  isNextWork: boolean;
  isDesktop: boolean;
  canReview: boolean;
  otherLists: { id: string; title: string }[];
  members: Member[];
  addedByMember?: Member;
}>();

const emit = defineEmits<{
  (e: "review" | "set-next-work" | "clear-next-work" | "delete"): void;
  (e: "move-to-list", id: string): void;
  (e: "change-added-by", userId: string | undefined): void;
}>();

const { data: club } = useClub(() => props.clubSlug);
const finishedVerb = computed(() =>
  isDefined(club.value) ? clubTypeConfig(club.value.type).finishedVerb : undefined,
);
const reviewHintId = useId();

const showDeleteConfirmation = ref(false);

const confirmDelete = () => {
  showDeleteConfirmation.value = false;
  emit("delete");
};

const toggleNextWork = () => {
  if (props.isNextWork) {
    emit("clear-next-work");
  } else {
    emit("set-next-work");
  }
};

const layout = computed(() => WORK_DETAILS_LAYOUTS[props.work.type]);
const backdropPath = computed(() => workBackdropPath(props.work.externalData));

// Bulk list payloads carry only summary metadata; fetch the full cast and the
// overview on demand when this drawer opens (skipped for optimistic temp rows).
const { data: workDetails } = useWorkDetails(
  () => props.clubSlug,
  () => props.work.id,
);
const castActors = computed(() => workActors(workDetails.value ?? undefined));

const posterUrl = computed(() => workPosterUrl(props.work.externalData, props.work.imageUrl));

const displayYear = computed(() => workSubtitle(props.work.externalData));

// Shown under the title, so the Details section doesn't repeat it.
const metaLine = computed(() => workMetaLine(props.work.externalData));

const overview = computed(() => workOverview(workDetails.value ?? props.work.externalData));
const facts = computed(() => workFacts(workDetails.value ?? props.work.externalData));
const hasDetails = computed(
  () => hasElements(facts.value) || layout.value.hasDetails?.(props.work.externalData) === true,
);
</script>
