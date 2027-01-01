/** The site's name, in browser tabs, search results and link previews. */
export const SITE_NAME = "Movie Club";

/** What a search engine or link preview shows for one page the build serves with its own head. */
export interface PageHead {
  readonly path: string;
  readonly title: string;
  readonly description: string;
  /**
   * Netlify path pattern of the page's near-copies, like `/game/:date`. They are
   * served with this page's head, canonical URL included, so search engines
   * count them as this page.
   */
  readonly variantsPath?: string;
  /** schema.org JSON-LD for the page, given its absolute URL. */
  readonly structuredData?: (url: string) => Record<string, unknown>;
}
