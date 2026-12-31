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

tester.run("presence-check", rules["presence-check"], {
  valid: [
    "if (isDefined(value)) use(value);",
    'if (typeof window === "undefined") stop();',
    'if (typeof value === "function") value();',
    'if (status === "open") use(status);',
  ],
  invalid: [
    { code: "if (value !== undefined) use(value);", errors: 1 },
    { code: "if (value == null) stop();", errors: 1 },
    { code: 'if (name.trim() !== "") save(name);', errors: 1 },
    { code: 'if (typeof value === "string") use(value);', errors: 1 },
    { code: 'if (typeof value === "object" && value !== null) use(value);', errors: 2 },
  ],
});

tester.run("no-type-branch", rules["no-type-branch"], {
  valid: [
    "const label = { [ClubType.MOVIE]: 'Movies' }[type];",
    "createClub({ type: ClubType.MOVIE });",
  ],
  invalid: [
    { code: "if (club.type === ClubType.TV) showSeasons();", errors: 1 },
    { code: "switch (work.type) { case WorkType.BOOK: pages(); }", errors: 1 },
    { code: "const type = club?.type ?? ClubType.MOVIE;", errors: 1 },
  ],
});

tester.run("no-raw-sql", rules["no-raw-sql"], {
  valid: [
    "await sql`CREATE INDEX idx_result ON daily_game_result (user_id) STORING (solved)`.execute(db);",
    "await sql`DROP DATABASE IF EXISTS ${sql.id(name)}`.execute(db);",
    "query.select(sql<number>`COALESCE(MAX(position), 0) + 1`.as('position'));",
  ],
  invalid: [
    { code: "await sql`UPDATE club SET name = ${name}`.execute(db);", errors: 1 },
    { code: "await sql`ALTER TABLE club DROP COLUMN name`.execute(db);", errors: 1 },
    { code: "await sql`DROP INDEX uq_work_list CASCADE`.execute(db);", errors: 1 },
    { code: "await sql`ALTER TYPE work_type ADD VALUE 'tv'`.execute(db);", errors: 1 },
  ],
});

tester.run("test-user-queries", rules["test-user-queries"], {
  valid: [
    'screen.getByRole("button", { name: "Save" });',
    'expect(link).toHaveAttribute("href", "/clubs");',
  ],
  invalid: [
    { code: 'container.querySelector("section");', errors: 1 },
    { code: 'screen.findByTitle("Netflix");', errors: 1 },
    { code: 'screen.getByTestId("card");', errors: 1 },
    { code: 'expect(input).toHaveClass("shake");', errors: 1 },
    { code: 'expect(input).toHaveAttribute("style", "width: 1px");', errors: 1 },
    { code: 'expect(input.className).toContain("shake");', errors: 1 },
  ],
});

tester.run("test-no-module-mock", rules["test-no-module-mock"], {
  valid: ['vi.mock("ag-charts-vue3", async () => await import("@/mocks/agCharts"));'],
  invalid: [
    { code: 'vi.mock("@/stores/auth", () => ({}));', errors: 1 },
    { code: 'vi.mock(import("resend"), () => ({}));', errors: 1 },
  ],
});

tester.run("test-no-request-capture", rules["test-no-request-capture"], {
  valid: ["const { title } = titleSchema.parse(await request.json());"],
  invalid: [{ code: "posted = await request.json();", errors: 1 }],
});
