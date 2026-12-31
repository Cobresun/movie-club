<template>
  <div class="relative grow text-left">
    <delete-confirmation-modal
      :show="showDeleteConfirmation"
      title="Delete Review"
      message="This removes the whole review for the club — the work and everyone's scores — and cannot be undone. To drop just your own score, use Remove my score in the score panel."
      @confirm="confirmDelete"
      @cancel="cancelDelete"
    />

    <!-- One layout for both breakpoints: the desktop side drawer is roughly
         phone-width, so only the hero scale and the score-entry footer differ. -->
    <WorkPosterHero
      :poster-url="posterUrl"
      :backdrop-path="backdropPath"
      :title="displayTitle"
      :year="displayYear"
      :is-desktop="isDesktop"
    >
      <template v-if="hasValue(metaLine)" #meta>{{ metaLine }}</template>
      <template v-if="isListed" #date>
        <AddedByListbox
          v-if="canChangeAddedBy"
          class="mb-1"
          :members="members"
          :added-by-member="addedByMember"
          @change="onAddedByChange"
        >
          <ListboxButton
            aria-label="Change who added"
            class="hover:text-primary inline-flex items-center gap-2 hover:underline"
          >
            <template v-if="isDefined(addedByMember)">
              <VAvatar :src="addedByMember.image" :name="addedByMember.name" :size="20" />
              <span>Added by {{ addedByMember.name }}</span>
            </template>
            <span v-else>Set who added</span>
            <mdicon name="pencil" size="14" class="text-current" />
          </ListboxButton>
        </AddedByListbox>
        <template v-if="hasValue(work.parentId)">
          Reviewed {{ formatDate(work.createdDate) }}
        </template>
        <template v-else-if="!isEditingDate">
          <button
            type="button"
            :aria-label="`Reviewed ${formatDate(work.createdDate)}. Change it`"
            class="hover:text-primary inline-flex items-center gap-1 hover:underline"
            @click="openDateEditor"
          >
            Reviewed {{ formatDate(work.createdDate) }}
            <mdicon name="pencil" size="14" class="text-current" />
          </button>
        </template>
        <template v-else>
          <div class="flex items-center gap-1.5">
            <input
              v-model="editedDate"
              type="date"
              aria-label="Date reviewed"
              class="bg-background rounded border border-gray-600 px-1.5 py-0.5 text-xs text-white"
              @keypress.enter="saveDateChange"
            />
            <button
              class="bg-primary rounded px-1.5 py-0.5 text-xs whitespace-nowrap text-white"
              @click="saveDateChange"
            >
              Save
            </button>
            <button
              class="rounded bg-gray-600 px-1.5 py-0.5 text-xs whitespace-nowrap text-white"
              @click="cancelDateEdit"
            >
              Cancel
            </button>
          </div>
        </template>
      </template>
    </WorkPosterHero>

    <!-- Club scores: the drawer's centerpiece, so it leads -->
    <section class="mt-5">
      <SectionHeader title="Club scores" />

      <div
        :inert="!showRevealPill"
        :aria-hidden="!showRevealPill || undefined"
        class="duration-slow ease-standard overflow-hidden transition-all"
        :class="showRevealPill ? 'mb-3 max-h-16 opacity-100' : 'mb-0 max-h-0 opacity-0'"
      >
        <div class="flex justify-center">
          <button
            class="bg-lowBackground flex items-center gap-2 rounded-full px-4 py-1.5 text-sm text-gray-300 transition hover:brightness-110"
            @click="toggleReveal(work.id)"
          >
            <mdicon name="eye-outline" size="16" />
            <span>Reveal club scores</span>
          </button>
        </div>
      </div>

      <div class="grid grid-cols-2 gap-3">
        <div
          v-for="(entry, index) in scoreEntries"
          :key="entry.id"
          class="flex items-center gap-2.5 rounded-xl px-3 py-2.5"
          :class="[
            isDefined(entry.memberId)
              ? 'bg-lowBackground'
              : 'bg-primary/10 ring-primary/25 col-span-2 ring-1',
            { 'score-just-saved relative z-10': isJustSavedEntry(entry) },
          ]"
        >
          <div class="min-w-0 flex-1">
            <ScoreLabel :entry="entry" show-name />
          </div>
          <!-- Revealed scores un-blur one after another rather than all at
               once, settling from a slight shrink as they come into focus. -->
          <div
            class="ease-emphasized transition-filter-transform shrink-0 text-base font-semibold duration-500"
            :class="[
              isDefined(entry.memberId) ? '' : 'text-primary text-lg font-bold',
              isScoreBlurred(entry, currentUserId, isRevealed)
                ? 'scale-90 blur'
                : 'scale-100 blur-none',
            ]"
            :style="{ transitionDelay: `${index * 80}ms` }"
            :aria-hidden="isScoreBlurred(entry, currentUserId, isRevealed) || undefined"
          >
            {{ entry.value }}
          </div>
        </div>
      </div>
      <p v-if="scoreEntries.length === 0" class="text-sm text-gray-500">
        No scores yet — be the first to rate it.
      </p>
    </section>

    <!-- Spotlight fact: sits between the verdict (scores) and the reference
         material (synopsis/details). Hidden behind the same reveal as the
         scores, since "your club's lowest-rated…" gives them away. Computed
         off the opening frame (see factReady), so it fades in after the drawer
         has painted. -->
    <Transition
      enter-active-class="transition duration-slow ease-standard"
      enter-from-class="-translate-y-1 opacity-0"
    >
      <ReviewFactCard v-if="isDefined(reviewFact)" :fact="reviewFact" class="mt-4" />
    </Transition>

    <!-- Synopsis -->
    <section v-if="hasValue(overview)" class="mt-6">
      <SectionHeader title="Synopsis" />
      <WorkDescription :key="work.id" :overview="overview" />
    </section>

    <CastList v-if="hasElements(castActors)" :actors="castActors" class="mt-6" />

    <!-- Details: factual metadata, external ratings and links -->
    <section v-if="hasDetails" class="mt-6">
      <SectionHeader title="Details" />
      <div class="grid grid-cols-2 gap-x-4 gap-y-3">
        <component :is="layout.details" v-if="isDefined(layout.details)" :work="work" />
        <WorkFacts :facts="facts" />
        <component
          :is="layout.rating"
          v-if="isDefined(layout.rating)"
          :work="work"
          :has-rated="hasRated(work.id)"
        />
      </div>

      <component :is="layout.links" v-if="isDefined(layout.links)" :work="work" class="mt-4" />

      <WatchProviders :type="work.type" :external-id="work.externalId" class="mt-4" />
    </section>

    <CommentThread v-if="isListed" :work-id="work.id" :club-slug="clubId" />

    <DiscussionQuestions
      v-if="isListed"
      :club-slug="clubId"
      :work-id="work.id"
      :media-noun="mediaNoun"
    />

    <FunFacts
      v-if="isListed && isFunFactsEnabled"
      :club-slug="clubId"
      :work-id="work.id"
      :media-noun="mediaNoun"
    />

    <!-- Delete is deliberately tucked at the end of the content: it's a rare,
         destructive action and doesn't warrant sticky-footer prominence. -->
    <button
      v-if="isListed"
      type="button"
      class="mx-auto mt-8 flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm text-red-400/80 transition hover:bg-red-500/10 hover:text-red-400"
      @click="showDeleteConfirmation = true"
    >
      <mdicon name="delete" size="16" />
      <span>Delete review</span>
    </button>

    <!-- Sticky score footer: the drawer's primary action, always one tap away.
         On desktop the entry panel grows out of this footer (ScoreEntryDock);
         on mobile the CTA opens score entry in its own overlay. -->
    <div
      v-if="isDefined(currentUserId)"
      class="bg-background sticky bottom-0 -mx-4 mt-4 border-t border-gray-700/60 px-4 pt-3 pb-2"
    >
      <ScoreEntryDock
        v-if="isDesktop"
        :target="work"
        :score="myReview?.score"
        :review-id="myReviewId"
        :save-score="saveScore"
        @saved="onScoreSaved"
      >
        <!-- Share graduates to a primary action beside "Edit score" once the
             user has a score to share. It lives in the dock's CTA row so it
             collapses in step when the score panel expands. -->
        <template v-if="canShare" #secondary-action>
          <v-btn type="button" class="shrink-0 rounded-lg! px-2 py-2" @click="shareReview(work)">
            <mdicon name="share" size="20" />
            <span class="ml-2">Share</span>
          </v-btn>
        </template>
      </ScoreEntryDock>
      <div v-else class="flex items-center gap-2">
        <!-- Secondary (muted) once Share sits beside it as the primary action;
             still primary while it is the only one. -->
        <button
          type="button"
          class="flex flex-1 items-center justify-center gap-2 rounded-lg py-3 font-bold tracking-wide transition hover:brightness-110 active:scale-98"
          :class="canShare ? 'bg-lowBackground text-gray-200' : 'bg-primary text-text'"
          @click="showScoreEntry = true"
        >
          <mdicon :name="isDefined(myReview) ? 'pencil' : 'star'" size="20" />
          <span>{{ isDefined(myReview) ? "Edit score" : `Rate this ${mediaNoun}` }}</span>
        </button>
        <v-btn
          v-if="canShare"
          type="button"
          class="shrink-0 rounded-lg! px-2 py-2"
          @click="shareReview(work)"
        >
          <mdicon name="share" size="20" />
          <span class="ml-2">Share</span>
        </v-btn>
      </div>
    </div>

    <ScoreEntryModal
      v-if="showScoreEntry"
      :key="work.id"
      :target="work"
      :score="myReview?.score"
      :review-id="myReviewId"
      :save-score="saveScore"
      @close="showScoreEntry = false"
      @saved="onScoreSaved"
    />
  </div>
