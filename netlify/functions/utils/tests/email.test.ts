/**
 * Tests for netlify/functions/utils/email.ts
 *
 * The real Resend SDK runs against a fake of Resend's HTTP API, which keeps the
 * mail it accepts in a mailbox.
 */
import { http, HttpResponse } from "msw";
import { z } from "zod";

import { server } from "../../tests/mocks/server";

const RESEND_EMAILS = "https://api.resend.com/emails";

const mailSchema = z.object({ to: z.array(z.string()), subject: z.string(), html: z.string() });

const mailbox: z.infer<typeof mailSchema>[] = [];

// email.ts builds its client at import, so the environment has to be set first.
const importEmail = () => import("../email");

beforeEach(() => {
  vi.stubEnv("RESEND_API_KEY", "test-resend-key");
  vi.stubEnv("RESEND_BASE_URL", "");
  mailbox.length = 0;
  server.use(
    http.post(RESEND_EMAILS, async ({ request }) => {
      mailbox.push(mailSchema.parse(await request.json()));
      return HttpResponse.json({ id: "msg-1" });
    }),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe.each([
  { name: "sendVerificationEmail", subject: "Verify", error: "Invalid API key" },
  { name: "sendPasswordResetEmail", subject: "Reset", error: "Rate limit exceeded" },
] as const)("$name", ({ name, subject, error }) => {
  async function send(userName?: string) {
    const email = await importEmail();
    await email[name]("user@example.com", "https://example.com/follow/token-abc", userName);
  }

  it("mails the link to the address", async () => {
    await send();

    expect(mailbox).toHaveLength(1);
    expect(mailbox[0]?.to).toStrictEqual(["user@example.com"]);
    expect(mailbox[0]?.subject).toContain(subject);
    expect(mailbox[0]?.html).toContain("https://example.com/follow/token-abc");
  });

  it("greets the recipient by name", async () => {
    await send("Alice");

    expect(mailbox[0]?.html).toContain("Hi Alice");
  });

  it("uses a generic greeting without a name", async () => {
    await send();

    expect(mailbox[0]?.html).toContain("Hi there");
  });

  it("throws with Resend's reason when the send is refused", async () => {
    server.use(
      http.post(RESEND_EMAILS, () =>
        HttpResponse.json({ name: "validation_error", message: error }, { status: 422 }),
      ),
    );

    await expect(send()).rejects.toThrow(error);
  });
});
