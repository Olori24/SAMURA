"use client";

import { ChatSkeleton } from "@/components/samura-loading";

import { FormEvent, KeyboardEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Archive, AudioWaveform, Globe, Paperclip, Check, Clipboard, Download, LogOut, Menu, MessageSquarePlus, Mic, MicOff, Pencil, RotateCw, Search, Send, Square, Sparkles, Trash2, Volume2, Wrench, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { captureProductEvent, resetProductIdentity } from "@/lib/product-analytics";
import { buildFileBundle, extractCodeFiles } from "@/lib/ai/complete-output";
import { FILE_ACCEPT, isExtractableFilename } from "@/lib/file-analysis";
import { extractFileOnServer } from "@/lib/extract-client";

type Conversation = { id: string; title: string; createdAt: string; updatedAt: string };
type Message = { id: string; role: "user" | "assistant"; content: string; status?: string; requestId?: string | null; createdAt?: string; meta?: { model: string; provider: string; elapsedMs?: number; firstTokenMs?: number | null } };
type ChatOptions = {
  models: Array<{ id: string; provider: string; model: string; label: string }>;
  researchAvailable: boolean;
  connectors: { connected: string[]; notConnected: string[]; unknown: boolean };
  projects: Array<{ id: string; name: string }>;
};
type SpeechRecognitionResultLike = { isFinal: boolean; [index: number]: { transcript: string } };
type SpeechRecognitionEventLike = { resultIndex: number; results: ArrayLike<SpeechRecognitionResultLike> };
type SpeechRecognitionErrorEventLike = { error: string; message?: string };
type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};


function downloadText(filename: string, text: string) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.split("/").pop() || filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** Complete runnable files from an answer: download each, download the
 *  whole bundle, or save the bundle as a workspace document artifact. */
