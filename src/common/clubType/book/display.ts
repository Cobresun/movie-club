import { type WorkDisplay } from "../types";
import { asBook } from "./data";
import { isDefined } from "@/../lib/checks/checks";
import { countLabel } from "@/common/countLabel";
import { listLabel } from "@/common/listLabel";

export const bookDisplay: WorkDisplay = {
  subtitle: (data) => {
    const year = asBook(data)?.firstPublishYear;
    return isDefined(year) ? String(year) : undefined;
  },
  metaLine: (data) => {
    const book = asBook(data);
    if (!isDefined(book)) return undefined;
    const parts: string[] = [];
    if (book.authors.length > 0) parts.push(listLabel(book.authors));
    if (isDefined(book.numberOfPages) && book.numberOfPages > 0) {
      parts.push(countLabel(book.numberOfPages, "page"));
    }
    return parts.length > 0 ? parts.join(" · ") : undefined;
  },
  overview: (data) => asBook(data)?.description,
};
