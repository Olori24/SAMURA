// Read-only operator access. Fail closed: no allowlist configured means
// nobody is an admin, including the first user. Bolaji sets
// SAMURA_ADMIN_EMAILS (comma-separated) in Vercel; never hard-code an email.
export function parseAdminEmails(raw: string | undefined): string[] {
  if (!raw) return [];
  return [...new Set(raw.split(",").map((part) => part.trim().toLowerCase()).filter(Boolean))];
}

export function isAdminEmail(email: string | null | undefined, raw: string | undefined): boolean {
  if (!email) return false;
  return parseAdminEmails(raw).includes(email.trim().toLowerCase());
}

export function usageWindowStart(days = 30): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}