function CodeFileCards({ content }: { content: string }) {
  const files = extractCodeFiles(content);
  const complete = files.filter((file) => file.complete);
  const [saved, setSaved] = useState("");
  if (!complete.length) return null;
  async function saveBundle() {
    setSaved("saving");
    try {
      const response = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "SAMURA complete files " + new Date().toISOString().slice(0, 10),
          format: "markdown",
          content: content.slice(0, 100_000),
        }),
      });
      if (!response.ok) throw new Error("save failed");
      setSaved("saved");
    } catch {
      setSaved("failed");
    }
  }
  return (
    <div className="mt-4 rounded-2xl border border-emerald-300/20 bg-emerald-300/[0.04] p-3" aria-label="Complete files in this answer">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-200">
        {complete.length} complete {complete.length === 1 ? "file" : "files"}, ready to run
      </p>
      <ul className="mt-2 grid gap-1.5">
        {complete.map((file) => (
          <li key={file.path} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 px-3 py-2">
            <span className="min-w-0 truncate font-mono text-xs text-slate-200">{file.path}</span>
            <button type="button" onClick={() => downloadText(file.path, file.content)} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-emerald-200 hover:bg-white/[0.06]">
              <Download size={13} /> Download
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => downloadText("samura-complete-files.txt", buildFileBundle(complete))} className="rounded-xl bg-emerald-300 px-3 py-2 text-xs font-bold text-emerald-950 hover:bg-white">
          Download all files
        </button>
        <button type="button" onClick={() => void saveBundle()} disabled={saved === "saving" || saved === "saved"} className="rounded-xl border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/[0.05] disabled:opacity-50">
          {saved === "saved" ? "Saved to Documents" : saved === "saving" ? "Saving" : saved === "failed" ? "Save failed, try again" : "Save to Documents"}
        </button>
      </div>
    </div>
  );
}

export default function ChatPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [searchResults, setSearchResults] = useState<Conversation[]>([]);
  const [conversationSearch, setConversationSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const showArchivedRef = useRef(false);
  const activeIdRef = useRef("");
  const [copiedMessageId, setCopiedMessageId] = useState("");
  const [activeId, setActiveId] = useState("");
  const [activeTitle, setActiveTitle] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [historyCursor, setHistoryCursor] = useState<{ createdAt: string; id: string } | null>(null);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
  const [draft, setDraft] = useState("");
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => { const el = composerRef.current; if (el && !draft) el.style.height = ""; }, [draft]);
  const [editingMessageId, setEditingMessageId] = useState("");
  const [mode, setMode] = useState<"chat" | "code">(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("mode") === "code" ? "code" : "chat");
  const sendingRef = useRef(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [streaming, setStreaming] = useState(false);
  const [streamMeta, setStreamMeta] = useState<{ model: string; provider: string } | null>(null);
  const [chatOptions, setChatOptions] = useState<ChatOptions | null>(null);
  const [modelId, setModelId] = useState("auto");
  const [researchOn, setResearchOn] = useState(false);
  const [projectId, setProjectId] = useState("");
  const [connectorFocus, setConnectorFocus] = useState("");
  const [attachment, setAttachment] = useState<{ name: string; content: string; note?: string } | null>(null);
  const [attaching, setAttaching] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/chat/options", { cache: "no-store" })
      .then(async (response) => { if (!response.ok) throw new Error("options"); return response.json(); })
      .then((data) => { if (!cancelled) setChatOptions(data as ChatOptions); })
      .catch(() => { if (!cancelled) setChatOptions({ models: [], researchAvailable: false, connectors: { connected: [], notConnected: [], unknown: true }, projects: [] }); });
    return () => { cancelled = true; };
  }, []);
  const [streamElapsed, setStreamElapsed] = useState(0);
  const [streamSlow, setStreamSlow] = useState(false);
  useEffect(() => {
    if (!streaming) return;
    const started = Date.now();
    const timer = setInterval(() => {
      const seconds = Math.floor((Date.now() - started) / 1000);
      setStreamElapsed(seconds);
      if (seconds >= 20) setStreamSlow(true);
      if (seconds >= 120) abortRef.current?.abort();
    }, 1000);
    return () => clearInterval(timer);
  }, [streaming]);
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceStarting, setVoiceStarting] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState("");
  const [error, setError] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const speechRef = useRef<SpeechRecognitionLike | null>(null);
  const voiceStartingRef = useRef(false);
  const voiceSessionRef = useRef(0);
  const speechTextRef = useRef("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const conversationLoadRef = useRef(0);
  const conversationListRequestRef = useRef(0);
  const setArchiveMode = (value: boolean) => { showArchivedRef.current = value; setShowArchived(value); };
  const olderRequestRef = useRef(0);
  const searchRequestRef = useRef(0);
  const preserveScrollRef = useRef<{ scrollHeight: number; scrollTop: number } | null>(null);

  const loadConversations = useCallback(async (archived = false) => {
    const requestId = ++conversationListRequestRef.current;
    const response = await fetch("/api/conversations" + (archived ? "?archived=true" : ""), { cache: "no-store" });
    if (response.status === 401) { router.replace("/login"); return []; }
    if (!response.ok) throw new Error("Could not load your conversation history.");
    const data = await response.json();
    if (requestId === conversationListRequestRef.current) setConversations(data.conversations);
    return data.conversations as Conversation[];
  }, [router]);

  const openConversation = useCallback(async (id: string, preserveExisting = false) => {
    const loadId = ++conversationLoadRef.current;
    olderRequestRef.current += 1;
    preserveScrollRef.current = null;
    setLoadingOlderMessages(false);
    setError(""); activeIdRef.current = id; setActiveId(id); setSidebarOpen(false); if (!preserveExisting) { setMessages([]); setEditingMessageId(""); }
    setHasOlderMessages(false); setHistoryCursor(null);
    const response = await fetch("/api/conversations/" + id, { cache: "no-store" });
    if (loadId !== conversationLoadRef.current) return undefined;
    if (!response.ok) { setError(response.status === 404 ? "That conversation could not be found." : "Could not restore this conversation."); return undefined; }
    const data = await response.json();
    if (loadId !== conversationLoadRef.current) return;
    setActiveTitle(data.conversation.title);
    setMessages(data.messages);
    setHasOlderMessages(Boolean(data.hasMoreMessages));
    setHistoryCursor(data.nextCursor ?? null);
    return data.messages as Message[];
  }, []);
  
  async function loadOlderMessages() {
    const conversationId = activeId;
    const cursor = historyCursor;
    if (!conversationId || !cursor || loadingOlderMessages) return;
    const loadId = conversationLoadRef.current;
    const requestId = ++olderRequestRef.current;
    const scrollContainer = messagesScrollRef.current;
    const scrollPosition = scrollContainer
      ? { scrollHeight: scrollContainer.scrollHeight, scrollTop: scrollContainer.scrollTop }
      : null;
    setLoadingOlderMessages(true);
    try {
      const params = new URLSearchParams({ before: cursor.createdAt, beforeId: cursor.id });
      const response = await fetch("/api/conversations/" + conversationId + "?" + params.toString(), { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not load older messages.");
      if (requestId !== olderRequestRef.current || loadId !== conversationLoadRef.current || activeId !== conversationId) return;
      preserveScrollRef.current = scrollPosition;
      setMessages(previous => [...data.messages, ...previous]);
      setHasOlderMessages(Boolean(data.hasMoreMessages));
      setHistoryCursor(data.nextCursor ?? null);
    } catch (e) {
      if (requestId === olderRequestRef.current && loadId === conversationLoadRef.current) {
        setError(e instanceof Error ? e.message : "Could not load older messages.");
      }
    } finally {
      if (requestId === olderRequestRef.current) setLoadingOlderMessages(false);
    }
  }

  useEffect(() => {
    if (isPending) return;
    if (!session?.user) { router.replace("/login"); return; }
    let cancelled = false;
    (async () => {
      try {
        const rows = await loadConversations();
        if (!cancelled && rows.length) await openConversation(rows[0].id);
      } catch (e) { if (!cancelled) setError(e instanceof Error ? e.message : "Could not load history."); }
      finally { if (!cancelled) setLoadingHistory(false); }
    })();
    return () => { cancelled = true; };
  }, [session, isPending, router, loadConversations, openConversation]);

  useEffect(() => {
    const query = conversationSearch.trim();
    if (!query) {
      if (searchRequestRef.current > 0) {
        void loadConversations(showArchived).catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load conversations."));
      }
      return;
    }
    const requestId = ++searchRequestRef.current;
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: query, archived: String(showArchived) });
        const response = await fetch("/api/conversations?" + params.toString(), { cache: "no-store" });
        if (response.status === 401) { router.replace("/login"); return; }
        if (!response.ok) throw new Error("Could not search your conversations.");
        const data = await response.json();
        if (requestId === searchRequestRef.current) setSearchResults(data.conversations);
      } catch (cause) {
        if (requestId === searchRequestRef.current) setError(cause instanceof Error ? cause.message : "Could not search your conversations.");
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      if (searchRequestRef.current === requestId) searchRequestRef.current += 1;
    };
  }, [conversationSearch, showArchived, loadConversations, router]);

  useLayoutEffect(() => {
    const container = messagesScrollRef.current;
    const previousPosition = preserveScrollRef.current;
    if (container && previousPosition) {
      preserveScrollRef.current = null;
      container.scrollTop = previousPosition.scrollTop + (container.scrollHeight - previousPosition.scrollHeight);
      return;
    }
    bottomRef.current?.scrollIntoView({ behavior: streaming ? "auto" : "smooth" });
  }, [messages, streaming]);

  useEffect(() => () => {
    voiceSessionRef.current += 1;
    voiceStartingRef.current = false;
    speechRef.current?.stop();
    speechRef.current = null;
  }, []);

  useEffect(() => { showArchivedRef.current = showArchived; }, [showArchived]);
  useEffect(() => { activeIdRef.current = activeId; }, [activeId]);

  const visibleConversations = conversationSearch.trim() ? searchResults : conversations;

  async function renameConversation(conversation: Conversation) {
    const entered = window.prompt("Rename conversation", conversation.title);
    if (entered === null) return;
    const title = entered.trim();
    if (!title || title.length > 160) { setError("Conversation titles must contain 1 to 160 characters."); return; }
    try {
      const response = await fetch("/api/conversations/" + conversation.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Could not rename this conversation.");
      setConversations(previous => previous.map(item => item.id === conversation.id ? data.conversation : item));
      setSearchResults(previous => previous.map(item => item.id === conversation.id ? data.conversation : item));
      if (activeId === conversation.id) setActiveTitle(data.conversation.title);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not rename this conversation.");
    }
  }

  async function archiveConversation(conversation: Conversation) {
    if (!window.confirm("Archive this conversation? It will disappear from your recent list.")) return;
    try {
      const response = await fetch("/api/conversations/" + conversation.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ archived: true }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Could not archive this conversation.");
      setConversations(previous => previous.filter(item => item.id !== conversation.id));
      setSearchResults(previous => previous.filter(item => item.id !== conversation.id));
      if (activeId === conversation.id) {
        stopVoiceInput(); stopReadAloud();
        conversationLoadRef.current += 1; olderRequestRef.current += 1; preserveScrollRef.current = null; setLoadingOlderMessages(false);
        activeIdRef.current = ""; setActiveId(""); setActiveTitle(""); setMessages([]); setEditingMessageId(""); setDraft(""); setHasOlderMessages(false); setHistoryCursor(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not archive this conversation.");
    }
  }

  async function restoreConversation(conversation: Conversation) {
    try {
      const response = await fetch("/api/conversations/" + conversation.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ archived: false }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Could not restore this conversation.");
      setConversations(previous => previous.filter(item => item.id !== conversation.id));
      setSearchResults(previous => previous.filter(item => item.id !== conversation.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not restore this conversation.");
    }
  }

  async function deleteConversation(conversation: Conversation) {
    if (!window.confirm("Permanently delete this conversation and its messages? This cannot be undone.")) return;
    try {
      const response = await fetch("/api/conversations/" + conversation.id, { method: "DELETE" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Could not delete this conversation.");
      setConversations(previous => previous.filter(item => item.id !== conversation.id));
      setSearchResults(previous => previous.filter(item => item.id !== conversation.id));
      if (activeId === conversation.id) {
        stopVoiceInput(); stopReadAloud();
        conversationLoadRef.current += 1; olderRequestRef.current += 1; preserveScrollRef.current = null; setLoadingOlderMessages(false);
        activeIdRef.current = ""; setActiveId(""); setActiveTitle(""); setMessages([]); setEditingMessageId(""); setDraft(""); setHasOlderMessages(false); setHistoryCursor(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete this conversation.");
    }
  }

  function exportActiveConversation() {
    const title = activeTitle.trim() || "SAMURA conversation";
    if (!activeId || messages.length === 0) {
      setError("There are no messages to export yet.");
      return;
    }
    if (hasOlderMessages) {
      setError("Load all older messages before exporting so the file includes the complete conversation.");
      return;
    }
    const markdown = [
      "# " + title,
      "",
      ...messages.map((message) => `## ${message.role === "assistant" ? "SAMURA" : "You"}

${message.content}`),
      "",
    ].join("\n");
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const safeTitle = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "samura-conversation";
    link.href = url;
    link.download = safeTitle + ".md";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function newConversation() {
    conversationLoadRef.current += 1; olderRequestRef.current += 1; preserveScrollRef.current = null; setLoadingOlderMessages(false);
    setError(""); setMessages([]); setEditingMessageId(""); setDraft(""); activeIdRef.current = ""; setActiveId(""); setActiveTitle(""); setSidebarOpen(false); setArchiveMode(false); setHasOlderMessages(false); setHistoryCursor(null);
    try {
      const response = await fetch("/api/conversations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) });
      if (!response.ok) { const data = await response.json().catch(()=>({})); throw new Error(data.error ?? "Could not create a conversation."); }
      const data = await response.json();
      activeIdRef.current = data.conversation.id; setActiveId(data.conversation.id);
      setActiveTitle(data.conversation.title);
      setHasOlderMessages(false); setHistoryCursor(null);
      await loadConversations(false).catch(() => setError("Conversation created, but the history list could not be refreshed."));
    } catch(e) { setError(e instanceof Error ? e.message : "Could not create a conversation."); }
  }

  async function onAttachFile(file: File | undefined) {
    if (!file || attaching) return;
    if (isExtractableFilename(file.name)) {
      // PDF, DOCX and XLSX: text is extracted on the server, the file
      // itself is not stored. Scanned PDFs have no text to extract.
      if (file.size > 4_000_000) { setError("PDF, DOCX and XLSX attachments are limited to 4 MB. Split the file or paste the relevant section."); return; }
      setAttaching(file.name);
      setError("");
      try {
        const extracted = await extractFileOnServer(file, "chat");
        const note = extracted.truncated ? "first 30,000 characters" : extracted.text.length.toLocaleString() + " characters";
        setAttachment({ name: file.name, content: extracted.text, note });
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "That file could not be extracted.");
      } finally { setAttaching(""); }
      return;
    }
    if (file.size > 120_000) { setError("Text attachments are limited to 120 KB. Trim the file or paste the relevant section."); return; }
    try {
      const content = await file.text();
      if (content.length > 30_000) { setError("Attachments are limited to 30,000 characters. Trim the file or paste the relevant section."); return; }
      if (!content.trim()) { setError("The attached file is empty."); return; }
      if (content.includes(String.fromCharCode(0))) { setError("That file contains binary data. Attach a PDF, DOCX, XLSX or text file."); return; }
      setAttachment({ name: file.name, content, note: content.length.toLocaleString() + " characters" });
      setError("");
    } catch { setError("That file could not be read as text."); }
  }

  async function sendMessage(event?: FormEvent, overrideText?: string) {
    event?.preventDefault();
    const text = (overrideText ?? draft).trim() || (attachment ? "Please review the attached file." : "");
    if (!text || streaming || attaching || sendingRef.current || voiceListening || voiceStarting) return;
    sendingRef.current = true;
    stopReadAloud();
    const editMessageId = editingMessageId;
    setError("");
    let conversationId = activeId;
    if (!conversationId) {
      try {
        const created = await fetch("/api/conversations", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
        if (!created.ok) throw new Error("Could not create a conversation.");
        const data = await created.json(); conversationId = data.conversation.id; activeIdRef.current = conversationId; setActiveId(conversationId); setActiveTitle(data.conversation.title); setArchiveMode(false); setHasOlderMessages(false); setHistoryCursor(null);
        await loadConversations(false).catch(() => setError("Conversation created, but the history list could not be refreshed."));
      } catch(e) { sendingRef.current = false; setError(e instanceof Error ? e.message : "Could not create a conversation."); return; }
    }
    const requestId = crypto.randomUUID();
    setDraft("");
    if (!activeTitle.trim() || activeTitle === "New conversation") setActiveTitle(text.slice(0, 72));
    setMessages(prev => {
      const targetIndex = editMessageId ? prev.findIndex(item => item.id === editMessageId) : -1;
      const retained = targetIndex >= 0 ? prev.slice(0, targetIndex) : prev;
      return [...retained, { id: requestId, role: "user", content: text }, { id: "assistant-" + requestId, role: "assistant", content: "", status: "streaming" }];
    });
    setStreamMeta(null); setStreamElapsed(0); setStreamSlow(false); setStreaming(true);
    const controller = new AbortController(); abortRef.current = controller;
    let persistedByResponse = false;
    try {
      const response = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId, message: text, requestId, mode, modelId, research: researchOn, ...(projectId ? { projectId } : {}), ...(connectorFocus ? { connectorFocus } : {}), ...(attachment ? { attachment } : {}), ...(editMessageId ? { editMessageId } : {}) }), signal: controller.signal });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        // Preserve the user's prompt if validation, rate limiting, or setup rejected it.
        persistedByResponse = data.persisted === true;
        if (!persistedByResponse) setDraft((current) => current || text);
        else setEditingMessageId("");
        throw new Error(data.error ?? "The response could not be generated.");
      }
      if (!response.body) throw new Error("Streaming is unavailable in this browser.");
      setAttachment(null);
      captureProductEvent("chat_message_sent", { mode });
      const reader = response.body.getReader(); const decoder = new TextDecoder();
      let received = ""; let buffer = ""; let streamFailed = false; let streamCancelled = false; let streamUnsaved = false;
      const consumeEvent = (raw: string) => {
        const line = raw.split("\n").find(item => item.startsWith("data: "));
        if (!line) return;
        try {
          const event = JSON.parse(line.slice(6)) as { type: string; id?: string; text?: string; message?: string; status?: string; model?: string; provider?: string; elapsedMs?: number; firstTokenMs?: number | null };
          if (event.type === "meta" && event.model) {
            setStreamMeta({ model: event.model, provider: event.provider ?? "" });
          } else if (event.type === "user_message" && typeof event.id === "string") {
            persistedByResponse = true;
            setEditingMessageId("");
            setMessages(prev => prev.map(m => m.id === requestId && m.role === "user" ? { ...m, id: event.id as string } : m));
          } else if (event.type === "delta" && typeof event.text === "string") {
            received += event.text;
            setMessages(prev => prev.map(m => m.id === "assistant-" + requestId ? { ...m, content: received } : m));
          } else if (event.type === "error") {
            streamFailed = true; setError(event.message ?? "Generation stopped unexpectedly.");
          } else if (event.type === "done" && event.status === "unsaved") {
            streamUnsaved = true;
            streamFailed = true;
            setError("This response was not saved because the conversation changed or could not be saved. Retry it from the composer.");
          } else if (event.type === "done" && event.status === "cancelled") {
            streamCancelled = true;
          } else if (event.type === "done" && event.status === "empty") {
            streamFailed = true;
            setError("The model returned an empty response. You can try again.");
          } else if (event.type === "done") {
            if (event.model) {
              const meta = { model: event.model, provider: event.provider ?? "", elapsedMs: event.elapsedMs, firstTokenMs: event.firstTokenMs ?? null };
              setStreamMeta(meta);
              setMessages(prev => prev.map(m => m.id === "assistant-" + requestId ? { ...m, meta } : m));
            }
            if (event.status !== "complete") streamFailed = true;
          }
        } catch { streamFailed = true; setError("Received an invalid streaming response. Refresh the conversation."); }
      };
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n"); buffer = events.pop() ?? "";
        events.forEach(consumeEvent);
      }
      buffer += decoder.decode();
      if (buffer.trim()) consumeEvent(buffer);
      setMessages(prev => prev.map(m => m.id === "assistant-" + requestId ? {
        ...m,
        content: received,
        status: streamUnsaved ? "unsaved" : streamCancelled ? "stopped" : received ? (streamFailed ? "partial" : "complete") : "failed",
      } : m));
      if (!received && !streamFailed && !streamCancelled) setError("The model returned an empty response. You can try again.");
      if (editMessageId && !persistedByResponse) {
        await openConversation(conversationId, true).catch(() => undefined);
        setDraft(text);
        setEditingMessageId(editMessageId);
        setError("The edit was not saved. Your original messages were preserved.");
      }
      await loadConversations(showArchivedRef.current).catch(() => {
        setError("The conversation list could not be refreshed.");
      });
    } catch(e) {
      const stopped = e instanceof DOMException && e.name === "AbortError";
      const stillActive = activeIdRef.current === conversationId;
      const reconciled = stillActive ? await openConversation(conversationId, true).catch(() => undefined) : undefined;
      const promptWasPersisted = persistedByResponse || reconciled?.some(item => item.role === "user" && item.requestId === requestId) === true;
      if (stillActive && promptWasPersisted) {
        setEditingMessageId("");
      } else if (stillActive) {
        setDraft(current => current || text);
      }
      if (stillActive && !reconciled) {
        setMessages(prev => prev.map(m => m.id === "assistant-" + requestId ? { ...m, status: stopped ? "stopped" : "failed", content: m.content } : m));
      }
      if (stillActive && !stopped) setError(e instanceof Error ? e.message : "Network error. Your conversation was refreshed; check whether the message was saved before retrying.");
    } finally { setStreaming(false); sendingRef.current = false; abortRef.current = null; }
  }

  function editLatestUserMessage(message: Message) {
    if (streaming || message.role !== "user") return;
    if (!messages.some((item) => item.id === message.id)) return;
    const latestUser = [...messages].reverse().find((item) => item.role === "user");
    if (!latestUser || latestUser.id !== message.id || !activeId) {
      setError("Only the most recent user message can be edited.");
      return;
    }
    // Keep the original turn durable until the edited prompt is submitted.
    setDraft(message.content);
    setEditingMessageId(message.id);
    setError("");
  }

  async function regenerateResponse(message: Message) {
    if (streaming || message.role !== "assistant" || !activeId) return;
    const messageIndex = messages.findIndex((item) => item.id === message.id);
    const previousUser = messages.slice(0, messageIndex).reverse().find((item) => item.role === "user");
    const latestUser = [...messages].reverse().find((item) => item.role === "user");
    if (!previousUser || latestUser?.id !== previousUser.id) {
      setError("Only the most recent assistant response can be regenerated.");
      return;
    }

    const requestConversationId = activeId;
    const controller = new AbortController();
    abortRef.current = controller;
    setError("");
    setStreaming(true);
    try {
      const response = await fetch(
        "/api/conversations/" + requestConversationId + "/messages/" + previousUser.id + "/regenerate",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode }),
          signal: controller.signal,
        },
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Could not regenerate this response.");
      if (typeof data.answer !== "string" || typeof data.messageId !== "string") {
        throw new Error("The regenerated response was incomplete. Your previous response has been preserved.");
      }
      if (activeIdRef.current !== requestConversationId) return;
      setMessages((previous) => {
        const userIndex = previous.findIndex((item) => item.id === previousUser.id);
        if (userIndex < 0) return previous;
        return [
          ...previous.slice(0, userIndex + 1),
          { id: data.messageId, role: "assistant", content: data.answer, status: "complete" },
        ];
      });
      await loadConversations(showArchivedRef.current).catch(() => {
        setError("Your regenerated response was saved, but the conversation list could not be refreshed.");
      });
    } catch (e) {
      // The server commits the replacement only after generation succeeds;
      // leave the existing user and assistant messages untouched on failure.
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        setError(e instanceof Error ? e.message : "Could not regenerate this response.");
      }
    } finally {
      setStreaming(false);
      if (abortRef.current === controller) abortRef.current = null;
    }
  }

  async function copyMessage(message: Message) {
    if (!message.content) return;
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedMessageId(message.id);
      window.setTimeout(() => setCopiedMessageId((current) => current === message.id ? "" : current), 1800);
    } catch {
      setError("Could not copy this response. Check clipboard permissions and try again.");
    }
  }

  function stopVoiceInput() {
    voiceSessionRef.current += 1;
    voiceStartingRef.current = false;
    speechRef.current?.stop();
    speechRef.current = null;
    setVoiceStarting(false);
    setVoiceListening(false);
  }

  function toggleVoiceInput() {
    if (voiceListening) {
      speechRef.current?.stop();
      return;
    }
    if (voiceStartingRef.current || speechRef.current || streaming) return;
    if (!window.isSecureContext) {
      setError("Voice typing requires a secure HTTPS connection.");
      return;
    }
    const speechWindow = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setError("Voice typing is not supported by this browser. Try the latest Chrome browser.");
      return;
    }
    setError("");
    voiceStartingRef.current = true;
    setVoiceStarting(true);
    const sessionId = ++voiceSessionRef.current;
    try {
      const recognition = new Recognition();
      recognition.lang = navigator.language || "en-NG";
      recognition.interimResults = false;
      recognition.continuous = false;
      speechTextRef.current = "";
      recognition.onstart = () => {
        if (voiceSessionRef.current !== sessionId || speechRef.current !== recognition) return;
        voiceStartingRef.current = false;
        setVoiceStarting(false);
        setVoiceListening(true);
      };
      recognition.onresult = event => {
        if (voiceSessionRef.current !== sessionId || speechRef.current !== recognition) return;
        const parts: string[] = [];
        for (let index = event.resultIndex; index < event.results.length; index += 1) {
          if (event.results[index].isFinal) parts.push(event.results[index][0].transcript.trim());
        }
        speechTextRef.current = parts.filter(Boolean).join(" ").slice(0, 48000);
      };
      recognition.onerror = event => {
        if (voiceSessionRef.current !== sessionId || speechRef.current !== recognition) return;
        const transcript = speechTextRef.current.trim();
        if (transcript) setDraft(current => [current.trim(), transcript].filter(Boolean).join(" ").slice(0, 48000));
        voiceStartingRef.current = false;
        setVoiceStarting(false);
        setVoiceListening(false);
        speechRef.current = null;
        const messages: Record<string, string> = {
          "not-allowed": "Microphone or speech-recognition access was denied. Allow microphone access for this site.",
          "service-not-allowed": "Your browser or device is blocking its speech-recognition service. Try Chrome with an active internet connection.",
          "audio-capture": "No usable microphone input was found. Check that your microphone works and is not being used exclusively by another app.",
          "network": "The browser speech-recognition service could not connect. Check your internet connection and try again.",
          "no-speech": "No speech was detected. Tap Voice and speak clearly after listening starts.",
          "language-not-supported": "The browser speech service does not support the selected language. Check your device speech-language settings.",
          "aborted": "Voice typing was stopped before recognition completed.",
        };
        setError(messages[event.error] ?? `Voice typing failed (${event.error || "unknown error"}). Check your connection and browser speech settings, then try again.`);
      };
      recognition.onend = () => {
        if (voiceSessionRef.current !== sessionId || speechRef.current !== recognition) return;
        const transcript = speechTextRef.current.trim();
        if (transcript) setDraft(current => [current.trim(), transcript].filter(Boolean).join(" ").slice(0, 48000));
        setVoiceListening(false);
        voiceStartingRef.current = false;
        setVoiceStarting(false);
        speechRef.current = null;
      };
      speechRef.current = recognition;
      recognition.start();
    } catch (cause) {
      if (voiceSessionRef.current !== sessionId) return;
      voiceStartingRef.current = false;
      setVoiceStarting(false);
      setVoiceListening(false);
      speechRef.current = null;
      setError(cause instanceof DOMException && cause.name === "NotAllowedError"
        ? "Microphone permission was denied. Allow microphone access for SAMURA in your browser settings."
        : "Could not start voice typing. Check microphone access and try again.");
    }
  }
  function stopReadAloud() {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setSpeakingMessageId("");
  }

  function toggleReadAloud(message: Message) {
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      setError("Read aloud is not supported by this browser. Try an up-to-date Chrome browser.");
      return;
    }
    if (speakingMessageId === message.id) {
      window.speechSynthesis.cancel();
      setSpeakingMessageId("");
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(message.content);
    utterance.lang = navigator.language || "en-US";
    utterance.onend = () => setSpeakingMessageId("");
    utterance.onerror = (event) => { setSpeakingMessageId(""); if (event.error !== "canceled" && event.error !== "interrupted") setError("SAMURA could not play this response aloud."); };
    setSpeakingMessageId(message.id);
    window.speechSynthesis.speak(utterance);
  }

  useEffect(() => () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);
  function handleComposerKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void sendMessage(); }
  }

  async function signOut() { resetProductIdentity(); stopVoiceInput(); stopReadAloud(); abortRef.current?.abort(); await authClient.signOut(); window.location.assign("/login"); }

  if (isPending || loadingHistory) return <ChatSkeleton />;

  return <main className="samura-workspace flex h-dvh overflow-hidden">
    {sidebarOpen && <button aria-label="Close navigation overlay" onClick={()=>setSidebarOpen(false)} className="fixed inset-0 z-20 bg-black/60 md:hidden"/>}
    <aside aria-label="Conversation history and account" className={(sidebarOpen ? "translate-x-0 samura-sidebar-open" : "-translate-x-full") + " samura-sidebar fixed inset-y-0 left-0 z-30 flex w-[300px] flex-col border-r border-white/10 bg-[#0b0f18] p-4 transition-transform md:static md:z-auto md:translate-x-0"}>
      <div className="flex items-center justify-between px-2 py-2"><Link href="/" className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-xl border border-white/10 text-[var(--accent)]"><AudioWaveform size={20}/></span><span className="font-[family-name:var(--font-space)] tracking-[0.16em]">SAMURA</span></Link><button aria-label="Close sidebar" onClick={()=>setSidebarOpen(false)} className="grid min-h-11 min-w-11 place-items-center rounded-lg md:hidden"><X size={18}/></button></div>
      <button onClick={newConversation} className="mt-7 flex items-center gap-3 rounded-xl border border-white/10 px-4 py-3 text-sm text-slate-200 transition hover:border-[var(--accent)]/40 hover:bg-white/[0.04]"><MessageSquarePlus size={17} className="text-[var(--accent)]"/> New conversation</button>
      <label htmlFor="conversation-search" className="mb-2 mt-6 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.025] px-3 py-2.5 text-slate-500 focus-within:border-[var(--accent)]/40"><Search size={15} aria-hidden="true"/><input id="conversation-search" type="search" value={conversationSearch} onChange={(event) => { setConversationSearch(event.target.value); setSearchResults([]); }} placeholder="Search conversations and messages" aria-label="Search conversation titles and messages" className="min-w-0 flex-1 bg-transparent text-[16px] sm:text-sm text-slate-200 outline-none placeholder:text-slate-600"/></label>
      <button type="button" onClick={() => { const next = !showArchived; setShowArchived(next); setConversationSearch(""); setError(""); void loadConversations(next).catch((e) => setError(e instanceof Error ? e.message : "Could not load archived conversations.")); }} className="mt-3 flex w-full items-center justify-between rounded-xl border border-white/10 px-3 py-2.5 text-xs text-slate-400 transition hover:bg-white/[0.04] hover:text-white"><span className="flex items-center gap-2"><Archive size={14}/>{showArchived ? "Back to recent conversations" : "View archived conversations"}</span><span>{showArchived ? "Recent" : "Archived"}</span></button>
      <p className="mb-3 mt-4 px-2 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">{conversationSearch.trim() ? "Search results" : showArchived ? "Archived conversations" : "Recent conversations"}</p>
      <nav aria-label="Conversation history" className="flex-1 space-y-1 overflow-y-auto">{visibleConversations.map(c=><div key={c.id} className={"group flex items-center gap-0.5 rounded-xl transition " + (activeId===c.id ? "bg-white/[0.08]" : "hover:bg-white/[0.04]")}><button onClick={()=>void openConversation(c.id).catch(cause => setError(cause instanceof Error ? cause.message : "Could not open this conversation. Check your connection and try again."))} title={c.title} className={"min-h-11 min-w-0 flex-1 truncate rounded-xl px-3 py-3 text-left text-sm transition " + (activeId===c.id ? "text-white" : "text-slate-400 hover:text-slate-200")}>{c.title}</button><button type="button" aria-label={"Rename " + c.title} title="Rename conversation" onClick={()=>void renameConversation(c)} className="grid min-h-11 min-w-11 shrink-0 place-items-center rounded-lg text-slate-500 transition hover:bg-white/[0.08] hover:text-white"><Pencil size={13}/></button>{showArchived ? <button type="button" aria-label={"Restore " + c.title} title="Restore conversation" onClick={()=>void restoreConversation(c)} className="grid min-h-11 min-w-11 shrink-0 place-items-center rounded-lg text-slate-500 transition hover:bg-white/[0.08] hover:text-white"><RotateCw size={13}/></button> : <button type="button" aria-label={"Archive " + c.title} title="Archive conversation" onClick={()=>void archiveConversation(c)} className="grid min-h-11 min-w-11 shrink-0 place-items-center rounded-lg text-slate-500 transition hover:bg-white/[0.08] hover:text-white"><Archive size={13}/></button>}<button type="button" aria-label={"Delete " + c.title} title="Delete conversation permanently" onClick={()=>void deleteConversation(c)} className="grid min-h-11 min-w-11 shrink-0 place-items-center rounded-lg text-slate-500 transition hover:bg-red-400/10 hover:text-red-200"><Trash2 size={13}/></button></div>)}{!visibleConversations.length && <p className="px-3 py-2 text-xs leading-5 text-slate-600">{conversationSearch.trim() ? "No conversations match your search." : "Your conversations will appear here."}</p>}</nav>
      <div className="border-t border-white/10 pt-3"><div className="mb-3 truncate px-2 text-xs text-slate-500">{session?.user?.email}</div><button onClick={()=>void signOut()} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-slate-400 hover:bg-white/[0.05] hover:text-white"><LogOut size={16}/> Sign out</button></div>
    </aside>
    <section className="flex min-w-0 flex-1 flex-col">
      <header className="samura-topbar flex h-14 sm:h-[72px] shrink-0 items-center justify-between border-b border-white/[0.08] px-4 sm:px-7"><div className="flex items-center gap-3"><button aria-label="Open navigation" aria-expanded={sidebarOpen} onClick={()=>setSidebarOpen(true)} className="grid min-h-11 min-w-11 place-items-center rounded-lg hover:bg-white/[0.06] md:hidden"><Menu size={19}/></button><div><p className="whitespace-nowrap text-sm font-semibold">SAMURA<span className="hidden sm:inline"> Chat</span></p><p className="hidden text-[11px] text-slate-500 sm:block">Your private intelligence workspace</p></div></div><div className="flex items-center gap-1">{activeId && messages.length > 0 && <button type="button" onClick={exportActiveConversation} aria-label="Export conversation as Markdown" title="Export conversation" className="rounded-lg p-2 text-slate-400 hover:bg-white/[0.06] hover:text-white"><Download size={15}/></button>}<button type="button" onClick={()=>setToolsOpen(v=>!v)} aria-expanded={toolsOpen} aria-label="Tools" title="Tools" className="flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-xs text-slate-300 hover:bg-white/[0.06] hover:text-white sm:px-3"><Wrench size={15}/><span className="hidden sm:inline">Tools</span></button><Link href="/studio" aria-label="Studio" title="Studio" className="flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-xs text-[var(--accent)] hover:bg-white/[0.06] sm:px-3"><Sparkles size={15}/><span className="hidden sm:inline">Studio</span></Link><button onClick={()=>void newConversation()} aria-label="New chat" title="New chat" className="flex items-center gap-2 whitespace-nowrap rounded-xl px-2.5 py-2 sm:px-3 text-xs text-slate-400 hover:bg-white/[0.06] hover:text-white"><MessageSquarePlus size={16}/><span className="hidden whitespace-nowrap sm:inline">New chat</span></button></div></header>
      <div ref={messagesScrollRef} role="log" aria-label="Conversation" aria-live="polite" className="samura-message-scroll flex-1 overflow-y-auto">
        {messages.length === 0 ? <div className="samura-welcome mx-auto flex min-h-full max-w-4xl flex-col justify-center px-5 py-12"><div className="mb-5 grid h-12 w-12 place-items-center rounded-2xl border border-[var(--accent)]/20 bg-[var(--accent)]/[0.07] text-[var(--accent)]"><Sparkles size={23}/></div><p className="text-xs font-bold uppercase tracking-[0.23em] text-[var(--accent)]">Your thinking space</p><h1 className="mt-3 font-[family-name:var(--font-space)] text-4xl tracking-tight sm:text-5xl">What are we working<br className="hidden sm:block"/> on today?</h1><p className="mt-5 max-w-lg text-sm leading-7 text-[var(--muted)]">Ask a question, explore an idea, or work through a challenge. Your conversations are saved to your account.</p><div className="mt-8 grid gap-3 sm:grid-cols-2">{["Help me turn an idea into a practical plan","Explain a complex topic in simple language","Review this code and help me debug it","Help me research a new business opportunity"].map(s=><button key={s} onClick={()=>setDraft(s)} className="rounded-2xl border border-white/10 bg-white/[0.025] p-4 text-left text-sm text-slate-300 transition hover:border-[var(--accent)]/30 hover:bg-white/[0.045]">{s}<span className="mt-2 block text-xs text-slate-600">Use this prompt ↗</span></button>)}</div><nav aria-label="Get started" className="mt-8 grid gap-3 sm:grid-cols-3">{[["1 · Connect your tools","GitHub and Vercel, under your control","/studio/connect"],["2 · Set up your workspace","Projects, memory and assistants","/studio/workspace"],["3 · Explore Studio","Documents, research and data tools","/studio"]].map(([t,d,href])=><Link key={href} href={href} className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 transition hover:border-[var(--accent)]/30 hover:bg-white/[0.04]"><span className="block text-sm font-semibold text-slate-200">{t}</span><span className="mt-1 block text-xs leading-5 text-slate-500">{d}</span></Link>)}</nav></div> :
        <div className="samura-thread mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">{hasOlderMessages && <div className="mb-6 flex justify-center"><button type="button" onClick={() => void loadOlderMessages()} disabled={loadingOlderMessages} aria-busy={loadingOlderMessages} className="min-h-11 rounded-xl border border-white/10 px-4 py-2 text-xs text-slate-300 transition hover:bg-white/[0.05] disabled:opacity-50">{loadingOlderMessages ? "Loading older messages…" : "Load older messages"}</button></div>}{messages.map(m=><article key={m.id} data-role={m.role} className="samura-message mb-9 flex gap-3 sm:gap-4"><div className={"mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-xl " + (m.role==="assistant" ? "bg-[var(--accent)]/10 text-[var(--accent)]" : "bg-white/10 text-slate-300")}>{m.role==="assistant" ? <AudioWaveform size={17}/> : <span className="text-xs font-bold">YOU</span>}</div><div className="min-w-0 flex-1 pt-1"><div className="samura-message-head mb-2 flex items-center justify-between gap-2"><p className="shrink-0 text-xs font-semibold text-slate-400">{m.role==="assistant" ? "SAMURA" : "You"}</p><div className="samura-message-actions flex shrink-0 items-center gap-0.5">{m.role === "user" && m.content && !streaming && messages.filter(item => item.role === "user").at(-1)?.id === m.id && <button type="button" onClick={() => void editLatestUserMessage(m)} aria-label="Edit latest message" title="Edit and resubmit this message" className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-slate-500 transition hover:bg-white/[0.06] hover:text-slate-200"><Pencil size={13}/><span>Edit</span></button>}{m.role === "assistant" && m.content && m.status !== "streaming" && m.status !== "unsaved" && <><button type="button" onClick={() => void regenerateResponse(m)} disabled={streaming || messages.filter(item => item.role === "assistant").at(-1)?.id !== m.id} aria-label="Regenerate response" title="Regenerate latest response" className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-slate-500 transition hover:bg-white/[0.06] hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-30"><RotateCw size={13}/><span>Regenerate</span></button><button type="button" onClick={() => toggleReadAloud(m)} aria-label={speakingMessageId === m.id ? "Stop reading response" : "Read response aloud"} title={speakingMessageId === m.id ? "Stop reading" : "Read aloud"} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-slate-500 transition hover:bg-white/[0.06] hover:text-slate-200">{speakingMessageId === m.id ? <Square size={13}/> : <Volume2 size={13}/>}<span>{speakingMessageId === m.id ? "Stop" : "Read aloud"}</span></button><button type="button" onClick={() => void copyMessage(m)} aria-label={copiedMessageId === m.id ? "Response copied" : "Copy response"} title={copiedMessageId === m.id ? "Copied" : "Copy response"} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-slate-500 transition hover:bg-white/[0.06] hover:text-slate-200">{copiedMessageId === m.id ? <Check size={13}/> : <Clipboard size={13}/>}<span>{copiedMessageId === m.id ? "Copied" : "Copy"}</span></button></>}</div></div>{m.content ? <div className="prose prose-invert prose-sm max-w-none break-words leading-7 prose-pre:overflow-x-auto prose-pre:rounded-xl prose-pre:border prose-pre:border-white/10 prose-pre:bg-black/30 prose-code:text-[var(--accent)] prose-a:text-[var(--accent)]"><ReactMarkdown remarkPlugins={[remarkGfm]} components={{ img: () => null }}>{m.content}</ReactMarkdown></div> : <span className="samura-thinking" role="status" aria-label="SAMURA is thinking"><span className="samura-skeleton" aria-hidden="true"/><span className="samura-skeleton samura-loading-line-short" aria-hidden="true"/><span className="sr-only">Thinking</span></span>}{m.role === "assistant" && m.content && m.status !== "streaming" && <CodeFileCards content={m.content} />}{m.role === "assistant" && m.meta && <p className="mt-2 text-[11px] text-slate-500">{m.meta.model}{m.meta.provider ? " via " + m.meta.provider : ""}{typeof m.meta.elapsedMs === "number" ? " · " + Math.round(m.meta.elapsedMs / 1000) + "s" : ""}{typeof m.meta.firstTokenMs === "number" ? " · first token " + (Math.round(m.meta.firstTokenMs / 100) / 10) + "s" : ""}</p>}{(m.status==="failed" || m.status==="unsaved") && <div className="mt-2 flex items-center gap-3 text-xs text-amber-300"><span>{m.status === "unsaved" ? "This response was not saved." : "This response did not finish."}</span><button onClick={() => { if (m.role === "user") { setDraft(m.content); return; } const previousUser = messages.slice(0, messages.indexOf(m)).reverse().find(item => item.role === "user"); if (previousUser) setDraft(previousUser.content); }} className="underline underline-offset-2 hover:text-white">Retry in composer</button></div>}{m.status==="stopped" && <p className="mt-2 text-xs text-slate-500">Generation stopped.</p>}</div></article>)}<div ref={bottomRef}/></div>}
      </div>
      <div className="samura-composer-dock shrink-0 px-2 pb-2 pt-1 sm:px-6 sm:pb-5 sm:pt-2"><div className="mx-auto max-w-3xl">{error && <div role="alert" className="mb-3 flex items-start justify-between gap-3 rounded-xl border border-amber-300/20 bg-amber-300/[0.06] px-4 py-3 text-sm text-amber-100"><span>{error}</span><button aria-label="Dismiss error" onClick={()=>setError("")}><X size={16}/></button></div>}{toolsOpen && <nav aria-label="SAMURA tools" className="mb-2 grid grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-[#0c111b] p-2 sm:grid-cols-4">{[["Agent","/studio/agent"],["Web research","/studio/research"],["Create image","/studio/create"],["Documents","/studio/documents"],["Data analysis","/studio/data-analysis"],["File analysis","/studio/file-analysis"],["Connect tools","/studio/connect"],["GitHub engine","/studio/github-engine"],["Terminal","/studio/terminal"],["Workspace","/studio/workspace"]].map(([label,href])=><Link key={href} href={href} className="rounded-xl border border-white/10 px-3 py-2.5 text-center text-xs font-medium text-slate-200 transition hover:border-[var(--accent)]/40 hover:bg-white/[0.04]">{label}</Link>)}</nav>}{streaming && <p role="status" aria-live="polite" className="mb-2 px-2 text-xs text-slate-400">{streamMeta ? streamMeta.model + " via " + streamMeta.provider + " · " : "Connecting to model · "}{streamElapsed}s{streamSlow ? " · This is taking longer than usual. You can stop and retry." : ""}</p>}<form onSubmit={sendMessage} aria-busy={streaming || Boolean(attaching)} className="samura-composer block rounded-[26px] border border-white/15 bg-[#111722] p-2 shadow-2xl focus-within:border-[var(--accent)]/40 sm:p-3"><div className="samura-composer-tabs hidden items-center gap-2 px-2 pb-2 sm:flex"><button type="button" onClick={()=>setMode("chat")} aria-pressed={mode === "chat"} className={"rounded-lg px-3 py-1.5 text-xs transition " + (mode === "chat" ? "bg-[var(--accent)]/15 text-[var(--accent)]" : "text-slate-400 hover:bg-white/[0.05]")}>Chat</button><button type="button" onClick={()=>setMode("code")} aria-pressed={mode === "code"} className={"rounded-lg px-3 py-1.5 text-xs transition " + (mode === "code" ? "bg-[var(--accent)]/15 text-[var(--accent)]" : "text-slate-400 hover:bg-white/[0.05]")}>Code</button>{editingMessageId && <button type="button" onClick={() => { setEditingMessageId(""); setDraft(""); }} className="ml-auto rounded-lg px-2 py-1 text-[10px] text-amber-200 hover:bg-white/[0.05]">Cancel edit</button>}<span className={editingMessageId ? "text-[10px] text-amber-200" : "ml-auto text-[10px] text-slate-600"}>{editingMessageId ? "Editing latest message" : mode === "code" ? "Code-focused responses" : "General assistant"}</span></div>{editingMessageId && <div className="mb-2 flex items-center justify-between gap-3 rounded-xl border border-amber-300/25 bg-amber-300/[0.07] px-3 py-2 text-xs text-amber-100 sm:hidden"><span>Editing latest message</span><button type="button" onClick={() => { setEditingMessageId(""); setDraft(""); }} className="min-h-11 rounded-lg border border-amber-200/30 px-3 font-semibold">Cancel edit</button></div>}<div className="flex flex-wrap items-center gap-1.5 px-1 pb-2 sm:px-2" aria-label="Chat tools">
          <label className="sr-only" htmlFor="samura-model">Model</label>
          <select id="samura-model" value={modelId} onChange={e=>setModelId(e.target.value)} disabled={streaming} className="min-h-11 max-w-[180px] rounded-full border border-white/10 bg-white/[0.03] px-3 text-xs text-slate-200 outline-none disabled:opacity-50">
            <option value="auto">Auto, fastest</option>
            {(chatOptions?.models ?? []).map(option=><option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
          <button type="button" onClick={()=>setResearchOn(v=>!v)} aria-pressed={researchOn} disabled={streaming || chatOptions?.researchAvailable === false} title={chatOptions?.researchAvailable === false ? "Web research is not configured yet" : "Run web research for this message"} className={"inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-xs transition disabled:opacity-40 " + (researchOn ? "border-[var(--accent)]/50 bg-[var(--accent)]/15 text-[var(--accent)]" : "border-white/10 text-slate-300 hover:bg-white/[0.05]")}><Globe size={14}/>Research{chatOptions?.researchAvailable === false ? " off" : ""}</button>
          <button type="button" onClick={()=>fileInputRef.current?.click()} disabled={streaming || Boolean(attaching)} aria-busy={Boolean(attaching)} title="Attach PDF, DOCX or XLSX up to 4 MB, or a text file. Extracted text is capped at 30,000 characters. Scanned PDFs cannot be read." className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/10 px-3 text-xs text-slate-300 transition hover:bg-white/[0.05] disabled:opacity-50"><Paperclip size={14} aria-hidden="true"/>{attaching ? "Extracting" : "Attach"}</button>
          <input ref={fileInputRef} type="file" accept={FILE_ACCEPT} className="hidden" aria-label="Attach a PDF, DOCX, XLSX or text file" onChange={e=>{ void onAttachFile(e.target.files?.[0]); e.target.value=""; }} />
          {(chatOptions?.projects.length ?? 0) > 0 && <><label className="sr-only" htmlFor="samura-project">Project</label><select id="samura-project" value={projectId} onChange={e=>setProjectId(e.target.value)} disabled={streaming} className="min-h-11 max-w-[160px] rounded-full border border-white/10 bg-white/[0.03] px-3 text-xs text-slate-200 outline-none disabled:opacity-50"><option value="">No project</option>{chatOptions?.projects.map(project=><option key={project.id} value={project.id}>{project.name}</option>)}</select></>}
          <label className="sr-only" htmlFor="samura-connector">Connector focus</label>
          <select id="samura-connector" value={connectorFocus} onChange={e=>setConnectorFocus(e.target.value)} disabled={streaming} className="min-h-11 max-w-[160px] rounded-full border border-white/10 bg-white/[0.03] px-3 text-xs text-slate-200 outline-none disabled:opacity-50">
            <option value="">All connectors</option>
            {["GitHub","Vercel","Google Drive","Slack"].map(name=><option key={name} value={name}>{name}{chatOptions && !chatOptions.connectors.unknown ? (chatOptions.connectors.connected.includes(name) ? " connected" : " not connected") : ""}</option>)}
          </select>
          {attaching && <span role="status" aria-live="polite" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-3 text-xs text-slate-200"><span aria-hidden="true" className="samura-skeleton h-3 w-16"/><span className="max-w-[200px] truncate">Extracting text from {attaching}</span></span>}
          {attachment && <span className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--accent)]/40 bg-[var(--accent)]/10 pl-3 pr-1 text-xs text-slate-100"><Paperclip size={13} aria-hidden="true"/><span className="max-w-[160px] truncate">{attachment.name}</span>{attachment.note && <span className="hidden text-[10px] text-slate-400 sm:inline">{attachment.note}</span>}<button type="button" onClick={()=>setAttachment(null)} aria-label="Remove attachment" className="grid min-h-11 min-w-11 place-items-center rounded-full hover:bg-white/10"><X size={13}/></button></span>}
        </div>
        {chatOptions && <p className="px-3 pb-2 text-[11px] text-slate-500" role="status">{chatOptions.connectors.unknown ? "Connector state could not be checked. See Studio Connect for live state." : chatOptions.connectors.connected.length ? "Connected: " + chatOptions.connectors.connected.join(", ") : "No connectors connected yet. Connect in Studio Connect."}</p>}
        <textarea ref={composerRef} value={draft} onChange={e=>{setDraft(e.target.value); const el=e.currentTarget; el.style.height="auto"; el.style.height=Math.min(el.scrollHeight,120)+"px";}} onKeyDown={handleComposerKey} disabled={streaming} rows={1} maxLength={48000} aria-label="Message SAMURA" placeholder={mode === "code" ? "Describe what you want to build or debug…" : "Message SAMURA…"} className="samura-composer-input max-h-[120px] min-h-[44px] w-full resize-none overflow-y-auto bg-transparent px-3 py-2.5 text-[16px] leading-6 sm:max-h-40 sm:min-h-[62px] sm:resize-y sm:py-3 sm:text-[15px] sm:leading-7 text-white outline-none placeholder:text-slate-600 disabled:opacity-60" /><div className="samura-composer-actions flex items-center justify-between gap-2 px-1 pb-0.5 sm:px-2 sm:pb-1"><div className="flex items-center gap-1 rounded-full border border-white/10 p-0.5 sm:hidden" role="group" aria-label="Mode"><button type="button" onClick={()=>setMode("chat")} aria-pressed={mode === "chat"} className={"min-h-11 rounded-full px-3 py-1.5 text-xs transition " + (mode === "chat" ? "bg-[var(--accent)]/15 text-[var(--accent)]" : "text-slate-400")}>Chat</button><button type="button" onClick={()=>setMode("code")} aria-pressed={mode === "code"} className={"min-h-11 rounded-full px-3 py-1.5 text-xs transition " + (mode === "code" ? "bg-[var(--accent)]/15 text-[var(--accent)]" : "text-slate-400")}>Code</button></div><span className="hidden text-[10px] text-slate-600 sm:block">Enter to send · Shift + Enter for a new line{draft.length > 40000 ? " · " + draft.length.toLocaleString() + " / 48,000" : ""}</span><div className="flex items-center gap-2">{!streaming && <button type="button" onClick={toggleVoiceInput} aria-pressed={voiceListening} title={voiceListening ? "Stop voice typing" : "Dictate a message"} className={"flex min-h-11 items-center justify-center gap-1.5 rounded-full border px-3 text-xs transition sm:rounded-xl sm:py-2 " + (voiceListening ? "border-red-300/30 bg-red-300/10 text-red-200" : "border-white/10 text-slate-300 hover:bg-white/[0.05]")}><span className="sr-only">{voiceListening ? "Stop voice typing" : "Start voice typing"}</span>{voiceListening ? <MicOff size={14}/> : <Mic size={14}/>}<span>{voiceStarting ? "Starting" : voiceListening ? "Listening" : "Voice"}</span></button>}{streaming ? <button type="button" onClick={()=>abortRef.current?.abort()} aria-label="Stop generating" className="flex h-11 w-11 items-center justify-center gap-2 rounded-full bg-white/10 text-xs text-white hover:bg-white/15 sm:h-auto sm:w-auto sm:rounded-xl sm:px-3 sm:py-2"><Square size={13}/><span className="hidden sm:inline">Stop</span></button> : <button disabled={(!draft.trim() && !attachment) || Boolean(attaching) || voiceListening || voiceStarting} aria-label="Send message" className="flex h-11 w-11 items-center justify-center gap-2 rounded-full bg-[var(--accent)] text-xs font-bold sm:h-auto sm:w-auto sm:rounded-xl sm:px-3 sm:py-2 text-[#07120e] transition hover:bg-white disabled:opacity-30"><Send size={15}/><span className="hidden sm:inline">Send</span></button>}</div></div></form><p className="mt-2 hidden text-center text-[10px] leading-4 text-slate-600 sm:block">SAMURA can make mistakes. Verify important information. Provider usage may incur costs.</p></div></div>
    </section>
  </main>;
}
