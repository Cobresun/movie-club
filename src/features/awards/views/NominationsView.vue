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
      <WorkGridSkeleton v-if="isPending" role="status" aria-label="Loading movies" />
      <template v-else>
        <v-text-field
          v-if="moviesFor(award).length > FILTER_FROM"
          v-model="filter"
          class="mx-auto mb-5 max-w-sm text-left"
          label="Find a movie"
          :placeholder="`Search ${moviesFor(award).length} movies`"
        />
        <ul
          :aria-label="`Movies reviewed in ${year}`"
          class="grid-cols-auto grid justify-items-center gap-4"
        >
          <li v-for="movie in shownFor(award)" :key="movie.movieId">
            <PosterPick
              :title="movie.title"
              :poster-url="movie.posterUrl"
              :label="`Nominate ${movie.title} for ${award.title}`"
              :picked="minePicked(award).includes(movie.movieId)"
              :disabled="isFull(award) && !minePicked(award).includes(movie.movieId)"
              @pick="toggle(award, movie)"
            >
              <span v-if="isDefined(movie.score)" class="text-sm text-gray-300">
                You gave it {{ formatScore(movie.score) }}
              </span>
              <template #badge><mdicon name="trophy" :size="22" /></template>
            </PosterPick>
          </li>
        </ul>
        <p v-if="!hasElements(shownFor(award))" class="text-gray-400">
          {{
            hasElements(moviesFor(award))
              ? "No movie matches that."
              : `The club didn't review any movies in ${year}, so there's nothing to nominate.`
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

import { NOMINATIONS_PER_AWARD } from "../../../../lib/awards";
import { hasElements, hasValue, isDefined } from "../../../../lib/checks/checks.js";
import { Award, ClubAwards } from "../../../../lib/types/awards";
import { DetailedReviewListItem } from "../../../../lib/types/lists";
import AllDone from "../components/AllDone.vue";
import CategoryPager from "../components/CategoryPager.vue";
import PosterPick from "../components/PosterPick.vue";
import WorkGridSkeleton from "@/common/components/WorkGridSkeleton.vue";
import { utcYear } from "@/common/dates";
import { formatScore } from "@/features/reviews/scoreScale";
import { useAddNomination, useDeleteNomination } from "@/service/useAwards";
import { useReviewsList } from "@/service/useList";
import { useUser } from "@/service/useUser";

/** More movies than this are worth searching rather than scrolling. */
const FILTER_FROM = 12;

const { clubAward, clubSlug, year } = defineProps<{
  clubAward: ClubAwards;
  clubSlug: string;
  year: string;
}>();

const emit = defineEmits<{ (e: "showProgress"): void }>();

interface Candidate {
  movieId: number;
  title: string;
  posterUrl: string;
  /** The member's own score, to jog their memory. */
  score?: number;
  /** Missing once the club has taken the movie off its reviews. */
  review?: DetailedReviewListItem;
}

const user = useUser();
const userId = computed(() => user.value?.id ?? "");

const myNominations = (award: Award) =>
  award.nominations.filter((nomination) => nomination.nominatedBy.includes(userId.value));
const minePicked = (award: Award) => myNominations(award).map((nomination) => nomination.movieId);
const isFull = (award: Award) => minePicked(award).length >= NOMINATIONS_PER_AWARD;

const pickStatus = (award: Award) => {
  const picks = minePicked(award);
  if (!hasElements(picks)) return `Tap up to ${NOMINATIONS_PER_AWARD} movies`;
  const counted = `${picks.length} of ${NOMINATIONS_PER_AWARD} picked.`;
  return isFull(award)
    ? `${counted} Tap one to take it back.`
    : `${counted} Tap another if it's a close call.`;
};

const { data: reviews, isPending } = useReviewsList(clubSlug);

// The member's favorites first.
const reviewed = computed(() => {
  const movies = (reviews.value ?? [])
    .filter((review) => utcYear(review.createdDate) === Number.parseInt(year, 10))
    .flatMap<Candidate>((review) =>
      hasValue(review.externalId)
        ? {
            movieId: Number.parseInt(review.externalId, 10),
            title: review.title,
            posterUrl: review.imageUrl ?? "",
            score: review.scores[userId.value]?.score,
            review,
          }
        : [],
    )
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  // A movie reviewed twice in the year keeps the better score, which comes first.
  const best = new Map<number, Candidate>();
  for (const movie of movies) if (!best.has(movie.movieId)) best.set(movie.movieId, movie);
  return [...best.values()];
});

// A pick whose review has since been removed stays in its category, or there
// would be no way to take it back.
const moviesFor = (award: Award): Candidate[] => [
  ...reviewed.value,
  ...myNominations(award)
    .filter(({ movieId }) => !reviewed.value.some((movie) => movie.movieId === movieId))
    .map(({ movieId, movieTitle, posterUrl }) => ({ movieId, title: movieTitle, posterUrl })),
];

const filter = ref("");
const shownFor = (award: Award) => {
  const text = filter.value.trim().toLowerCase();
  return moviesFor(award).filter((movie) => movie.title.toLowerCase().includes(text));
};

const { mutate: nominate } = useAddNomination(clubSlug, year);
const { mutate: withdraw } = useDeleteNomination(clubSlug, year);

const toggle = (award: Award, { movieId, review }: Candidate) => {
  if (minePicked(award).includes(movieId)) withdraw({ awardTitle: award.title, movieId });
  else if (review) nominate({ awardTitle: award.title, movieId, review });
};
</script>
