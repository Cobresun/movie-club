import { SITE_NAME, type PageHead } from "@/common/seo";

export function homePageHead(): PageHead {
  const description =
    "Start a free club with your friends for movies, books, TV, video games or albums. Score each one, compare ratings side by side, find your taste twin and run your own year-end awards.";
  return {
    path: "/",
    title: `${SITE_NAME}: Rate and review movies with your friends`,
    description,
    // WebSite is what search engines read the site's name from; it belongs on
    // the home page only.
    structuredData: (url) => ({
      "@context": "https://schema.org",
      "@graph": [
        { "@type": "WebSite", name: SITE_NAME, alternateName: "MovieClub", url },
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

export function letterboxdAlternativeHead(): PageHead {
  return {
    path: "/letterboxd-alternative",
    title: `Letterboxd alternative for friends and movie clubs | ${SITE_NAME}`,
    description:
      "Letterboxd has no groups. Movie Club is a free alternative built around them: score movies, TV, books, games and albums with friends, compare ratings, and import your Letterboxd history.",
  };
}
