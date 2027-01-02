<template>
  <p v-if="!user">Log in to nominate.</p>
  <CategoryPager
    v-else-if="hasElements(clubAward.awards)"
    label="Your nominations"
    :awards="clubAward.awards"
    :is-done="(award) => hasElements(minePicked(award))"
    @change="filter = ''"
  >
    <template #default="{ award }">
      <p role="status" class="mb-5 text-sm text-gray-300">{{ pickStatus(award) }}</p>
      <WorkGridSkeleton
        v-if="isLoadingFor(award)"
        role="status"
        :aria-label="`Loading ${NOMINEE_TYPE_DISPLAY[award.nomineeType].plural}`"
      />
      <template v-else>
        <div v-if="showFilter(award)" class="mx-auto mb-5 max-w-sm text-left">
          <v-text-field
            v-model="filter"
            :label="NOMINEE_TYPE_DISPLAY[award.nomineeType].searchLabel"
            :placeholder="`Search ${candidatesFor(award).length} ${NOMINEE_TYPE_DISPLAY[award.nomineeType].plural}`"
          />
          <p v-if="hiddenCastHint(award)" class="mt-1.5 text-xs text-gray-400">
            {{ hiddenCastHint(award) }}
          </p>
        </div>
        <ul
          :aria-label="NOMINEE_TYPE_DISPLAY[award.nomineeType].listLabel(year)"
          class="grid-cols-auto grid justify-items-center gap-4"
        >
          <li v-for="candidate in shownFor(award)" :key="candidate.nomineeId">
            <PosterPick
              :title="candidate.title"
              :subtitle="candidate.subtitle"
              :poster-url="candidate.posterUrl"
              :label="`Nominate ${candidate.title} for ${award.title}`"
              :picked="minePicked(award).includes(candidate.nomineeId)"
              :disabled="isFull(award) && !minePicked(award).includes(candidate.nomineeId)"
              @pick="toggle(award, candidate)"
            >
              <span
                v-if="award.nomineeType === AwardNomineeType.Movie && isDefined(candidate.score)"
                class="text-sm text-gray-300"
              >
                You gave it {{ formatScore(candidate.score) }}
              </span>
              <template #badge><mdicon name="trophy" :size="22" /></template>
            </PosterPick>
          </li>
        </ul>
        <p v-if="!hasElements(shownFor(award))" class="text-gray-400">
          {{
            hasElements(candidatesFor(award))
              ? NOMINEE_TYPE_DISPLAY[award.nomineeType].emptySearch
              : NOMINEE_TYPE_DISPLAY[award.nomineeType].emptyYear(year)
          }}
        </p>
      </template>
    </template>
    <template #finished>
      <AllDone @show-progress="emit('showProgress')" />
    </template>
  </CategoryPager>
</template>
<script setup lang="ts">
import { computed, ref } from "vue";

import { formatMovieCredits, NOMINATIONS_PER_AWARD } from "../../../../lib/awards";
import { hasElements, hasValue, isDefined } from "../../../../lib/checks/checks.js";
import {
  type Award,
  AwardNomineeType,
  type AwardPersonCandidate,
  type ClubAwards,
} from "../../../../lib/types/awards";
import AllDone from "../components/AllDone.vue";
import CategoryPager from "../components/CategoryPager.vue";
import PosterPick from "../components/PosterPick.vue";
import { NOMINEE_TYPE_DISPLAY } from "../constants";
import WorkGridSkeleton from "@/common/components/WorkGridSkeleton.vue";
import { utcYear } from "@/common/dates";
import { formatScore } from "@/features/reviews/scoreScale";
import { useAddNomination, useAwardYearPeople, useDeleteNomination } from "@/service/useAwards";
import { useReviewsList } from "@/service/useList";
import { useUser } from "@/service/useUser";

/** More nominees than this are worth searching rather than scrolling. */
const FILTER_FROM = 12;

const { clubAward, clubSlug, year } = defineProps<{
  clubAward: ClubAwards;
  clubSlug: string;
  year: string;
}>();

const emit = defineEmits<{ (e: "showProgress"): void }>();

interface Candidate {
  nomineeId: number;
  title: string;
  subtitle?: string;
  posterUrl: string;
  /** The member's own score (or highest score among their movies), to jog their memory. */
  score?: number;
  /** Extra lowercase text searched alongside `title` (movie titles, characters). */
  searchText?: string;
  /** Shown in the default browsing grid when no search query is entered. */
  inDefaultGrid: boolean;
  /** Missing once the club has taken the underlying movie off its reviews. */
  eligible: boolean;
}

const user = useUser();
const userId = computed(() => user.value?.id ?? "");

const myNominations = (award: Award) =>
  award.nominations.filter((nomination) => nomination.nominatedBy.includes(userId.value));
const minePicked = (award: Award) => myNominations(award).map((nomination) => nomination.nomineeId);
const isFull = (award: Award) => minePicked(award).length >= NOMINATIONS_PER_AWARD;

const pickStatus = (award: Award) => {
  const picks = minePicked(award);
  const plural = NOMINEE_TYPE_DISPLAY[award.nomineeType].plural;
  if (!hasElements(picks)) return `Tap up to ${NOMINATIONS_PER_AWARD} ${plural}`;
  const counted = `${picks.length} of ${NOMINATIONS_PER_AWARD} picked.`;
  return isFull(award)
    ? `${counted} Tap one to take it back.`
    : `${counted} Tap another if it's a close call.`;
};

const { data: reviews, isPending: reviewsPending } = useReviewsList(clubSlug);

