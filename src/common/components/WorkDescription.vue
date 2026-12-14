<template>
  <div v-if="overview" class="mb-4">
    <!-- Visible text with conditional truncation -->
    <p
      ref="descriptionRef"
      class="duration-slow ease-standard text-sm text-gray-300 transition-all"
      :class="{
        'line-clamp-2': isClamped,
      }"
    >
      {{ overview }}
    </p>

    <!-- Read more button -->
    <button
      v-if="shouldShowReadMore"
      class="text-primary mt-1 text-sm transition-opacity hover:underline"
      @click="isDescriptionExpanded = !isDescriptionExpanded"
    >
      {{ isDescriptionExpanded ? "Show less" : "Read more" }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, onMounted, nextTick } from "vue";

defineProps<{
  overview: string;
}>();

// Must match the line-clamp class in the template.
const CLAMPED_LINES = 2;

const isDescriptionExpanded = ref(false);
const isMeasured = ref(false);
const shouldShowReadMore = ref(false);
const descriptionRef = ref<HTMLParagraphElement | null>(null);

// Clamped while measuring, then only if truncating is worth a "Read more" line.
const isClamped = computed(
  () => !isDescriptionExpanded.value && (!isMeasured.value || shouldShowReadMore.value),
);

// The "Read more" button takes a line of its own, so truncating only saves
// space when it hides at least two lines. Hiding one would show the same
// height of content with less of the text.
const checkDescriptionHeight = async () => {
  await nextTick();

  const element = descriptionRef.value;
  if (element && element.clientHeight > 0) {
    const lineHeight = element.clientHeight / CLAMPED_LINES;
    const hiddenLines = (element.scrollHeight - element.clientHeight) / lineHeight;
    shouldShowReadMore.value = hiddenLines > 1.5;
  }

  isMeasured.value = true;
};

onMounted(() => {
  checkDescriptionHeight().catch(console.error);
});
</script>
