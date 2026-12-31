import { type WorkDisplay, type WorkFact } from "../types";
import { asVideoGame, videoGameReleaseYear } from "./data";
import { hasElements, hasValue, isDefined } from "@/../lib/checks/checks";
import { listLabel } from "@/common/listLabel";
import { formatDate } from "@/common/workDisplay";

const listFormat = new Intl.ListFormat("en", { type: "conjunction" });

export const videoGameDisplay: WorkDisplay = {
  subtitle: (data) => {
    const year = videoGameReleaseYear(asVideoGame(data));
    return isDefined(year) ? String(year) : undefined;
  },
  metaLine: (data) => {
    const game = asVideoGame(data);
    if (!isDefined(game)) return undefined;
    const parts = [listFormat.format(game.developers), listLabel(game.genres)].filter(hasValue);
    return hasElements(parts) ? parts.join(" · ") : undefined;
  },
  // Only the full shape carries the summary.
  overview: (data) => {
    const game = asVideoGame(data);
    return isDefined(game) && "summary" in game ? game.summary : undefined;
  },
  facts: (data) => {
    const game = asVideoGame(data);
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
