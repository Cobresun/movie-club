import { hasValue } from "../../../lib/checks/checks.js";

export function parseConnectionString(connString: string): {
  user: string;
  password: string;
  host: string;
  port: string;
  database: string;
  sslmode: string;
} {
  const url = new URL(connString);
  const params = new URLSearchParams(url.search);

  return {
    user: url.username,
    password: decodeURIComponent(url.password),
    host: url.hostname,
    port: hasValue(url.port) ? url.port : "26257",
    database: url.pathname.slice(1),
    sslmode: params.get("sslmode") ?? "verify-full",
  };
}

/** The connection string of another database on the same cluster. */
export function buildConnectionString(
  base: ReturnType<typeof parseConnectionString>,
  newDatabase: string,
): string {
  const password = encodeURIComponent(base.password);
  return `postgresql://${base.user}:${password}@${base.host}:${base.port}/${newDatabase}?sslmode=${base.sslmode}`;
}
