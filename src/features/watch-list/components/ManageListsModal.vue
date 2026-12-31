<template>
  <v-modal v-if="show" label="Manage Lists" size="default" z-index="50" @close="emit('close')">
    <div class="flex flex-col gap-4">
      <h2 class="text-xl font-bold text-white">Manage Lists</h2>

      <div class="flex items-center gap-2">
        <input
          v-model="newListTitle"
          class="bg-background focus:border-primary min-w-0 flex-1 rounded-md border-2 border-slate-600 p-2 text-sm text-white outline-hidden"
          placeholder="New list name…"
          aria-label="New list name"
          @keyup.enter="confirmCreateList"
        />
        <v-btn :disabled="!hasValue(newListTitle.trim())" @click="confirmCreateList">
          <mdicon name="plus" :size="16" class="mr-1" />
          Create
        </v-btn>
      </div>

      <VueDraggableNext
        v-model="draggableLists"
        tag="div"
        class="flex flex-col gap-2"
        handle=".list-drag-handle"
        :animation="200"
        :force-fallback="true"
        :fallback-on-body="true"
        @end="onListsReordered"
      >
        <div
          v-for="list in draggableLists"
          :key="list.id"
          class="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/40 p-3"
          :class="{ 'opacity-50': isPendingList(list) }"
          :aria-busy="isPendingList(list)"
        >
          <span
            class="list-drag-handle cursor-grab text-slate-400 hover:text-slate-200"
            role="img"
            aria-label="Drag to reorder"
            title="Drag to reorder"
          >
            <mdicon name="drag" :size="18" />
          </span>

          <template v-if="renamingListId === list.id">
            <input
              v-model="renameTitle"
              class="bg-background focus:border-primary min-w-0 flex-1 rounded-md border-2 border-slate-600 p-1 text-sm text-white outline-hidden"
              :aria-label="`New name for ${list.title}`"
              @keyup.enter="confirmRename(list.id)"
              @keyup.escape="cancelRename"
            />
            <v-btn :disabled="!hasValue(renameTitle.trim())" @click="confirmRename(list.id)">
              Save
            </v-btn>
            <v-btn @click="cancelRename">Cancel</v-btn>
          </template>
          <template v-else>
            <span class="min-w-0 flex-1 truncate text-white">{{ list.title }}</span>
            <span class="shrink-0 text-sm text-slate-400">({{ list.itemCount }})</span>
            <button
              class="shrink-0 text-slate-400 enabled:hover:text-white"
              :disabled="isPendingList(list)"
              title="Rename"
              :aria-label="`Rename ${list.title}`"
              @click="startRename(list)"
            >
              <mdicon name="pencil" :size="18" />
            </button>
            <button
              class="shrink-0 text-slate-400 enabled:hover:text-red-400"
              :disabled="isPendingList(list)"
              title="Delete"
              :aria-label="`Delete ${list.title}`"
              @click="deletingListId = list.id"
            >
              <mdicon name="trash-can-outline" :size="18" />
            </button>
          </template>
        </div>
      </VueDraggableNext>
    </div>
  </v-modal>

  <!-- Stacks above the manage modal via its own z-index="60" -->
  <DeleteConfirmationModal
    :show="isDefined(deletingListId) && isDefined(club)"
    title="Delete list"
    :message="deleteMessage"
    @cancel="deletingListId = undefined"
    @confirm="confirmDeleteList"
  />
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, watch } from "vue";
import { VueDraggableNext } from "vue-draggable-next";

import { hasValue, isDefined } from "../../../../lib/checks/checks";
import { ClubListSummary } from "../../../../lib/types/lists";
import { clubTypeConfig } from "@/common/clubType";
import DeleteConfirmationModal from "@/common/components/DeleteConfirmationModal.vue";
import { useClub } from "@/service/useClub";
import {
  isPendingList,
  useClubLists,
  useCreateList,
  useDeleteList,
  useRenameList,
  useReorderClubLists,
} from "@/service/useList";

const { show, clubSlug } = defineProps<{
  show: boolean;
  clubSlug: string;
}>();

const emit = defineEmits<{
  (e: "close"): void;
}>();

const { data: lists } = useClubLists(clubSlug);

// VueDraggableNext's local copy. A watch rather than a computed, because a drop
// has to replace the array before the reorder reaches the query cache.
const draggableLists = ref<ClubListSummary[]>([]);
watch(
  () => lists.value ?? [],
  (next) => {
    draggableLists.value = [...next];
  },
  { immediate: true },
);

const { mutate: reorderClubLists } = useReorderClubLists(clubSlug);
const onListsReordered = () => {
  reorderClubLists(draggableLists.value.map((l) => l.id));
};

const newListTitle = shallowRef("");
const { mutate: createList } = useCreateList(clubSlug);
const confirmCreateList = () => {
  const title = newListTitle.value.trim();
  if (!hasValue(title)) return;
  createList(title);
  newListTitle.value = "";
};

const renamingListId = shallowRef<string>();
const renameTitle = shallowRef("");
const { mutate: renameList } = useRenameList(clubSlug);
const startRename = (list: ClubListSummary) => {
  renamingListId.value = list.id;
  renameTitle.value = list.title;
};
const confirmRename = (listId: string) => {
  const title = renameTitle.value.trim();
  if (!hasValue(title)) return;
  renameList({ listId, title });
  renamingListId.value = undefined;
};
const cancelRename = () => {
  renamingListId.value = undefined;
};

const { data: club } = useClub(() => clubSlug);
const deleteMessage = computed(() =>
  isDefined(club.value)
    ? `Are you sure? ${clubTypeConfig(club.value.type).pluralLabel} on this list will not be deleted from the club.`
    : "",
);
const deletingListId = shallowRef<string>();
const { mutate: deleteList } = useDeleteList(clubSlug);
const confirmDeleteList = () => {
  if (!isDefined(deletingListId.value)) return;
  deleteList(deletingListId.value);
  deletingListId.value = undefined;
};
</script>
