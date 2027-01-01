import { isDefined } from "@/../lib/checks/checks";
import { clubTypeDailyGame, dailyGameClubTypes, type DailyGameConfig } from "@/common/clubType";
import { type PageHead } from "@/common/seo";
import { archivePath, puzzlePath } from "@/features/daily-game/archive";
import { formatPuzzleDate } from "@/features/daily-game/game";

export function gamePageHead(game: DailyGameConfig): PageHead {
  return {
    path: game.path,
    variantsPath: puzzlePath(game, ":date"),
    title: `${game.name}: ${game.headline}`,
    description: game.description,
    structuredData: (url) => ({
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: game.name,
      alternateName: game.headline,
      description: game.description,
      url,
      applicationCategory: "GameApplication",
      operatingSystem: "Any",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    }),
  };
}

export function archivePageHead(game: DailyGameConfig): PageHead {
  return {
    path: archivePath(game),
    title: `${game.name} archive: play past puzzles`,
    description: `Missed a day of ${game.name}? Every past puzzle is here to play. ${game.tagline}`,
  };
}

export function pastPuzzleTitle(game: DailyGameConfig, date: string): string {
  return `${game.name}: ${formatPuzzleDate(date)}`;
}

/**
 * The daily game pages worth a search result, each served by the build with
 * its own head (`scripts/sitePages.ts`). A past day's puzzle is not
 * one of them: it is the same board as the game's own page, so it is served as
 * a variant of that.
 */
export function indexedDailyGamePages(): PageHead[] {
  return dailyGameClubTypes().flatMap((clubType) => {
    const game = clubTypeDailyGame(clubType);
    return isDefined(game) ? [gamePageHead(game), archivePageHead(game)] : [];
  });
}
