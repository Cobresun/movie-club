import { sitePageFiles } from "./sitePages";

const INDEX_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Movie Club</title>
    <meta
      name="description"
      content="Review movies with your friends."
    />
    <meta property="og:title" content="Movie Club" />
    <meta name="twitter:card" content="summary" />
  </head>
  <body>
    <noscript><strong>Please enable JavaScript.</strong></noscript>
    <div id="app"></div>
  </body>
</html>`;

const ORIGIN = "https://club.example";

const GAME = {
  path: "/guessit",
  variantsPath: "/guessit/:date",
  title: "Guessit: The daily <test> game",
  description: `One "mystery" a day & no account.`,
  structuredData: (url: string) => ({ "@type": "WebApplication", name: "</script>", url }),
};

const ARCHIVE = {
  path: "/guessit/archive",
  title: "Guessit archive",
  description: "Every past puzzle.",
};

const HOME = {
  path: "/",
  title: "Club: Rate things with friends",
  description: "Start a club.",
};

const files = sitePageFiles(
  INDEX_HTML,
  [{ head: HOME, body: "<h1>Costs $& less</h1>" }, { head: GAME }, { head: ARCHIVE }],
  ORIGIN,
);

describe("sitePageFiles", () => {
  it("gives each page the app's HTML under its own title, description and canonical URL", () => {
    const html = files["pages/guessit.html"];

    expect(html).toContain('<div id="app"></div>');
    expect(html).toContain("<title>Guessit: The daily &lt;test&gt; game</title>");
    expect(html).not.toContain("<title>Movie Club</title>");
    expect(html).toContain(
      '<meta name="description" content="One &quot;mystery&quot; a day &amp; no account." />',
    );
    expect(html).not.toContain("Review movies with your friends.");
    expect(html).toContain('<link rel="canonical" href="https://club.example/guessit" />');
    expect(html).toContain('<meta property="og:url" content="https://club.example/guessit" />');
    expect(html.match(/property="og:title"/g)).toHaveLength(1);
    expect(html.match(/name="twitter:card"/g)).toHaveLength(1);
  });

  it("describes a page's structured data without letting it close its script", () => {
    expect(files["pages/guessit.html"]).toContain(
      '<script type="application/ld+json">{"@type":"WebApplication","name":"\\u003c/script>","url":"https://club.example/guessit"}</script>',
    );
    expect(files["pages/guessit/archive.html"]).not.toContain("application/ld+json");
  });

  it("keeps a page's text as written when it contains a replacement pattern", () => {
    const html = sitePageFiles(
      INDEX_HTML,
      [{ head: { ...ARCHIVE, description: "Win $& keep $' and $$" } }],
      ORIGIN,
    )["pages/guessit/archive.html"];

    expect(html).toContain(`<meta name="description" content="Win $&amp; keep $' and $$" />`);
  });

  it("puts a page's content in the HTML for a reader that runs no scripts", () => {
    expect(files["pages/home.html"]).toContain("<h1>Costs $& less</h1>");
    expect(files["pages/home.html"]).not.toContain("Please enable JavaScript.");
    expect(files["pages/guessit.html"]).toContain("Please enable JavaScript.");
  });

  it("serves each page at its own path, the home page included, and variants after them all", () => {
    expect(files._redirects).toBe(
      "/ /pages/home.html 200!\n/guessit /pages/guessit.html 200!\n/guessit/archive /pages/guessit/archive.html 200!\n/guessit/:date /pages/guessit.html 200\n",
    );
    expect(files["pages/home.html"]).toContain("<title>Club: Rate things with friends</title>");
    expect(files["pages/home.html"]).toContain(
      '<link rel="canonical" href="https://club.example/" />',
    );
  });

  it("lists every page in the sitemap that robots.txt points to", () => {
    expect(files["sitemap.xml"]).toContain("<loc>https://club.example/</loc>");
    expect(files["sitemap.xml"]).toContain("<loc>https://club.example/guessit</loc>");
    expect(files["sitemap.xml"]).toContain("<loc>https://club.example/guessit/archive</loc>");
    expect(files["robots.txt"]).toContain("Sitemap: https://club.example/sitemap.xml");
  });
});
