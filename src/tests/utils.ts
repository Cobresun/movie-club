import * as mdijs from "@mdi/js";
import { type TestingPinia, createTestingPinia } from "@pinia/testing";
import { VueQueryPlugin } from "@tanstack/vue-query";
import userEvent from "@testing-library/user-event";
import { type RenderOptions, render as testingLibraryRender } from "@testing-library/vue";
import mdiVue from "mdi-vue/v3";
import { TransitionGroup, createApp } from "vue";
import { type RouteLocationMatched, useRoute } from "vue-router";
import Toast, { EventBus } from "vue-toastification";

import PiniaStoreHelperTest from "./PiniaStoreHelper.test.vue";
import EmptyState from "@/common/components/EmptyState.vue";
import LoadingSpinner from "@/common/components/LoadingSpinner.vue";
import PageHeader from "@/common/components/PageHeader.vue";
import VAvatar from "@/common/components/VAvatar.vue";
import VBackdrop from "@/common/components/VBackdrop.vue";
import VBtn from "@/common/components/VBtn.vue";
import VModal from "@/common/components/VModal.vue";
import VSelect from "@/common/components/VSelect.vue";
import VSwitch from "@/common/components/VSwitch.vue";
import VTextField from "@/common/components/VTextField.vue";
import LazyLoad from "@/directives/LazyLoad";
import Reveal from "@/directives/Reveal";
import memberData from "@/mocks/data/member.json";
import { useAuthStore } from "@/stores/auth";

/**
 * Toast options that keep a render's toasts to itself. By default every
 * installed plugin shows every toast, in a container that outlives its test.
 */
const isolatedToasts = () => {
  const container = document.createElement("div");
  document.body.append(container);
  onTestFinished(() => container.remove());
  return { container, eventBus: new EventBus() };
};

export const render = <C>(component: C, options: Partial<RenderOptions<C>> = {}) => {
  const user = userEvent.setup();
  const pinia = createTestingPinia();
  testingLibraryRender(PiniaStoreHelperTest, {
    global: { plugins: [VueQueryPlugin, pinia] },
  });
  return {
    ...testingLibraryRender(component, {
      ...options,
      global: {
        ...options.global,
        components: {
          // Mirror the global components registered in src/main.ts so view
          // tests render real markup instead of unresolved custom elements.
          "v-avatar": VAvatar,
          "v-backdrop": VBackdrop,
          "v-btn": VBtn,
          "v-select": VSelect,
          "v-switch": VSwitch,
          "v-text-field": VTextField,
          "empty-state": EmptyState,
          "loading-spinner": LoadingSpinner,
          "v-modal": VModal,
          "page-header": PageHeader,
          DraggableTransitionGroup: TransitionGroup,
          ...options.global?.components,
        },
        plugins: [
          // Disable query retries so error-path tests surface the error state
          // immediately instead of racing the default 3× exponential backoff.
          [
            VueQueryPlugin,
            { queryClientConfig: { defaultOptions: { queries: { retry: false } } } },
          ],
          pinia,
          [mdiVue, { icons: mdijs }],
          [Toast, isolatedToasts()],
        ],
        directives: { "lazy-load": LazyLoad, reveal: Reveal },
        stubs: {
          // Render router-links as real anchors rather than VTU's
          // `<router-link-stub>`: that keeps the link's slot content in the
          // accessibility tree, so tests query navigation by role and name
          // instead of counting stub elements. A path given as a string
          // becomes the href, so a test can read where a link goes.
          "router-link": {
            props: ["to"],
            template: "<a :href=\"typeof to === 'string' ? to : '#'\"><slot /></a>",
          },
          "router-view": true,
          // VTU's own stub drops the children's wrapper, and vue-toastification
          // keeps its toasts in a transition group: this keeps them findable.
          "transition-group": {
            props: ["tag"],
            template: '<component :is="tag" v-if="tag"><slot /></component><slot v-else />',
          },
          ...(Array.isArray(options.global?.stubs)
            ? Object.fromEntries(options.global.stubs.map((s: string) => [s, true]))
            : options.global?.stubs),
        },
      },
    }),
    user,
    pinia,
  };
};

