<template>
  <div>
    <RandomPickerModal
      v-if="randomPickerOpen"
      :items="draggableItems"
      :other-lists="otherLists"
      @close="randomPickerOpen = false"
      @make-next="onMakeNext"
      @move-to-list="onMoveToList"
    />
    <WorkGridSkeleton
      v-if="isListPending"
      class="my-4"
      :count="6"
      role="status"
      aria-label="Loading items"
    />
    <empty-state
      v-else-if="!items || items.length === 0"
      title="Empty list"
      description="Add items to this list to see them here."
    />
    <template v-else>
      <div class="w-full">
        <!-- The TransitionGroup IS the draggable's root element (via the
             component prop — a NESTED transition-group breaks the library's
             child-index math): SortableJS owns drag-move animation, the
             TransitionGroup owns enter/leave and the FLIP reflow on
             add/remove. componentData replaces $attrs on the rendered
             element, so the grid classes live there. -->
        <VueDraggableNext
          v-model="draggableItems"
          component="DraggableTransitionGroup"
          :component-data="{
            props: { tag: 'div', name: 'list-item' },
            attrs: {
              class: 'my-4 grid grid-cols-auto justify-items-center gap-4',
            },
          }"
          :delay="150"
          :delay-on-touch-only="true"
          :animation="200"
          :fallback-on-body="true"
          handle=".drag-handle"
          filter=".no-drag"
          :prevent-on-filter="false"
          :move="onDragMove"
          @end="onDragEnd"
        >
          <div
            v-for="item in draggableItems"
            :key="item.id"
            class="relative"
            :class="{ 'no-drag': item.id === nextWorkId }"
          >
            <WorkPosterCard
              :title="item.title"
              :poster-url="item.imageUrl ?? ''"
              :loading="isPending(item.id)"
              :show-drag-handle="item.id !== nextWorkId && !isPending(item.id)"
              :highlighted="item.id === nextWorkId"
              :selectable="!isPending(item.id)"
              :class="{ 'card-pulse': item.id === pulseId }"
              @select="emit('select', item.id)"
              @animationend="onPulseEnd"
            >
              <div
                v-if="isDefined(adderFor(item))"
                class="flex items-center justify-center gap-1.5 text-xs text-slate-400"
                :title="`Added by ${adderFor(item)?.name}`"
              >
                <VAvatar
                  :src="adderFor(item)?.image"
                  :name="adderFor(item)?.name ?? ''"
                  :size="18"
                />
                <span class="truncate">{{ adderFor(item)?.name }}</span>
              </div>
            </WorkPosterCard>
            <span
              v-if="item.id === nextWorkId"
              class="bg-highlightBackground pointer-events-none absolute top-2 left-2 z-10 flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold text-slate-900 shadow"
            >
              <mdicon name="pin" :size="14" />
              Up next
            </span>
          </div>
        </VueDraggableNext>
      </div>
      <ListItemDetailsDrawer
        v-if="isDefined(selectedItem)"
        :movie="selectedItem"
        :club-slug="props.clubSlug"
        :is-next-work="selectedItem.id === nextWorkId"
        :can-review="canReview && listId !== reviewsListId"
        :other-lists="otherLists"
        :members="members"
        :added-by-member="adderFor(selectedItem)"
        @close="emit('deselect')"
        @review="
          onReview(selectedItem.id);
          emit('deselect');
        "
        @set-next-work="onSetNextWatch(selectedItem.id)"
        @clear-next-work="clearNextWork()"
        @delete="
          onDelete(selectedItem.id);
          emit('deselect');
        "
        @move-to-list="(destId) => onMoveFromDrawer(destId)"
        @change-added-by="onChangeAddedBy"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, toRefs, watch } from "vue";
import { VueDraggableNext } from "vue-draggable-next";
import { useRouter } from "vue-router";

import { hasValue, isDefined } from "../../../../lib/checks/checks";
import { Member } from "../../../../lib/types/club";
import { DetailedWorkListItem } from "../../../../lib/types/lists";
import ListItemDetailsDrawer from "./ListItemDetailsDrawer.vue";
import RandomPickerModal from "./RandomPickerModal.vue";
import VAvatar from "@/common/components/VAvatar.vue";
import WorkGridSkeleton from "@/common/components/WorkGridSkeleton.vue";
import WorkPosterCard from "@/common/components/WorkPosterCard.vue";
import {
  OPTIMISTIC_WORK_ID,
  useClearNextWork,
  useDeleteListItem,
  useList,
  useMoveListItem,
  useNextWork,
  useReorderList,
  useSetNextWork,
  useUpdateAddedBy,
} from "@/service/useList";

// A freshly-added item is optimistic until the add settles and the list
// refetches with its real id; acting on it would send "temp" as a work id.
const isPending = (workId: string) => workId === OPTIMISTIC_WORK_ID;

const props = defineProps<{
  clubSlug: string;
  listId: string;
  otherLists: { id: string; title: string }[];
  members: Member[];
  reviewsListId?: string;
  randomPickerOpen?: boolean;
  selectedItemId: string | null;
  visibleIds?: Set<string> | null;
}>();

const emit = defineEmits<{
  "update:randomPickerOpen": [value: boolean];
  select: [workId: string];
  deselect: [];
}>();

const { listId } = toRefs(props);
const { data: items, isPending: isListPending } = useList(props.clubSlug, listId);

const canReview = computed(() => hasValue(props.reviewsListId));

