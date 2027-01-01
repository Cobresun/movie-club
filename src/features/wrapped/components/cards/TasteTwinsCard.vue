<template>
  <div class="flex flex-1 flex-col justify-between">
    <section aria-labelledby="wrapped-taste-twins">
      <h3 id="wrapped-taste-twins" class="text-sm">Voting bloc</h3>
      <div class="mt-3 flex">
        <v-avatar
          :src="twins.memberA.image"
          :name="twins.memberA.name"
          :size="104"
          class="reveal-from-left"
          :style="{ '--at': '300ms' }"
        />
        <v-avatar
          :src="twins.memberB.image"
          :name="twins.memberB.name"
          :size="104"
          class="reveal-from-right -ml-4"
          :style="{ '--at': '300ms' }"
        />
      </div>
      <p class="mt-3 text-xl leading-tight font-bold">
        {{ firstName(twins.memberA.name) }} & {{ firstName(twins.memberB.name) }}
      </p>
      <p class="text-scene-accent mt-1">
        <FitText
          :content="`${Math.round(twins.similarityPercent)}%`"
          :max="104"
          :style="{ '--at': '900ms' }"
        />
      </p>
      <p class="reveal-fade text-sm" :style="{ '--at': '1200ms' }">
        in agreement across {{ twins.sharedCount }} {{ countNoun }}
      </p>
    </section>

    <section
      v-if="isDefined(opposites)"
      aria-labelledby="wrapped-most-at-odds"
      class="reveal-fade"
      :style="{ '--at': '2000ms' }"
    >
      <h3 id="wrapped-most-at-odds" class="text-sm">Opposite sides of the aisle</h3>
      <div class="mt-2 flex items-center gap-3">
        <div class="flex shrink-0 gap-1">
          <v-avatar :src="opposites.memberA.image" :name="opposites.memberA.name" :size="44" />
          <v-avatar :src="opposites.memberB.image" :name="opposites.memberB.name" :size="44" />
        </div>
        <p class="min-w-0 flex-1 text-base leading-tight font-semibold">
          {{ firstName(opposites.memberA.name) }} & {{ firstName(opposites.memberB.name) }}
        </p>
        <p class="font-display shrink-0 text-3xl font-extrabold">
          {{ Math.round(opposites.similarityPercent) }}%
        </p>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { isDefined } from "../../../../../lib/checks/checks.js";
import { type MemberPairSimilarity } from "../../../statistics/types";
import FitText from "../FitText.vue";
import { firstName } from "@/common/memberName";

defineProps<{
  twins: MemberPairSimilarity;
  opposites: MemberPairSimilarity | undefined;
  countNoun: string;
}>();
</script>
