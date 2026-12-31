import { z } from "zod";

/** The body Netlify sends a scheduled function. */
export const scheduledPayloadSchema = z.object({
  next_run: z.string(),
});
