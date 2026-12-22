/**
 * Internal link from a notification or the e-mail outbox (5.0a, G-11).
 * Only a path of this app: "/painel/..." passes; "//host" (protocol-relative, would leave the site),
 * "/\\host", full URLs and anything with characters outside the database rule fall back to "/".
 * The database enforces the same rule (notifications.link check, migrations 012 and 073).
 */
const SAFE_PATH = /^\/(?![/\\])[A-Za-z0-9/_#?=&-]*$/;

export function safeInternalPath(link: string | null | undefined): string {
  return typeof link === "string" && SAFE_PATH.test(link) ? link : "/";
}
