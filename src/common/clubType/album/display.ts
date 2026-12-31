import { type WorkDisplay } from "../types";
import { asAlbum } from "./data";
import { hasElements, isDefined } from "@/../lib/checks/checks";
import { countLabel } from "@/common/countLabel";
import { listLabel } from "@/common/listLabel";
import { formatRuntime } from "@/common/workDisplay";

export const albumDisplay: WorkDisplay = {
  subtitle: (data) => {
    const year = asAlbum(data)?.releaseYear;
    return isDefined(year) ? String(year) : undefined;
  },
  metaLine: (data) => {
    const album = asAlbum(data);
    if (!isDefined(album)) return undefined;
    const parts: string[] = [];
    if (hasElements(album.artists)) parts.push(new Intl.ListFormat("en").format(album.artists));
    if (isDefined(album.trackCount) && album.trackCount > 0) {
      parts.push(countLabel(album.trackCount, "track"));
    }
    if (isDefined(album.runtime) && album.runtime > 0) parts.push(formatRuntime(album.runtime));
    if (hasElements(album.genres)) parts.push(listLabel(album.genres));
    return hasElements(parts) ? parts.join(" · ") : undefined;
  },
  // Deezer has no album description.
  overview: () => undefined,
};
