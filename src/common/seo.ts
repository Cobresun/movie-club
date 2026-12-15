import { indexedDailyGamePages } from "@/features/daily-game/seo";

/** What a search engine or link preview shows for one page the build serves with its own head. */
export interface PageHead {
  readonly path: string;
  readonly title: string;
  readonly description: string;
  /** schema.org JSON-LD for the page, given its absolute URL. */
  readonly structuredData?: (url: string) => Record<string, unknown>;
}

const SITE_NAME = "Movie Club";

export function homePageHead(): PageHead {
  const description =
    "Start a free movie, book or TV club with your friends. Score what you watch, compare ratings side by side, find your taste twin and run your own year-end awards.";
  return {
    path: "/",
    title: `${SITE_NAME}: Rate and review movies with your friends`,
    description,
    // WebSite is what search engines read the site's name from; it belongs on
    // the home page only.
    structuredData: (url) => ({
      "@context": "https://schema.org",
      "@graph": [
        { "@type": "WebSite", name: SITE_NAME, url },
        {
          "@type": "WebApplication",
          name: SITE_NAME,
          description,
          url,
          applicationCategory: "EntertainmentApplication",
          operatingSystem: "Any",
          isAccessibleForFree: true,
          offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        },
      ],
    }),
  };
}

/**
 * The pages worth a search result, each served by the build with its own head
 * (`scripts/sitePages.ts`) and listed in the sitemap.
 */
export function indexedPages(): PageHead[] {
  return [homePageHead(), ...indexedDailyGamePages()];
}
