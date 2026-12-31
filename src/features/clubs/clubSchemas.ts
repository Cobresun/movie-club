import { z } from "zod";

/** The limits the club endpoints hold a name and a link to. */
export const CLUB_NAME_MAX_LENGTH = 100;

export const clubNameSchema = z
  .string()
  .trim()
  .min(1, "Name cannot be empty")
  .max(CLUB_NAME_MAX_LENGTH, `Name must be ${CLUB_NAME_MAX_LENGTH} characters or fewer`);

const SLUG_LENGTH_MESSAGE = "Link must be 3-50 characters";

export const clubSlugSchema = z
  .string()
  .min(3, SLUG_LENGTH_MESSAGE)
  .max(50, SLUG_LENGTH_MESSAGE)
  .regex(/^[a-z0-9-]+$/, "Only lowercase letters, numbers, and hyphens allowed")
  .regex(/^[^-].*[^-]$/, "Link cannot start or end with a hyphen")
  .regex(/\D/, "Link cannot be all numbers");
