<template>
  <div class="-mt-3 flex min-h-0 flex-1 flex-col">
    <p class="text-scene-accent"><FitText content="Disappearance" :max="72" /></p>
    <template v-if="film.kind === 'order'">
      <ol class="flex min-h-0 flex-1 flex-col justify-evenly py-1" aria-label="Order of exit">
        <li
          v-for="(fate, index) in film.lost"
          :key="index"
          class="reveal-fade flex items-center gap-2.5"
          :style="{ '--at': '500ms', '--i': index, '--step': `${step}ms` }"
        >
          <p
            class="font-display text-scene-accent w-9 shrink-0 text-center leading-none font-extrabold"
            :class="isCrowded ? 'text-2xl' : 'text-4xl'"
          >
            <span class="block text-[10px] leading-none tracking-wider">MIN</span>{{ fate.minute }}
          </p>
          <v-avatar
            :src="fate.member.image"
            :name="fate.member.name"
            :size="isCrowded ? 28 : film.lost.length > 4 ? 36 : 44"
            class="shrink-0"
          />
          <div class="min-w-0 flex-1 leading-tight">
            <p class="font-semibold" :class="isCrowded ? 'truncate text-sm' : 'text-base'">
              {{ firstName(fate.member.name) }} {{ midSentence(fate.act) }}
            </p>
            <p
              class="text-scene-ink/85"
              :class="isCrowded ? 'truncate text-[11px]' : 'line-clamp-2 text-sm'"
            >
              {{ fate.also }}
            </p>
          </div>
        </li>
      </ol>
      <p v-if="film.unlisted > 0" class="pb-2 text-xs">+{{ film.unlisted }} more</p>
      <p v-if="hasElements(film.stayedHome)" class="truncate pb-2 text-xs">
        Stayed home: {{ stayedHome }}.
      </p>
    </template>
    <div v-else class="flex flex-1 flex-col">
      <ul class="mt-auto flex flex-wrap gap-2">
        <li
          v-for="(member, index) in film.cast.slice(0, MAX_TOGETHER)"
          :key="member.id"
          class="reveal-pop"
          :style="{ '--at': '500ms', '--i': index }"
          :aria-label="member.name"
        >
          <v-avatar
            :src="member.image"
            :name="member.name"
            :size="film.cast.length > 4 ? 44 : 60"
          />
        </li>
      </ul>
      <FitText class="mt-3" content="Minute 4" :max="84" :style="{ '--at': '1200ms' }" />
      <div class="reveal-fade mb-auto" :style="{ '--at': '1600ms' }">
        <p class="text-xl leading-tight font-semibold">Everyone heard a noise.</p>
        <p class="mt-2 text-sm">{{ averages }}</p>
      </div>
    </div>

    <section
      class="exit-sign reveal-lights flex min-h-22 shrink-0 items-center gap-2.5 rounded-lg px-3 py-2"
      aria-label="Exit"
      :style="{ '--at': '2600ms' }"
    >
      <template v-if="film.kind === 'order'">
        <v-avatar
          :src="film.survivor.member.image"
          :name="film.survivor.member.name"
          :size="56"
          class="shrink-0 text-white"
        />
        <div class="min-w-0 flex-1 leading-tight">
          <p class="truncate text-lg leading-tight font-bold">
            {{ firstName(film.survivor.member.name) }}
          </p>
          <p class="text-sm font-semibold">{{ film.survivor.act }}</p>
          <p class="mt-0.5 text-xs">{{ film.survivor.also }}</p>
        </div>
      </template>
      <p v-else class="flex-1 text-lg leading-tight font-bold">Unused.</p>
      <span class="font-display shrink-0 text-5xl font-extrabold" aria-hidden="true">EXIT</span>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { hasElements } from "../../../../../lib/checks/checks.js";
import { type HorrorFilm } from "../../horrorFilm";
import FitText from "../FitText.vue";
import { firstName } from "@/common/memberName";

const MAX_TOGETHER = 12;
/** How long it takes to lose everybody, however many there are. */
const LOSING_MS = 1800;

const { film } = defineProps<{ film: HorrorFilm }>();

const lostCount = computed(() => (film.kind === "order" ? film.lost.length : 0));
const isCrowded = computed(() => lostCount.value > 6);
const step = computed(() => Math.min(400, LOSING_MS / lostCount.value));

const stayedHome = computed(() =>
  film.kind === "order"
    ? new Intl.ListFormat("en-US").format(film.stayedHome.map(({ name }) => firstName(name)))
    : "",
);

const averages = computed(() => {
  if (film.kind === "order") return "";
  const spread = film.lowest === film.highest ? film.lowest : `${film.lowest} to ${film.highest}`;
  return `Every average: ${spread}.`;
});

const midSentence = (act: string): string => act.charAt(0).toLowerCase() + act.slice(1);
</script>
