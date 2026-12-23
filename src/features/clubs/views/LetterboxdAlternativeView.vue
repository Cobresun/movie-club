<template>
  <div class="px-6 pb-16 md:px-12">
    <section
      class="mx-auto flex max-w-4xl flex-col items-center gap-6 pt-10 pb-12 text-center md:pt-16"
    >
      <h1 class="text-4xl leading-tight font-extrabold tracking-tight md:text-6xl">
        The Letterboxd alternative for watching with friends
      </h1>
      <p class="max-w-2xl text-lg leading-relaxed text-gray-300 md:text-xl">
        Letterboxd is a great film diary, but it has no groups. Movie Club starts with one: your
        friends, one shared list, and everyone’s scores side by side.
      </p>
      <router-link
        to="/newClub"
        class="bg-primary rounded-md px-6 py-3 text-lg font-bold tracking-wide transition hover:brightness-110 active:brightness-105"
      >
        Start your club for free
      </router-link>
    </section>

    <section aria-labelledby="comparison-heading" class="mx-auto max-w-5xl py-12 text-left">
      <h2 id="comparison-heading" class="mb-8 text-3xl leading-tight font-bold md:text-4xl">
        Movie Club vs. Letterboxd
      </h2>
      <div class="overflow-x-auto rounded-2xl border border-white/15">
        <table aria-labelledby="comparison-heading" class="w-full">
          <thead class="bg-lowBackground">
            <tr>
              <td class="p-3 sm:p-4"></td>
              <th scope="col" class="text-highlight p-3 sm:p-4">Movie Club</th>
              <th scope="col" class="p-3 sm:p-4">Letterboxd</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in COMPARISON"
              :key="row.topic"
              class="border-t border-white/10 align-top text-sm sm:text-base"
            >
              <th scope="row" class="p-3 font-semibold sm:p-4">{{ row.topic }}</th>
              <td class="p-3 sm:p-4">{{ row.movieClub }}</td>
              <td class="p-3 text-gray-300 sm:p-4">{{ row.letterboxd }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="mt-3 text-sm text-gray-400">
        Letterboxd details checked in December 2026. Movie Club is not affiliated with Letterboxd.
      </p>
    </section>

    <section aria-labelledby="group-heading" class="mx-auto max-w-5xl py-12 text-left">
      <h2 id="group-heading" class="mb-8 text-3xl leading-tight font-bold md:text-4xl">
        What changes when the group comes first
      </h2>
      <div class="grid gap-4 md:grid-cols-2">
        <article
          v-for="reason in REASONS"
          :key="reason.title"
          class="flex flex-col gap-2 rounded-2xl border border-white/15 p-6"
        >
          <h3 class="text-xl font-bold">{{ reason.title }}</h3>
          <p class="text-gray-300">{{ reason.description }}</p>
        </article>
      </div>
    </section>

    <section aria-labelledby="stay-heading" class="mx-auto max-w-3xl py-12 text-left">
      <h2 id="stay-heading" class="mb-4 text-3xl leading-tight font-bold md:text-4xl">
        When Letterboxd is the better choice
      </h2>
      <p class="text-lg leading-relaxed text-gray-300">
        Stay on Letterboxd if you want a personal diary of every film you watch, reviews from people
        all over the world, or a native phone app. Movie Club is built for a small group of friends
        who watch together and want to compare scores. Plenty of people use both: Letterboxd for
        their own log, Movie Club for their group.
      </p>
    </section>

    <section aria-labelledby="questions-heading" class="mx-auto max-w-3xl py-12 text-left">
      <h2 id="questions-heading" class="mb-8 text-3xl leading-tight font-bold md:text-4xl">
        Questions from Letterboxd users
      </h2>
      <div class="flex flex-col gap-8">
        <div v-for="item in QUESTIONS" :key="item.question">
          <h3 class="text-xl font-bold">{{ item.question }}</h3>
          <p class="mt-2 leading-relaxed text-gray-300">{{ item.answer }}</p>
        </div>
      </div>
    </section>

    <section class="flex flex-col items-center gap-6 py-12 text-center">
      <h2 class="max-w-3xl text-4xl leading-tight font-extrabold tracking-tight md:text-5xl">
        Bring the group chat.
      </h2>
      <p class="text-lg text-gray-300">Name your club, send one link, and start scoring.</p>
      <div class="flex flex-wrap justify-center gap-3">
        <router-link
          to="/newClub"
          class="bg-primary rounded-md px-6 py-3 text-lg font-bold tracking-wide transition hover:brightness-110 active:brightness-105"
        >
          Start your club
        </router-link>
        <router-link
          to="/"
          class="rounded-md border border-white/30 px-6 py-3 text-lg font-bold tracking-wide transition hover:bg-white/10"
        >
          See everything it does
        </router-link>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { clubTypeOptions } from "@/common/clubType";
import { usePageTitle } from "@/common/composables/usePageTitle";
import { letterboxdAlternativeHead } from "@/features/clubs/seo";

usePageTitle(letterboxdAlternativeHead().title);

const COMPARISON = [
  {
    topic: "Groups",
    movieClub: "The whole point. Start as many clubs as you like and invite friends with a link",
    letterboxd: "None. You follow other members one by one",
  },
  {
    topic: "Built around",
    movieClub: "What your club watches together",
    letterboxd: "Your own profile and film diary",
  },
  {
    topic: "What you can review",
    movieClub: new Intl.ListFormat("en").format(
      clubTypeOptions().map((option) => option.pluralLabel),
    ),
    letterboxd: "Films, plus some miniseries and TV movies",
  },
  {
    topic: "Scores",
    movieClub: "0 to 10, decimals included",
    letterboxd: "Half a star to five stars",
  },
  {
    topic: "Stats",
    movieClub: "Free, and they compare everyone in the club",
    letterboxd: "Personal stats pages, on paid plans",
  },
  {
    topic: "Price",
    movieClub: "Free, with no ads",
    letterboxd: "Free with ads, or paid plans without them",
  },
  {
    topic: "Apps",
    movieClub: "Any browser, and you can add it to your home screen",
    letterboxd: "Web, iPhone and Android",
  },
];

const REASONS = [
  {
    title: "Nobody copies anybody’s score",
    description:
      "Everyone else’s scores stay blurred until you add yours, so you find out who disagreed with you after you’ve committed.",
  },
  {
    title: "Stats about all of you",
    description:
      "See who shares your taste, who the toughest critic is, and which picks split the room.",
  },
  {
    title: "One watchlist, and a way to pick from it",
    description:
      "Everybody adds to the same list. When nobody can decide, let the random picker do it.",
  },
  {
    title: "An awards night of your own",
    description:
      "Movie clubs can invent categories, nominate from the year’s watches and vote for the winners.",
  },
];

const QUESTIONS = [
  {
    question: "Does Letterboxd have groups or clubs?",
    answer:
      "No. You can follow friends and see their activity, but there is no shared space where a group keeps its own list, scores and stats. That is what a club is here.",
  },
  {
    question: "Can I import my Letterboxd history?",
    answer:
      "Not at the moment. Most of the fun starts with the next thing you watch together, but you can also add films you’ve already seen and set the date you watched them.",
  },
  {
    question: "Can I use both?",
    answer:
      "Yes. Keep Letterboxd as your personal diary and use Movie Club for whatever your group is watching.",
  },
  {
    question: "Does everyone need an account?",
    answer:
      "Everyone who scores does, and signing up is free. People you share a review, a list or your stats with can look without one.",
  },
];
</script>