export class MockMediaQueryList extends EventTarget implements MediaQueryList {
  onchange: ((this: MediaQueryList, ev: MediaQueryListEvent) => unknown) | null = null;
  constructor(
    public readonly matches: boolean,
    public readonly media: string,
  ) {
    super();
  }
  addListener(): void {}
  removeListener(): void {}
}

/**
 * Points `useIsDesktop`'s media query at a viewport. It reads `matchMedia` in
 * `onMounted`, so call this before `render` — the shared setup resets it to
 * mobile between tests.
 */
export const setViewport = (isDesktop: boolean) => {
  vi.mocked(window.matchMedia).mockImplementation(
    (media: string) => new MockMediaQueryList(isDesktop, media),
  );
};

/** Brings the page back into view, as switching back to its tab or app does. */
export const returnToPage = () => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  document.dispatchEvent(new Event("visibilitychange"));
};

/**
 * Signs the mock member (`src/mocks/data/member.json`) in on a rendered
 * component's Pinia instance, so tests can exercise the paths that depend on
 * who is logged in — owning a comment, having scored a work.
 *
 * Call it with the `pinia` that `render` returns; components read the user
 * reactively, so state that only appears once signed in needs an `await
 * screen.findBy…` rather than a synchronous `getBy…`.
 */
export const logIn = (pinia: TestingPinia) => {
  const authStore = useAuthStore(pinia);
  // Both are readonly on the real store; testing pinia makes them writable.
  Object.assign(authStore, {
    user: {
      id: memberData.id,
      email: memberData.email,
      name: memberData.name,
      image: memberData.image,
      createdAt: new Date(),
      updatedAt: new Date(),
      emailVerified: true,
    },
    isLoggedIn: true,
  });
  // Views that mutate the profile call `refreshSession()` in a mutation's
  // `onSettled` and chain onto it; a bare testing-pinia action stub returns
  // undefined, so the chained `.catch()` would throw.
  vi.mocked(authStore.refreshSession).mockResolvedValue(undefined);
};

/**
 * Runs a composable in an app scope and hands back what it returned, so a
 * service test can assert on the composable's own refs instead of rendering a
 * component and reading its template back. Installs the same plugins `render`
 * does — Pinia for the stores composables read, Vue Query for the queries they
 * build, Toast for the mutations that report failures.
 *
 * The callback runs inside `setup()`, so it can also seed store state before
 * calling the composable under test.
 */
export const withSetup = <T>(composable: () => T) => {
  const pinia = createTestingPinia();
  const results: T[] = [];

  const app = createApp({
    setup() {
      results.push(composable());
      return () => null;
    },
  });
  app.use(pinia);
  // Disable query retries so error-path tests surface the error state
  // immediately instead of racing the default 3x exponential backoff.
  app.use(VueQueryPlugin, {
    queryClientConfig: { defaultOptions: { queries: { retry: false } } },
  });
  app.use(Toast, isolatedToasts());
  app.mount(document.createElement("div"));

  return {
    result: results[0],
    pinia,
    unmount: () => {
      app.unmount();
    },
  };
};

const createMatchedRoute = (name: string | undefined): RouteLocationMatched => ({
  path: "",
  redirect: undefined,
  name,
  meta: {},
  aliasOf: undefined,
  beforeEnter: undefined,
  props: { default: false },
  children: [],
  instances: {},
  leaveGuards: new Set(),
  updateGuards: new Set(),
  enterCallbacks: {},
  components: {},
  mods: {},
});

/**
 * Points the mocked `useRoute()` at a club section, for the components that
 * resolve the active tab from `matched` (see `common/clubSections`). Pass the
 * matched record names outermost-first — the club router view, then the
 * section, then any nested route.
 */
export const setRouteMatched = (...names: (string | undefined)[]) => {
  useRoute().matched = names.map(createMatchedRoute);
};