const memberById = computed(() => new Map(props.members.map((m) => [m.id, m])));
const adderFor = (item: DetailedWorkListItem) =>
  hasValue(item.addedBy) ? memberById.value.get(item.addedBy) : undefined;

const { data: nextWorkId } = useNextWork(props.clubSlug);
const { mutate: setNextWork } = useSetNextWork(props.clubSlug);
const { mutate: clearNextWork } = useClearNextWork(props.clubSlug);
const { mutate: reorderList } = useReorderList(props.clubSlug, props.listId);

// Local mirror for VueDraggableNext — it needs to own the array to mutate it.
// When filters are active, visibleIds is the set of matching work ids (computed
// across all lists by the shared SearchFilterBar); null means show everything.
// Partial reorders on a filtered set are handled correctly by the server.
const draggableItems = ref<DetailedWorkListItem[]>([]);
watch(
  [items, () => props.visibleIds],
  ([next, visibleIds]) => {
    const all = next ? [...next] : [];
    draggableItems.value = visibleIds ? all.filter((i) => visibleIds.has(i.id)) : all;
  },
  { immediate: true },
);

const { mutate: deleteItem } = useDeleteListItem(props.clubSlug, props.listId);
const { mutate: moveItem } = useMoveListItem(props.clubSlug);
const { mutate: updateAddedBy } = useUpdateAddedBy(props.clubSlug, props.listId);
const router = useRouter();

// The card just promoted to next up, or just dropped after a drag, glows once
// so the eye can find where it landed.
const pulseId = ref<string>();

const pulse = (workId: string | undefined) => {
  pulseId.value = undefined;
  void nextTick().then(() => {
    pulseId.value = workId;
  });
};

const onPulseEnd = (event: AnimationEvent) => {
  if (event.target === event.currentTarget) pulseId.value = undefined;
};

const onSetNextWatch = (workId: string) => {
  if (isPending(workId)) return;
  pulse(workId);
  setNextWork(workId);
  const newOrder = [
    workId,
    ...draggableItems.value.filter((i) => i.id !== workId).map((i) => i.id),
  ];
  reorderList(newOrder);
};

const onDragMove = (evt: { relatedContext: { index: number } }) => {
  if (hasValue(nextWorkId.value) && evt.relatedContext.index === 0) return false;
};

const onDragEnd = (event: { newIndex?: number; oldIndex?: number }) => {
  if (event.newIndex !== event.oldIndex && isDefined(event.newIndex)) {
    pulse(draggableItems.value[event.newIndex]?.id);
  }
  reorderList(draggableItems.value.map((i) => i.id));
};

const onDelete = (workId: string) => {
  if (isPending(workId)) return;
  deleteItem(workId);
};

const onMove = (workId: string, destinationListId: string) => {
  if (destinationListId === "" || isPending(workId)) return;
  moveItem({
    sourceListId: props.listId,
    destinationListId,
    workId,
  });
};

const onChangeAddedBy = (userId: string | undefined) => {
  if (selectedItem.value === undefined || isPending(selectedItem.value.id)) return;
  updateAddedBy({ workId: selectedItem.value.id, userId });
};

const randomPickerOpen = computed({
  get: () => props.randomPickerOpen ?? false,
  set: (val) => emit("update:randomPickerOpen", val),
});

const selectedItem = computed(() =>
  props.selectedItemId === null
    ? undefined
    : draggableItems.value.find((i) => i.id === props.selectedItemId),
);

const onMoveFromDrawer = (destinationListId: string) => {
  if (selectedItem.value === undefined) return;
  onMove(selectedItem.value.id, destinationListId);
  emit("deselect");
};

const onMakeNext = (item: DetailedWorkListItem) => {
  onSetNextWatch(item.id);
  randomPickerOpen.value = false;
};

const onMoveToList = ({
  item,
  listId: destinationListId,
}: {
  item: DetailedWorkListItem;
  listId: string;
}) => {
  onMove(item.id, destinationListId);
  randomPickerOpen.value = false;
};

const onReview = (workId: string) => {
  if (!hasValue(props.reviewsListId) || isPending(workId)) return;
  // The move lands the work on the reviews page optimistically, so there is
  // nothing to wait for before going there.
  moveItem({
    sourceListId: props.listId,
    destinationListId: props.reviewsListId,
    workId,
  });
  router.push({ name: "Reviews" }).catch(console.error);
};
</script>

<style scoped>
.list-item-enter-active {
  transition:
    opacity var(--motion-base) var(--ease-standard),
    transform var(--motion-base) var(--ease-emphasized);
}

/* Leaving cards pop out of the grid flow so the remaining cards FLIP into
   their new positions via the -move transition. */
.list-item-leave-active {
  position: absolute;
  transition:
    opacity var(--motion-base) var(--ease-standard),
    transform var(--motion-base) var(--ease-standard);
}

.list-item-enter-from,
.list-item-leave-to {
  opacity: 0;
  transform: scale(0.9);
}

.list-item-move {
  transition: transform var(--motion-slow) var(--ease-emphasized);
}

/* On the card, not its grid cell: the cell's transform belongs to the FLIP
   move above, and an animation would override it. */
.card-pulse {
  animation: card-pulse 700ms var(--ease-emphasized);
}

@keyframes card-pulse {
  30% {
    transform: scale(1.05);
    box-shadow: 0 0 0 6px rgba(177, 160, 5, 0.45);
  }
  100% {
    transform: scale(1);
    box-shadow: 0 0 0 0 rgba(177, 160, 5, 0);
  }
}
</style>
