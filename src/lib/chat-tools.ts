import { isSupportedAnalysisFilename } from "@/lib/file-analysis";

export const CHAT_ATTACHMENT_MAX_CHARS = 30_000;
export const CHAT_ATTACHMENT_MAX_BYTES = 120_000;

export type ChatAttachment = { name: string; content: string };

/** Honest attachment limits: text files attach directly; PDF, DOCX and
 * XLSX attach as server-extracted text. Images are rejected with the
 * reason, never silently mangled. */
export function validateChatAttachment(attachment: ChatAttachment): string | null {
  if (!isSupportedAnalysisFilename(attachment.name)) {
    return "Attachments support PDF, DOCX, XLSX and text files (TXT, Markdown, CSV, JSON and source code). Images are not supported in chat yet.";
  }
  if (!attachment.content.trim()) return "The attached file is empty.";
  if (attachment.content.includes(String.fromCharCode(0))) return "This file contains binary data and cannot be attached as text.";
  if (attachment.content.length > CHAT_ATTACHMENT_MAX_CHARS) {
    return "Attachments are limited to 30,000 characters. Trim the file or paste the relevant section.";
  }
  return null;
}

export function composeMessageWithAttachment(message: string, attachment?: ChatAttachment): string {
  if (!attachment) return message;
  return message + "\n\n[Attached file: " + attachment.name + "]\n```\n" + attachment.content + "\n```";
}

const CONNECTOR_LABELS: Record<string, string> = {
  github: "GitHub",
  "samura-github": "GitHub",
  "samura-vercel": "Vercel",
  vercel: "Vercel",
  "samura-google-drive": "Google Drive",
  "google-drive": "Google Drive",
  google: "Google Drive",
  "samura-slack": "Slack",
  slack: "Slack",
};

export const KNOWN_CONNECTORS = ["GitHub", "Vercel", "Google Drive", "Slack"];

/** Unknown provider ids are labelled, never dropped: dropping them made
 * chat claim no connectors were connected while Studio showed them. */
export function connectorLabel(providerId: string): string {
  const key = providerId.trim().toLowerCase();
  if (CONNECTOR_LABELS[key]) return CONNECTOR_LABELS[key];
  const cleaned = key.replace(/^samura-/, "").replace(/[-_]+/g, " ").trim();
  if (!cleaned) return "Connected account";
  return cleaned.replace(/\b\w/g, (char) => char.toUpperCase());
}

export type ConnectorGrounding = {
  connected: string[];
  notConnected: string[];
  /** True when the account lookup itself failed. Chat must say the state
   * could not be checked, never that nothing is connected. */
  unknown: boolean;
};

export function connectorGrounding(providerIds: readonly string[] | null): ConnectorGrounding {
  if (providerIds === null) return { connected: [], notConnected: [], unknown: true };
  const connected = [...new Set(providerIds.map(connectorLabel))];
  return {
    connected,
    notConnected: KNOWN_CONNECTORS.filter((name) => !connected.includes(name)),
    unknown: false,
  };
}

export type StreamAttempt = {
  provider: string;
  model: string;
  outcome: string;
  elapsedMs: number;
};

export type StreamMeta = {
  model: string;
  provider: string;
  elapsedMs?: number;
  firstTokenMs?: number | null;
  attempts?: StreamAttempt[];
};

export function formatStreamMeta(meta: StreamMeta): string {
  const parts = [meta.model + (meta.provider ? " via " + meta.provider : "")];
  if (typeof meta.elapsedMs === "number") parts.push(Math.max(0, Math.round(meta.elapsedMs / 1000)) + "s");
  if (typeof meta.firstTokenMs === "number") {
    parts.push("first token " + Math.max(0, Math.round(meta.firstTokenMs / 100) / 10) + "s");
  }
  // A provider that failed before fallback answered is named, never
  // silent: on 25 Dec 2026 a Gemini timeout hid behind an OpenRouter
  // answer and the picker looked broken with no explanation.
  for (const attempt of meta.attempts ?? []) {
    if (attempt.outcome === "answered") continue;
    const waited = Math.max(1, Math.round(attempt.elapsedMs / 1000));
    parts.push(attempt.model + " via " + attempt.provider + " did not answer (" + attempt.outcome + ", " + waited + "s), fell back");
  }
  return parts.join(" · ");
}
