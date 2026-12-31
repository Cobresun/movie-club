import { type Component } from "vue";

import { isDefined } from "@/../lib/checks/checks";
import { WorkType } from "@/../lib/types/generated/db";
import { type WorkDataSummary } from "@/../lib/types/lists";
import { asBook } from "@/common/clubType/book/data";
import { asMovie } from "@/common/clubType/movie/data";
import { asTv } from "@/common/clubType/tv/data";
import BookDetails from "@/common/components/book/BookDetails.vue";
import MovieDetails from "@/common/components/movie/MovieDetails.vue";
import MovieLinks from "@/common/components/movie/MovieLinks.vue";
import MovieRating from "@/common/components/movie/MovieRating.vue";
import TvDetails from "@/common/components/tv/TvDetails.vue";

interface WorkDetailsLayout {
  /** Whether `details`, `rating` or `links` has anything to show for the work. */
  hasDetails?: (data: WorkDataSummary | undefined) => boolean;
  /** Labelled facts laid into the drawer's Details grid, for media whose facts
   * are more than the plain text `workFacts` lists. */
  details?: Component;
  /** An outside rating, hidden until the reader has scored the work. */
  rating?: Component;
  /** Links to the work elsewhere. */
  links?: Component;
}

/** What the details drawer shows for a work beyond what every type has. */
export const WORK_DETAILS_LAYOUTS: Record<WorkType, WorkDetailsLayout> = {
  [WorkType.MOVIE]: {
    hasDetails: (data) => isDefined(asMovie(data)),
    details: MovieDetails,
    rating: MovieRating,
    links: MovieLinks,
  },
  [WorkType.BOOK]: {
    hasDetails: (data) => {
      const book = asBook(data);
      return isDefined(book) && (isDefined(book.firstPublishYear) || book.subjects.length > 0);
    },
    details: BookDetails,
  },
  [WorkType.TV]: {
    hasDetails: (data) => isDefined(asTv(data)),
    details: TvDetails,
  },
  [WorkType.VIDEO_GAME]: {},
  [WorkType.ALBUM]: {},
};
