import { createHash, randomBytes } from "node:crypto";

export const LIMITS = { projects: 100, memories: 500, assistants: 100, scheduledTasks: 100 } as const;

export function createShareToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashShareToken(token) };
}
export function hashShareToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
export function isShareActive(share: { revokedAt: Date | null; expiresAt: Date | null }, now = new Date()) {
  return !share.revokedAt && (!share.expiresAt || share.expiresAt.getTime() > now.getTime());
}
export function nextRun(from: Date, intervalMinutes: number) {
  if (!Number.isInteger(intervalMinutes) || intervalMinutes < 15 || intervalMinutes > 43200) {
    throw new Error("Interval must be between 15 minutes and 30 days.");
  }
  return new Date(from.getTime() + intervalMinutes * 60_000);
}
export function conversationMarkdown(title: string, rows: { role: string; content: string; createdAt: Date }[]) {
  const lines = [`# ${title}`, ""];
  for (const row of rows) lines.push(`## ${row.role} - ${row.createdAt.toISOString()}`, "", row.content, "");
  return lines.join("\n");
}
export function forkTitle(title: string) {
  const base = title.trim() || "New conversation";
  return (base.endsWith("(fork)") ? base : `${base} (fork)`).slice(0, 160);
}