</template>

<script setup lang="ts">
import { ListboxButton } from "@headlessui/vue";
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";

import { hasElements, hasValue, isDefined } from "../../../../lib/checks/checks.js";
import { Member } from "../../../../lib/types/club";
import { DetailedReviewListItem } from "../../../../lib/types/lists";
import { useShareReview } from "../composables/useShareReview";
import { computeReviewFact } from "../reviewFacts";
import { ScoreEntry, isOthersScore, isScoreBlurred, workScoreEntries } from "../reviewScores";
import DiscussionQuestions from "./DiscussionQuestions.vue";
import FunFacts from "./FunFacts.vue";
import ReviewFactCard from "./ReviewFactCard.vue";
import ScoreEntryDock from "./ScoreEntryDock.vue";
import ScoreEntryModal from "./ScoreEntryModal.vue";
import ScoreLabel from "./ScoreLabel.vue";
import {
  workBackdropPath,
  workFacts,
  workMetaLine,
  workNoun,
  workOverview,
  workActors,
  workPosterUrl,
  workSubtitle,
  workTitle,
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
import { dateInputValueToIso, parseIsoDate, toDateInputValue } from "@/common/dates";
import { WORK_DETAILS_LAYOUTS } from "@/common/workDetailsLayouts";
import { formatDate } from "@/common/workDisplay";
import { useClub, useClubSlug, useReviewsListId } from "@/service/useClub";
import {
  useReviewsList,
  useUpdateAddedDate,
  useUpdateReviewAddedBy,
  useWorkDetails,
} from "@/service/useList";

const props = defineProps<{
  work: DetailedReviewListItem;
  members: Member[];
  deleteReview: (workId: string) => void;
  revealedWorkIds: Set<string>;
  hasRated: (workId: string) => boolean;
  currentUserId?: string;
  isDesktop: boolean;
  /** True once the host drawer/sheet has started its dismiss animation. */
  dismissing?: boolean;
  /** Set when the work is not on the reviews list yet, so has no id to score
   * against: the drawer previews it, and a score saves through this. */
  saveScore?: (score: number) => void;
  /** What the scores section lists, when it is more than the work's own
   * reviews, such as scores rolled up from its child works. */
  shownEntries?: ScoreEntry[];
}>();

const emit = defineEmits<{
  (e: "close"): void;
  (e: "toggle-reveal", workId: string): void;
}>();

const showDeleteConfirmation = ref(false);
const cancelDelete = () => {
  showDeleteConfirmation.value = false;
};
const confirmDelete = () => {
  props.deleteReview(props.work.id);
  showDeleteConfirmation.value = false;
  close();
};

// Date editing state
const clubId = useClubSlug();
const reviewsListId = useReviewsListId(clubId);
const { data: club } = useClub(clubId);
const isFunFactsEnabled = computed(() => club.value?.settings.features.funFacts === true);
const { mutate: updateAddedDate } = useUpdateAddedDate(clubId);
const isEditingDate = ref(false);
const editedDate = ref("");

const formattedDateForInput = computed(() =>
  toDateInputValue(parseIsoDate(props.work.createdDate)),
);

const openDateEditor = () => {
  editedDate.value = formattedDateForInput.value;
  isEditingDate.value = true;
};

const saveDateChange = () => {
  if (hasValue(editedDate.value)) {
    const isoDate = dateInputValueToIso(editedDate.value);

    if (isDefined(isoDate) && hasValue(reviewsListId.value)) {
      updateAddedDate({
        listId: reviewsListId.value,
        workId: props.work.id,
        addedDate: isoDate,
      });
    }
  }
  isEditingDate.value = false;
};

const cancelDateEdit = () => {
  isEditingDate.value = false;
};

const { mutate: updateAddedBy } = useUpdateReviewAddedBy(clubId);
const addedByMember = computed(() =>
  props.members.find((member) => member.id === props.work.addedBy),
);
// A child work is on the reviews list only through its parent, so its adder is the parent's.
const canChangeAddedBy = computed(
  () => !hasValue(props.work.parentId) && hasElements(props.members),
);

const onAddedByChange = (userId: string | undefined) => {
  if (hasValue(reviewsListId.value)) {
    updateAddedBy({ listId: reviewsListId.value, workId: props.work.id, userId });
  }
};

// The spotlight fact scans the club's whole history, too heavy for the drawer's
// opening frame, so it waits until the browser goes idle after mount. The
// drawer stays mounted while it animates closed, so `dismissing` keeps a late
// idle callback from starting the scan mid-close.
const { data: allReviews } = useReviewsList(clubId);
const factReady = ref(false);
let cancelFactIdle: (() => void) | undefined;
onMounted(() => {
  const armFact = () => {
    if (props.dismissing !== true) {
      factReady.value = true;
    }
  };
  if (typeof window.requestIdleCallback === "function") {
    const handle = window.requestIdleCallback(
      armFact,
      // Cap the wait so the fact still appears promptly on busy pages.
      { timeout: 1000 },
    );
    cancelFactIdle = () => window.cancelIdleCallback(handle);
  } else {
    // Safari/jsdom: no requestIdleCallback; a short delay clears the drawer's
    // open animation instead.
    const handle = setTimeout(armFact, 300);
    cancelFactIdle = () => clearTimeout(handle);
  }
});
onBeforeUnmount(() => cancelFactIdle?.());
// Every fact is derived from the club's scores (or at least picked over the
// ones that are), so it stays hidden until the scores themselves are revealed.
const reviewFact = computed(() =>
  factReady.value && isRevealed.value && isDefined(allReviews.value)
    ? computeReviewFact(allReviews.value, props.work.id)
    : undefined,
);

const layout = computed(() => WORK_DETAILS_LAYOUTS[props.work.type]);
const backdropPath = computed(() => workBackdropPath(props.work.externalData));

// The bulk reviews payload carries only summary metadata; the cast list and
// the overview are fetched on demand when this drawer opens (cached per work
// for the session).
const { data: workDetails } = useWorkDetails(
  clubId,
  computed(() => props.work.id),
);
const castActors = computed(() => workActors(workDetails.value ?? undefined));
const mediaNoun = computed(() => workNoun(props.work));
const posterUrl = computed(() => workPosterUrl(props.work.externalData, props.work.imageUrl));

const displayTitle = computed(() => workTitle(props.work));
const displayYear = computed(() => workSubtitle(props.work.externalData));

// Shown under the title; the Details section below only carries what this
// doesn't.
const metaLine = computed(() => workMetaLine(props.work.externalData));

const overview = computed(() => workOverview(workDetails.value ?? props.work.externalData));

const facts = computed(() => workFacts(workDetails.value ?? props.work.externalData));

const hasDetails = computed(
  () => hasElements(facts.value) || layout.value.hasDetails?.(props.work.externalData) === true,
);

const scoreEntries = computed(
  () => props.shownEntries ?? workScoreEntries(props.work, props.members),
);

// The current user's own review for this work, if any — prefills the panel and
// tells it whether to create (POST) or update (PUT).
const myReview = computed(() =>
  isDefined(props.currentUserId) ? props.work.scores[props.currentUserId] : undefined,
);

// Everything addressed by the work's id — its date, comments, questions,
// share link and delete — waits until the work is on the reviews list.
const isListed = computed(() => !isDefined(props.saveScore));
const myReviewId = computed(() => (isListed.value ? myReview.value?.id : undefined));

// Shared once the reader has a score here, set on the work or averaged from its
// child works.
const canShare = computed(
  () =>
    isListed.value &&
    isDefined(props.currentUserId) &&
    scoreEntries.value.some((entry) => entry.memberId === props.currentUserId),
);

// Mobile-only: score entry lives in its own overlay (ScoreEntryModal), opened
// from the sticky CTA. Desktop entry is inline via ScoreEntryDock instead.
const showScoreEntry = ref(false);

// Once the current user saves a score, their tile pops so the new number is
// impossible to miss. Toggling the flag off and on across a tick restarts the
// CSS animation on repeat saves.
const SCORE_POP_MS = 700;
const justSaved = ref(false);
let justSavedTimer: ReturnType<typeof setTimeout> | undefined;

const onScoreSaved = () => {
  justSaved.value = false;
  void nextTick().then(() => {
    justSaved.value = true;
    if (isDefined(justSavedTimer)) clearTimeout(justSavedTimer);
    justSavedTimer = setTimeout(() => {
      justSaved.value = false;
    }, SCORE_POP_MS);
  });
};

onBeforeUnmount(() => {
  if (isDefined(justSavedTimer)) clearTimeout(justSavedTimer);
});

// Only the current user's own tile celebrates.
const isJustSavedEntry = (entry: ScoreEntry) =>
  justSaved.value && isDefined(props.currentUserId) && entry.memberId === props.currentUserId;

const close = () => {
  emit("close");
};

const shareReview = useShareReview();

const toggleReveal = (workId: string) => {
  emit("toggle-reveal", workId);
};

const isRevealed = computed(
  () => props.hasRated(props.work.id) || props.revealedWorkIds.has(props.work.id),
);

const showRevealPill = computed(
  () =>
    !isRevealed.value &&
    scoreEntries.value.some((entry) => isOthersScore(entry, props.currentUserId)),
);
</script>

<style scoped>
/* Celebratory pop for the score the current user just saved: a springy
   overshoot with a playful wobble, haloed by a fading primary-blue ring. */
@keyframes score-pop {
  0% {
    transform: scale(1);
    box-shadow: 0 0 0 0 rgba(33, 150, 243, 0);
  }
  25% {
    transform: scale(1.12) rotate(-2.5deg);
    box-shadow: 0 0 0 5px rgba(33, 150, 243, 0.35);
  }
  50% {
    transform: scale(0.97) rotate(2deg);
  }
  70% {
    transform: scale(1.05) rotate(-1deg);
    box-shadow: 0 0 0 3px rgba(33, 150, 243, 0.15);
  }
  100% {
    transform: scale(1) rotate(0);
    box-shadow: 0 0 0 0 rgba(33, 150, 243, 0);
  }
}

.score-just-saved {
  animation: score-pop 700ms var(--ease-emphasized);
}
</style>
