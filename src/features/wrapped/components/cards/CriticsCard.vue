<template>
  <div class="flex flex-1 flex-col justify-evenly">
    <section
      v-for="(critic, index) in critics"
      :key="critic.member.id"
      :aria-label="critic.title"
      class="flex items-center gap-4"
    >
      <v-avatar
        :src="critic.member.image"
        :name="critic.member.name"
        :size="96"
        class="reveal-pop shrink-0"
        :style="{ '--at': `${300 + index * 900}ms` }"
      />
      <div class="min-w-0 flex-1" :style="{ '--at': `${500 + index * 900}ms` }">
        <p class="reveal-fade text-sm">{{ critic.title }}</p>
        <p class="reveal-fade truncate text-xl font-bold">{{ firstName(critic.member.name) }}</p>
        <p class="text-scene-accent"><FitText :content="critic.average.toFixed(1)" :max="56" /></p>
        <p class="reveal-fade text-xs">average score</p>
      </div>
    </section>
    <p class="reveal-fade text-base" :style="{ '--at': '2200ms' }">
      That's {{ gap.toFixed(1) }} points between them, on average.
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import FitText from "../FitText.vue";
import { firstName } from "@/common/memberName";

interface Critic {
  title: string;
  member: { id: string; name: string; image?: string };
  average: number;
}

const { softest, toughest } = defineProps<{ softest: Critic; toughest: Critic }>();

const critics = computed(() => [softest, toughest]);
const gap = computed(() => softest.average - toughest.average);
</script>
