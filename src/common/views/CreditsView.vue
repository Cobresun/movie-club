<template>
  <div>
    <page-header has-back back-route="Clubs" page-name="Credits" hide-club />

    <div class="mx-auto flex w-full max-w-md flex-col gap-6 px-4 pt-2 pb-16 text-left">
      <section aria-labelledby="tmdb-heading" class="bg-lowBackground rounded-xl p-5">
        <h2 id="tmdb-heading" class="font-semibold">Movie and TV data</h2>
        <a
          href="https://www.themoviedb.org"
          target="_blank"
          rel="noopener noreferrer"
          class="my-4 block w-fit"
        >
          <img :src="tmdbLogo" alt="TMDB" class="h-5 w-auto" />
        </a>
        <!-- The wording TMDB's API terms require: https://www.themoviedb.org/api-terms-of-use -->
        <p class="text-gray-300">
          This application uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise
          approved by TMDB.
        </p>
      </section>

      <section aria-labelledby="google-books-heading" class="bg-lowBackground rounded-xl p-5">
        <h2 id="google-books-heading" class="font-semibold">Book data</h2>
        <p class="mt-2 text-gray-300">
          Book details and covers come from
          <a
            href="https://books.google.com"
            target="_blank"
            rel="noopener noreferrer"
            class="text-highlight underline underline-offset-4"
            >Google Books</a
          >.
        </p>
      </section>

      <section aria-labelledby="justwatch-heading" class="bg-lowBackground rounded-xl p-5">
        <h2 id="justwatch-heading" class="font-semibold">Where to watch</h2>
        <p class="mt-2 text-gray-300">
          Streaming availability comes from
          <a
            href="https://www.justwatch.com"
            target="_blank"
            rel="noopener noreferrer"
            class="text-highlight underline underline-offset-4"
            >JustWatch</a
          >, through TMDB.
        </p>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import tmdbLogo from "@/assets/images/tmdb-logo.svg";
import { usePageTitle } from "@/common/composables/usePageTitle";

usePageTitle("Credits");
</script>
