import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { persistQueryClient } from "@tanstack/query-persist-client-core";
import {
  defaultShouldDehydrateQuery,
  VueQueryPlugin,
  type VueQueryPluginOptions,
} from "@tanstack/vue-query";
import { del, get, set } from "idb-keyval";
import { createPinia } from "pinia";
import { createApp } from "vue";
import { ScrollRestoration } from "vue-router/experimental";
import Toast from "vue-toastification";

import { registerGlobalComponents } from "./globalComponents";
import router from "./router";
import { scrollRestorationOptions } from "./router/scrollRestoration";
import App from "@/App.vue";
import { refetchOnMount } from "@/common/pageSession";
import { recordLandingSource } from "@/common/recordLandingSource";

import "@fontsource/poppins/300.css";
import "@fontsource/poppins/400.css";
import "@fontsource/poppins/500.css";
import "@fontsource/poppins/600.css";
import "@fontsource/poppins/700.css";
import "./assets/styles/tailwind.css";
import "vue-toastification/dist/index.css";

const vueQueryOptions: VueQueryPluginOptions = {
  queryClientConfig: {
    defaultOptions: {
      queries: {
        // useRevalidateOnReturn refetches when the page comes back into view;
        // this would also fire on every window focus, and without starting a
        // new page session.
        refetchOnWindowFocus: false,
        refetchOnMount,
        gcTime: 1000 * 60 * 60 * 24 * 7, // One week,
      },
    },
  },
  clientPersister: (queryClient) =>
    persistQueryClient({
      queryClient,
      // IndexedDB rather than localStorage: no ~5MB quota (which a large
      // club's cached lists could exceed, silently disabling persistence)
      // and no synchronous main-thread JSON serialization on every change.
      persister: createAsyncStoragePersister({
        storage: {
          getItem: async (key: string) => (await get<string>(key)) ?? null,
          setItem: (key: string, value: string) => set(key, value),
          removeItem: (key: string) => del(key),
        },
      }),
      maxAge: 1000 * 60 * 60 * 24 * 7, // One week
      // A deploy can change a response shape, and the persisted cache would
      // otherwise paint week-old data in the old shape before revalidating.
      buster: __BUILD_ID__,
      dehydrateOptions: {
        shouldDehydrateQuery: (query) => {
          // A pending query is dehydrated with its in-flight promise, which
          // the IndexedDB persister serialises to `{}`. Restoring that throws,
          // and the persister then deletes the whole cache.
          if (!defaultShouldDehydrateQuery(query)) return false;
          const [scope, name] = query.queryKey;
          // Site-wide metrics are not this browser's data to keep, and a
          // persisted copy would outlive the session that was authorised to
          // see them.
          if (scope === "admin") return false;
          // Of the member's own queries only the clubs list is kept. It is
          // what lets a cold load find its way to a club (and the route guard
          // confirm membership of it) from disk, before any request has come
          // back; see `isAssumedSignedIn` in stores/auth.ts.
          if (scope === "user") return name === "clubs";
          return true;
        },
      },
    }),
};

recordLandingSource(window.location.href, document.referrer);

const app = createApp(App);
registerGlobalComponents(app);
app
  .use(Toast, {
    position: "bottom-center",
    hideProgressBar: true,
    bodyClassName: "font-default",
    transition: "Vue-Toastification__fade",
    timeout: 3000,
  })
  .use(VueQueryPlugin, vueQueryOptions)
  .use(createPinia())
  // Must be installed before the router.
  .use(ScrollRestoration, scrollRestorationOptions(router))
  .use(router)
  .mount("#app");