const hasPeopleCategory = computed(() =>
  clubAward.awards.some((award) => award.nomineeType !== AwardNomineeType.Movie),
);
const { data: yearPeople, isPending: peoplePending } = useAwardYearPeople(
  () => clubSlug,
  () => year,
  hasPeopleCategory,
);

const isLoadingFor = (award: Award) =>
  award.nomineeType === AwardNomineeType.Movie
    ? reviewsPending.value
    : reviewsPending.value || peoplePending.value;

// The member's favorites first.
const reviewedMovies = computed<Candidate[]>(() => {
  const movies = (reviews.value ?? [])
    .filter((review) => utcYear(review.createdDate) === Number.parseInt(year, 10))
    .flatMap<Candidate>((review) =>
      hasValue(review.externalId)
        ? {
            nomineeId: Number.parseInt(review.externalId, 10),
            title: review.title,
            posterUrl: review.imageUrl ?? "",
            score: review.scores[userId.value]?.score,
            inDefaultGrid: true,
            eligible: true,
          }
        : [],
    )
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  // A movie reviewed twice in the year keeps the better score, which comes first.
  const best = new Map<number, Candidate>();
  for (const movie of movies) if (!best.has(movie.nomineeId)) best.set(movie.nomineeId, movie);
  return [...best.values()];
});

const movieScoreById = computed(
  () => new Map(reviewedMovies.value.map((movie) => [movie.nomineeId, movie.score])),
);

const toPersonCandidates = (people: AwardPersonCandidate[]): Candidate[] =>
  [...people]
    .map((person) => {
      const scores = person.credits
        .map((credit) => movieScoreById.value.get(credit.movieId))
        .filter(isDefined);
      const topScore = hasElements(scores) ? Math.max(...scores) : undefined;
      return {
        person,
        candidate: {
          nomineeId: person.personId,
          title: person.name,
          subtitle: formatMovieCredits(person.credits.map((credit) => credit.movieTitle)),
          posterUrl: person.posterUrl,
          score: topScore,
          searchText: person.credits
            .flatMap((credit) => [credit.movieTitle, credit.character])
            .filter(hasValue)
            .join(" ")
            .toLowerCase(),
          inDefaultGrid: person.isMajor,
          eligible: true,
        },
      };
    })
    .sort((a, b) => {
      const byScore = (b.candidate.score ?? -1) - (a.candidate.score ?? -1);
      if (byScore !== 0) return byScore;
      const byMovies = b.person.credits.length - a.person.credits.length;
      if (byMovies !== 0) return byMovies;
      const byOrder =
        (a.person.bestOrder ?? Number.MAX_SAFE_INTEGER) -
        (b.person.bestOrder ?? Number.MAX_SAFE_INTEGER);
      if (byOrder !== 0) return byOrder;
      return a.person.name.localeCompare(b.person.name);
    })
    .map(({ candidate }) => candidate);

const candidatesByType = computed<Record<AwardNomineeType, Candidate[]>>(() => ({
  [AwardNomineeType.Movie]: reviewedMovies.value,
  [AwardNomineeType.Actor]: toPersonCandidates(yearPeople.value?.actors ?? []),
  [AwardNomineeType.Director]: toPersonCandidates(yearPeople.value?.directors ?? []),
}));

// A pick whose underlying movie has since been removed stays in its category,
// or there would be no way to take it back.
const candidatesFor = (award: Award): Candidate[] => {
  const pool = candidatesByType.value[award.nomineeType];
  return [
    ...pool,
    ...myNominations(award)
      .filter(({ nomineeId }) => !pool.some((candidate) => candidate.nomineeId === nomineeId))
      .map(({ nomineeId, title, subtitle, posterUrl }) => ({
        nomineeId,
        title,
        subtitle,
        posterUrl,
        inDefaultGrid: true,
        eligible: false,
      })),
  ];
};

const filter = ref("");

const showFilter = (award: Award) => {
  const all = candidatesFor(award);
  return all.length > FILTER_FROM || all.some((candidate) => !candidate.inDefaultGrid);
};

const shownFor = (award: Award) => {
  const all = candidatesFor(award);
  const text = filter.value.trim().toLowerCase();
  if (!hasValue(text)) {
    const picked = minePicked(award);
    return all.filter(
      (candidate) => candidate.inDefaultGrid || picked.includes(candidate.nomineeId),
    );
  }
  return all.filter(
    (candidate) =>
      candidate.title.toLowerCase().includes(text) ||
      (candidate.searchText?.includes(text) ?? false),
  );
};

const hiddenCastHint = (award: Award): string | undefined => {
  if (hasValue(filter.value.trim())) return undefined;
  const all = candidatesFor(award);
  const shown = shownFor(award);
  if (shown.length >= all.length) return undefined;
  return `Showing ${shown.length} main cast — search to find any of ${all.length} credited actors, characters, or movies.`;
};

const { mutate: nominate } = useAddNomination(clubSlug, year);
const { mutate: withdraw } = useDeleteNomination(clubSlug, year);

const toggle = (award: Award, candidate: Candidate) => {
  if (minePicked(award).includes(candidate.nomineeId)) {
    withdraw({ awardTitle: award.title, nomineeId: candidate.nomineeId });
  } else if (candidate.eligible) {
    nominate({
      awardTitle: award.title,
      candidate: {
        nomineeId: candidate.nomineeId,
        title: candidate.title,
        subtitle: candidate.subtitle,
        posterUrl: candidate.posterUrl,
      },
    });
  }
};
</script>
