<template>
  <section
    aria-labelledby="landing-awards-heading"
    class="bg-background flex flex-col gap-6 rounded-2xl border border-white/10 p-5 text-left sm:p-6"
  >
    <AwardsStepper :step="AwardsStep.Presentation" />
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <h3 id="landing-awards-heading" class="text-2xl font-bold">Best Picture</h3>
      <p class="text-sm text-gray-400">2026 club awards · 4 ballots</p>
    </div>
    <AwardResults :nominations="NOMINATIONS" :members="MEMBERS" />
  </section>
</template>

<script setup lang="ts">
import { AwardsStep } from "@/../lib/types/awards";
import pastLivesSvg from "@/assets/images/landing/past-lives.svg";
import perfectDaysSvg from "@/assets/images/landing/perfect-days.svg";
import holdoversSvg from "@/assets/images/landing/the-holdovers.svg";
import AwardResults from "@/features/awards/components/AwardResults.vue";
import AwardsStepper from "@/features/awards/components/AwardsStepper.vue";

const MEMBERS = ["Maya", "Jordan", "Sam", "Priya"].map((name) => ({ id: name, name, email: "" }));

const NOMINATIONS = [
  {
    movieId: 1,
    movieTitle: "Past Lives",
    posterUrl: pastLivesSvg,
    nominatedBy: ["Maya"],
    ranking: { Maya: 1, Jordan: 1, Sam: 2, Priya: 1 },
  },
  {
    movieId: 2,
    movieTitle: "Perfect Days",
    posterUrl: perfectDaysSvg,
    nominatedBy: ["Sam"],
    ranking: { Maya: 2, Jordan: 3, Sam: 1, Priya: 2 },
  },
  {
    movieId: 3,
    movieTitle: "The Holdovers",
    posterUrl: holdoversSvg,
    nominatedBy: ["Jordan", "Priya"],
    ranking: { Maya: 3, Jordan: 2, Sam: 3, Priya: 3 },
  },
];
</script>
