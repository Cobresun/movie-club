import path from "node:path";
import { RuleTester } from "oxlint/plugins-dev";

import plugin, { ROOT, clubTypeOf } from "./review-plugin.mjs";

RuleTester.describe = describe;
RuleTester.it = it;

const { rules } = plugin;
const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } });
const at = (file) => path.join(ROOT, file);

tester.run("club-type-boundary", rules["club-type-boundary"], {
  valid: [
    {
      code: 'import { shared } from "../display"; import { tv } from "./data";',
      filename: at("src/common/clubType/tv/index.ts"),
    },
    { code: 'import { a } from "../movie/display";', filename: at("src/common/clubType/index.ts") },
  ],
  invalid: [
    {
      code: 'import { movieDisplay } from "../movie/display";',
      filename: at("src/common/clubType/tv/display.ts"),
      errors: 1,
    },
    {
      code: 'import { fetchMovie } from "./movieProvider";',
      filename: at("netlify/functions/utils/providers/tvProvider.ts"),
      errors: 1,
    },
    {
      code: 'const m = await import("@/common/clubType/book/search");',
      filename: at("src/features/reviews/components/tv/EpisodeList.vue.ts"),
      errors: 1,
    },
  ],
});

tester.run("test-env-stubs", rules["test-env-stubs"], {
  valid: ["afterEach(() => { vi.unstubAllEnvs(); });", 'vi.stubEnv("GEMINI_API_KEY", "");'],
  invalid: [{ code: 'it("has no key", () => { vi.unstubAllEnvs(); });', errors: 1 }],
});

tester.run("test-no-clipboard-spy", rules["test-no-clipboard-spy"], {
  valid: ["expect(await navigator.clipboard.readText()).toBe(url);"],
  invalid: [
    { code: 'vi.spyOn(navigator.clipboard, "writeText");', errors: 1 },
    { code: "navigator.clipboard.writeText = vi.fn();", errors: 1 },
    { code: 'Object.defineProperty(navigator, "clipboard", { value: {} });', errors: 1 },
  ],
});

tester.run("select-all-after-join", rules["select-all-after-join"], {
  valid: [
    'db.selectFrom("club").selectAll().where("id", "=", id);',
    'db.selectFrom("club").innerJoin("member", "member.club_id", "club.id").selectAll("club");',
  ],
  invalid: [
    {
      code: 'db.selectFrom("club").innerJoin("member", "member.club_id", "club.id").selectAll().execute();',
      errors: 1,
    },
    {
      code: 'db.selectFrom("club").selectAll().leftJoin("member", "member.club_id", "club.id");',
      errors: 1,
    },
  ],
});

describe("clubTypeOf", () => {
  it.each([
    ["src/common/clubType/tv/data.ts", "tv"],
    ["src/features/reviews/components/tv/EpisodeRow.vue", "tv"],
    ["netlify/functions/utils/providers/movieDailyGame.ts", "movie"],
    ["netlify/functions/utils/providers/types.ts", undefined],
    ["src/features/reviews/tvShowSummary.ts", "tv"],
    ["src/common/television.ts", undefined],
  ])("%s is %s code", (file, type) => {
    expect(clubTypeOf(file)).toBe(type);
  });
});
