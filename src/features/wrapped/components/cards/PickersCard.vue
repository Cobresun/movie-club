<template>
  <div class="flex flex-1 flex-col">
    <p class="text-scene-accent">
      <FitText :content="firstName(winner.member.name)" :max="96" />
    </p>
    <p class="reveal-fade mt-1 text-base" :style="{ '--at': '300ms' }">
      {{ countLabel(winner.pickCount, "pick") }}, averaging {{ winner.averageScore.toFixed(2) }}
    </p>
    <div class="mt-4 flex items-end gap-4">
      <v-avatar
        :src="winner.member.image"
        :name="winner.member.name"
        :size="112"
        class="reveal-pop shrink-0"
        :style="{ '--at': '450ms' }"
      />
      <div class="reveal-fade min-w-0 flex-1" :style="{ '--at': '800ms' }">
        <WrappedPoster
          :title="winner.best.title"
          :image-url="winner.best.imageUrl"
          decorative
          class="h-36 w-24 shadow-lg"
        />
        <p class="mt-2 text-xs">Star witness</p>
        <p class="line-clamp-2 text-sm leading-tight font-bold">{{ winner.best.title }}</p>
      </div>
    </div>
    <ol class="mt-auto flex flex-col gap-2" :start="2" aria-label="Runners-up">
      <li
        v-for="(picker, index) in runnersUp"
        :key="picker.member.id"
        class="reveal-fade flex items-center gap-3"
        :style="{ '--at': '1300ms', '--i': index, '--step': '200ms' }"
      >
        <span class="font-display w-5 text-2xl font-extrabold">{{ index + 2 }}</span>
        <v-avatar :src="picker.member.image" :name="picker.member.name" :size="36" />
        <span class="min-w-0 flex-1 truncate font-semibold">{{
          firstName(picker.member.name)
        }}</span>
        <span class="font-display text-2xl font-extrabold">{{
          picker.averageScore.toFixed(2)
        }}</span>
      </li>
    </ol>
  </div>
</template>

<script setup lang="ts">
import { type PickerLeaderboardEntry } from "../../../statistics/types";
import FitText from "../FitText.vue";
import WrappedPoster from "../WrappedPoster.vue";
import { countLabel } from "@/common/countLabel";
import { firstName } from "@/common/memberName";

defineProps<{ winner: PickerLeaderboardEntry; runnersUp: PickerLeaderboardEntry[] }>();
</script>
