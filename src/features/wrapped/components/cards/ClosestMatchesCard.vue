<template>
  <ul class="flex flex-1 flex-col justify-evenly">
    <li
      v-for="(match, index) in matches"
      :key="match.member.id"
      class="reveal-fade flex items-center gap-3"
      :style="{ '--at': '300ms', '--i': index, '--step': '400ms' }"
    >
      <div class="flex shrink-0 gap-1">
        <v-avatar :src="match.member.image" :name="match.member.name" :size="44" />
        <v-avatar :src="match.match.image" :name="match.match.name" :size="44" />
      </div>
      <p class="min-w-0 flex-1 text-sm leading-snug">
        <template v-if="match.mutual">
          <span class="font-semibold">{{ firstName(match.member.name) }}</span
          >{{ " " }}<span>and</span>{{ " "
          }}<span class="font-semibold">{{ firstName(match.match.name) }}</span
          >{{ " " }}<span>are each other's closest</span>
        </template>
        <template v-else>
          <span class="font-semibold">{{ firstName(match.member.name) }}</span
          >{{ " " }}<span>is closest to</span>{{ " "
          }}<span class="font-semibold">{{ firstName(match.match.name) }}</span>
        </template>
      </p>
      <span class="font-display text-scene-accent shrink-0 text-3xl font-extrabold">
        {{ Math.round(match.similarityPercent) }}%
      </span>
    </li>
  </ul>
</template>

<script setup lang="ts">
import { type ClosestMatch } from "../../wrapped";
import { firstName } from "@/common/memberName";

defineProps<{ matches: ClosestMatch[] }>();
</script>
