import { z } from "zod";

const errorBodySchema = z.object({ error: z.string() });

export function parseErrorBody(body: string | undefined): { error: string } {
  const raw: unknown = JSON.parse(body ?? "{}");
  return errorBodySchema.parse(raw);
}
