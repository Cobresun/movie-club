<template>
  <div>
    <Menu as="div" class="relative">
      <MenuButton
        class="text-highlight duration-fast ease-standard flex min-h-10 items-center rounded-md px-2 transition hover:bg-white/10"
        :aria-label="`More for the ${year} awards`"
      >
        <mdicon name="dots-vertical" :size="22" />
      </MenuButton>
      <transition
        enter-active-class="transition duration-fast ease-standard"
        enter-from-class="-translate-y-1 scale-95 opacity-0"
        leave-active-class="transition duration-fast ease-standard"
        leave-to-class="-translate-y-1 scale-95 opacity-0"
      >
        <MenuItems
          class="bg-lowBackground absolute top-full right-0 z-50 mt-1 origin-top-right overflow-hidden rounded-xl shadow-lg ring-1 ring-white/10 outline-hidden"
        >
          <MenuItem v-slot="{ active }">
            <button
              type="button"
              class="flex min-h-11 items-center gap-2.5 px-4 text-sm whitespace-nowrap text-red-400"
              :class="active ? 'bg-white/10' : ''"
              @click="confirming = true"
            >
              <mdicon name="delete-outline" :size="18" />Delete {{ year }} awards
            </button>
          </MenuItem>
        </MenuItems>
      </transition>
    </Menu>
    <DeleteConfirmationModal
      :show="confirming"
      :title="`Delete ${year} awards?`"
      :message="`This removes every category, nomination and vote for ${year}. It can't be undone.`"
      confirm-label="Delete"
      :loading="isDeleting"
      @cancel="confirming = false"
      @confirm="deleteYear"
    />
  </div>
</template>

<script setup lang="ts">
import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/vue";
import { ref } from "vue";
import { useRouter } from "vue-router";

import DeleteConfirmationModal from "@/common/components/DeleteConfirmationModal.vue";
import { useDeleteAwardsYear } from "@/service/useAwards";

const { clubSlug, year } = defineProps<{ clubSlug: string; year: string }>();

const router = useRouter();
const confirming = ref(false);
const { mutateAsync: deleteAwards, isLoading: isDeleting } = useDeleteAwardsYear(clubSlug, year);

// Awaited rather than given to `mutate` as a callback: deleting the club's only
// year unmounts this menu, and Vue Query drops the callbacks with it.
const deleteYear = async () => {
  try {
    await deleteAwards();
  } catch {
    return; // The mutation has already said why.
  }
  confirming.value = false;
  await router.push({ name: "Awards" });
};
</script>
