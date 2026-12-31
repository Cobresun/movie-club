import mdiVue from "mdi-vue/v3";
import { TransitionGroup, type App } from "vue";

import LazyLoad from "./directives/LazyLoad";
import Reveal from "./directives/Reveal";
import { icons } from "./icons";
import EmptyState from "@/common/components/EmptyState.vue";
import Loading from "@/common/components/LoadingSpinner.vue";
import PageHeader from "@/common/components/PageHeader.vue";
import VAvatar from "@/common/components/VAvatar.vue";
import VBackdrop from "@/common/components/VBackdrop.vue";
import VBtn from "@/common/components/VBtn.vue";
import VModal from "@/common/components/VModal.vue";
import VSelect from "@/common/components/VSelect.vue";
import VSwitch from "@/common/components/VSwitch.vue";
import VTextField from "@/common/components/VTextField.vue";

/** The components, directives and icons every template can use without importing them. */
export function registerGlobalComponents(app: App) {
  app
    .component("v-avatar", VAvatar)
    .component("v-backdrop", VBackdrop)
    .component("v-btn", VBtn)
    .component("v-select", VSelect)
    .component("v-switch", VSwitch)
    .component("v-text-field", VTextField)
    .component("loading-spinner", Loading)
    .component("v-modal", VModal)
    .component("page-header", PageHeader)
    .component("empty-state", EmptyState)
    // Registered by name so VueDraggableNext's `component` prop can resolve it
    // and render the TransitionGroup as its own root element (see ListItems).
    .component("DraggableTransitionGroup", TransitionGroup)
    .directive("lazy-load", LazyLoad)
    .directive("reveal", Reveal)
    .use(mdiVue, { icons });
}
