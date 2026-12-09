import { type WorkDisplay, type WorkFact } from "../types";
import { asGame, gameReleaseYear } from "./data";
import { hasElements, hasValue, isDefined } from "@/../lib/checks/checks";
import { formatDate } from "@/common/workDisplay";

const listFormat = new Intl.ListFormat("en", { type: "conjunction" });

export const gameDisplay: WorkDisplay = {
  subtitle: (data) => {
    const year = gameReleaseYear(asGame(data));
    return isDefined(year) ? String(year) : undefined;
  },
  metaLine: (data) => {
    const game = asGame(data);
    if (!isDefined(game)) return undefined;
    const parts = [listFormat.format(game.developers), game.genres.join(", ")].filter(hasValue);
    return hasElements(parts) ? parts.join(" · ") : undefined;
  },
  // Only the full shape carries the summary.
  overview: (data) => {
    const game = asGame(data);
    return isDefined(game) && "summary" in game ? game.summary : undefined;
  },
  facts: (data) => {
    const game = asGame(data);
    if (!isDefined(game)) return [];
    const facts: WorkFact[] = [];
    if (hasValue(game.releaseDate)) {
      facts.push({ label: "Release date", value: formatDate(game.releaseDate) });
    }
    if (hasElements(game.publishers)) {
      facts.push({
        label: game.publishers.length === 1 ? "Publisher" : "Publishers",
        value: listFormat.format(game.publishers),
      });
    }
    if (hasElements(game.platforms)) {
      facts.push({
        label: game.platforms.length === 1 ? "Platform" : "Platforms",
        value: listFormat.format(game.platforms),
        wide: true,
      });
    }
    return facts;
  },
};
