<template>
  <ul class="flex flex-1 flex-col justify-evenly">
    <li
      v-for="(take, index) in takes"
      :key="take.member.id"
      class="reveal-fade flex items-center gap-3"
      :style="{ '--at': '300ms', '--i': index, '--step': '500ms' }"
    >
      <WrappedPoster
        :title="take.title"
        :image-url="take.imageUrl"
        decorative
        class="h-21 w-14 shrink-0 shadow-lg"
      />
      <div class="min-w-0 flex-1">
        <p class="flex items-center gap-1.5 text-sm">
          <v-avatar :src="take.member.image" :name="take.member.name" :size="22" class="shrink-0" />
          <span class="truncate"
            ><span class="font-semibold">{{ firstName(take.member.name) }}</span
            >{{ " " }}{{ take.gap > 0 ? "loved" : "panned" }}</span
          >
        </p>
        <p class="truncate text-base leading-snug font-bold">{{ take.title }}</p>
        <p class="text-xs">
          Gave it {{ take.memberScore }} · others {{ take.othersAverage.toFixed(1) }}
        </p>
      </div>
      <span
        class="font-display text-scene-accent reveal-pop shrink-0 text-3xl font-extrabold"
        :style="{ '--at': '600ms' }"
      >
        {{ signedGap(take.gap) }}
      </span>
    </li>
  </ul>
</template>

<script setup lang="ts">
import { type HotTake } from "../../wrapped";
import WrappedPoster from "../WrappedPoster.vue";
import { firstName } from "@/common/memberName";

defineProps<{ takes: HotTake[] }>();

function signedGap(gap: number): string {
  return `${gap > 0 ? "+" : "−"}${Math.abs(gap).toFixed(1)}`;
}
</script>
