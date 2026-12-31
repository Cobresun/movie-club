/** The cluster's own databases. */
export const SYSTEM_DATABASES = ["defaultdb", "postgres", "system"];

/** Databases no script may drop or replace. */
export const PROTECTED_DATABASES = ["dev", "prod", ...SYSTEM_DATABASES];
