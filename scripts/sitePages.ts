import * as path from "path";
import { runnerImport, type Plugin } from "vite";

import { isDefined, isString } from "../lib/checks/checks.js";
import type * as Seo from "../src/common/seo";
import { type PageHead } from "../src/common/seo";

/** Where the copies of `index.html` go, apart from any route a static file could shadow. */
const PAGES_DIR = "pages";

const escapeAttribute = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

// The tags a page's own head replaces: the site-wide title, description and
// link preview `index.html` carries for every other route.
const SITE_HEAD_TAGS = [
  /[ \t]*<title>[\s\S]*?<\/title>[ \t]*\n?/g,
  /[ \t]*<meta\s+name="description"[^>]*>[ \t]*\n?/g,
  /[ \t]*<meta\s+(?:property|name)="(?:og|twitter):[^"]*"[^>]*>[ \t]*\n?/g,
];

function pageHeadTags(page: PageHead, origin: string): string {
  const url = `${origin}${page.path}`;
  const title = escapeAttribute(page.title);
  const description = escapeAttribute(page.description);
  const image = `${origin}/android-chrome-512x512.png`;
  const tags = [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    `<link rel="canonical" href="${url}" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${image}" />`,
    `<meta property="og:site_name" content="Movie Club" />`,
    `<meta name="twitter:card" content="summary" />`,
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${description}" />`,
  ];
  if (isDefined(page.structuredData)) {
    // `<` escaped so no string in the data can close the script element.
    const json = JSON.stringify(page.structuredData(url)).replaceAll("<", "\\u003c");
    tags.push(`<script type="application/ld+json">${json}</script>`);
  }
  return tags.map((tag) => `    ${tag}\n`).join("");
}

/** `index.html` with `page`'s own title, description, canonical URL and link preview. */
export function pageHtml(indexHtml: string, page: PageHead, origin: string): string {
  const withoutSiteHead = SITE_HEAD_TAGS.reduce((html, tag) => html.replace(tag, ""), indexHtml);
  // A replacer function, so no `$` sequence in the page's text is read as a pattern.
  return withoutSiteHead.replace("</head>", () => `${pageHeadTags(page, origin)}  </head>`);
}

/** Where `page`'s copy of `index.html` goes. The home page's own would otherwise be `pages/.html`. */
const pageFileName = (page: PageHead) =>
  `${PAGES_DIR}${page.path === "/" ? "/home" : page.path}.html`;

/**
 * Every file the build adds so crawlers, which mostly read the HTML as served,
 * see each page's own head: a copy of `index.html` per page, the rewrites that
 * serve them, and the sitemap and robots.txt that point to them.
 */
export function sitePageFiles(
  indexHtml: string,
  pages: readonly PageHead[],
  origin: string,
): Record<string, string> {
  const files: Record<string, string> = {};
  const rewrites: string[] = [];
  for (const page of pages) {
    const fileName = pageFileName(page);
    files[fileName] = pageHtml(indexHtml, page, origin);
    rewrites.push(`${page.path} /${fileName} 200!`);
  }
  // Netlify reads `_redirects` before netlify.toml, so these win over its
  // catch-all `/* /index.html`. Forced (`!`) because `/` is otherwise served
  // straight from `index.html`, which keeps the site-wide head every other
  // route falls back to.
  files._redirects = `${rewrites.join("\n")}\n`;

  const urls = pages
    .map((page) => `  <url><loc>${escapeAttribute(`${origin}${page.path}`)}</loc></url>`)
    .join("\n");
  files["sitemap.xml"] = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
    urls,
    `</urlset>`,
    ``,
  ].join("\n");
  files["robots.txt"] = `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`;
  return files;
}

/**
 * Emits {@link sitePageFiles} for the home page and the daily game pages in
 * the club-type registry. `origin` is the production site, which canonical URLs and the
 * sitemap name on every deploy.
 */
export function sitePages({ origin }: { origin: string }): Plugin {
  return {
    name: "site-pages",
    apply: "build",
    enforce: "post",
    async generateBundle(_options, bundle) {
      const index = bundle["index.html"];
      if (index?.type !== "asset" || !isString(index.source)) {
        this.error("site-pages: the build emitted no index.html to copy");
      }
      const root = this.environment.config.root;
      const { module } = await runnerImport<typeof Seo>(path.resolve(root, "src/common/seo.ts"), {
        configFile: false,
        root,
        logLevel: "error",
        resolve: { alias: { "@": path.resolve(root, "src") } },
      });
      const files = sitePageFiles(index.source, module.indexedPages(), origin);
      for (const [fileName, source] of Object.entries(files)) {
        this.emitFile({ type: "asset", fileName, source });
      }
    },
  };
}
