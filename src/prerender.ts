import { createSSRApp, type Component } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { renderToString } from "vue/server-renderer";

import { registerGlobalComponents } from "./globalComponents";
import { type PageHead } from "@/common/seo";
import { homePageHead, letterboxdAlternativeHead } from "@/features/clubs/seo";
import HomeView from "@/features/clubs/views/HomeView.vue";
import LetterboxdAlternativeView from "@/features/clubs/views/LetterboxdAlternativeView.vue";
import { indexedDailyGamePages } from "@/features/daily-game/seo";

/** A page worth a search result, as the build serves it. */
export interface SitePage {
  readonly head: PageHead;
  /** The page's own HTML, for the ones that are content rather than an app. */
  readonly body?: string;
}

async function renderView(view: Component): Promise<string> {
  const app = createSSRApp(view);
  registerGlobalComponents(app);
  // Only resolves links. The app's own router needs a browser to be created,
  // and a link by a name missing here is left out of the page.
  app.use(
    createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: "/play", name: "DailyGames", component: {} },
        { path: "/credits", name: "Credits", component: {} },
        { path: "/:path(.*)*", component: {} },
      ],
    }),
  );
  return renderToString(app);
}

/**
 * Every page the build serves with its own head and lists in the sitemap
 * (`scripts/sitePages.ts`). Runs in Node during the build, so a view rendered
 * here can't touch the browser or open the auth store during setup.
 */
export async function sitePages(): Promise<SitePage[]> {
  return [
    { head: homePageHead(), body: await renderView(HomeView) },
    {
      head: letterboxdAlternativeHead(),
      body: await renderView(LetterboxdAlternativeView),
    },
    ...indexedDailyGamePages().map((head) => ({ head })),
  ];
}
