import vue from "@vitejs/plugin-vue";
import * as path from "path";
import { build, runnerImport, type Plugin } from "vite";

import { isDefined, isString } from "../lib/checks/checks.js";
import { REMEMBERED_USER_KEY } from "../src/common/composables/useSessionHint";
import { PRERENDERED_ID } from "../src/common/prerendered";
import { type PageHead } from "../src/common/seo";
import type * as Prerender from "../src/prerender";
import { type SitePage } from "../src/prerender";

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

// Hides the prerendered page from a member, who is on the way to their club or
// about to see the app's own copy. It runs in the head, before anything paints.
const RETURNING_MEMBER_SCRIPT = `<script>try{if(localStorage.getItem(${JSON.stringify(REMEMBERED_USER_KEY)}))document.documentElement.dataset.member=""}catch{}</script>`;

const APP_ROOT = '<div id="app"></div>';

/**
 * `html` with the page's content in place for a reader the app hasn't loaded
 * for: a crawler that runs no scripts, or a visitor still downloading it. It
 * sits beside the app's root, under the space its nav bar will fill, until
 * `usePrerenderHandover` removes it.
 */
function withBody(html: string, body: string): string {
  if (!html.includes(APP_ROOT)) throw new Error(`index.html has no ${APP_ROOT}`);
  return html
    .replace("</head>", () => `    ${RETURNING_MEMBER_SCRIPT}\n  </head>`)
    .replace(/[ \t]*<noscript>[\s\S]*?<\/noscript>[ \t]*\n?/, "")
    .replace(
      APP_ROOT,
      () =>
        `<div id="app" class="empty:h-14 sm:empty:h-16"></div>\n    <div id="${PRERENDERED_ID}" class="in-data-member:hidden">${body}</div>`,
    );
}

/** `index.html` with `page`'s own title, description, canonical URL, link preview and content. */
export function pageHtml(indexHtml: string, { head, body }: SitePage, origin: string): string {
  const withoutSiteHead = SITE_HEAD_TAGS.reduce((html, tag) => html.replace(tag, ""), indexHtml);
  // A replacer function, so no `$` sequence in the page's text is read as a pattern.
  const html = withoutSiteHead.replace("</head>", () => `${pageHeadTags(head, origin)}  </head>`);
  return isDefined(body) ? withBody(html, body) : html;
}

/** Where `page`'s copy of `index.html` goes. The home page's own would otherwise be `pages/.html`. */
const pageFileName = (page: PageHead) =>
  `${PAGES_DIR}${page.path === "/" ? "/home" : page.path}.html`;

/**
 * Every file the build adds so crawlers, which mostly read the HTML as served,
 * see each page's own head and content: a copy of `index.html` per page, the
 * rewrites that serve them, and the sitemap and robots.txt that point to them.
 */
export function sitePageFiles(
  indexHtml: string,
  pages: readonly SitePage[],
  origin: string,
): Record<string, string> {
  const files: Record<string, string> = {};
  const rewrites: string[] = [];
  const variantRewrites: string[] = [];
  for (const page of pages) {
    const fileName = pageFileName(page.head);
    files[fileName] = pageHtml(indexHtml, page, origin);
    rewrites.push(`${page.head.path} /${fileName} 200!`);
    if (isDefined(page.head.variantsPath)) {
      variantRewrites.push(`${page.head.variantsPath} /${fileName} 200`);
    }
  }
  // Netlify reads `_redirects` before netlify.toml, so these win over its
  // catch-all `/* /index.html`. Forced (`!`) because `/` is otherwise served
  // straight from `index.html`, which keeps the site-wide head every other
  // route falls back to. The first match wins, so the patterns come after every
  // page: `/game/:date` also matches `/game/archive`.
  files._redirects = `${[...rewrites, ...variantRewrites].join("\n")}\n`;

  const urls = pages
    .map((page) => `  <url><loc>${escapeAttribute(`${origin}${page.head.path}`)}</loc></url>`)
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
 * Builds `src/prerender.ts` for Node and runs it. A build rather than
 * importing the source, so an image a view shows gets the same hashed URL, or
 * the same inlining, as in the site's own bundle.
 */
async function renderSitePages(root: string): Promise<SitePage[]> {
  const outDir = path.resolve(root, "node_modules/.vite/prerender");
  await build({
    configFile: false,
    root,
    logLevel: "error",
    publicDir: false,
    plugins: [vue()],
    resolve: { alias: { "@": path.resolve(root, "src") } },
    // Bundled, because it imports a stylesheet Node can't load.
    ssr: { noExternal: ["mdi-vue"] },
    build: { ssr: "src/prerender.ts", outDir, emptyOutDir: true },
  });
  const { module } = await runnerImport<typeof Prerender>(path.join(outDir, "prerender.js"), {
    configFile: false,
    root,
    logLevel: "error",
  });
  return module.sitePages();
}

/**
 * Emits {@link sitePageFiles} for the pages `src/prerender.ts` lists. `origin`
 * is the production site, which canonical URLs and the sitemap name on every
 * deploy.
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
      const pages = await renderSitePages(this.environment.config.root);
      for (const [fileName, source] of Object.entries(sitePageFiles(index.source, pages, origin))) {
        this.emitFile({ type: "asset", fileName, source });
      }
    },
  };
}
