import { RuleTester } from "oxlint/plugins-dev";

import plugin from "./review-plugin.mjs";

RuleTester.describe = describe;
RuleTester.it = it;

const { rules } = plugin;
const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } });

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
