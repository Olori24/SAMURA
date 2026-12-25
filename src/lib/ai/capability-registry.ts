export type CapabilityStatus = "available" | "needs_configuration" | "planned";

export interface Capability {
  id: string;
  name: string;
  status: CapabilityStatus;
  description: string;
  requirement?: string;
}

interface CapabilityInputs {
  runtimeConfigured: boolean;
  chatConfigured: boolean;
  imageConfigured: boolean;
  webSearchConfigured: boolean;
}

export function buildCapabilityRegistry(input: CapabilityInputs): Capability[] {
  return [
    {
      id: "chat",
      name: "AI chat",
      status: input.runtimeConfigured && input.chatConfigured ? "available" : "needs_configuration",
      description: "Streaming conversations with saved history.",
      ...(!input.runtimeConfigured
        ? { requirement: "Application database and authentication configuration" }
        : !input.chatConfigured
          ? { requirement: "A working server-side AI model connection" }
          : {}),
    },
    {
      id: "code",
      name: "Code assistant",
      status: input.runtimeConfigured && input.chatConfigured ? "available" : "needs_configuration",
      description: "Code-focused answers through the existing chat workflow.",
      ...(!input.runtimeConfigured
        ? { requirement: "Application database and authentication configuration" }
        : !input.chatConfigured
          ? { requirement: "A working server-side AI model connection" }
          : {}),
    },
    {
      id: "documents",
      name: "Document workspace",
      status: input.runtimeConfigured ? "available" : "needs_configuration",
      description: "Create, edit, save, reopen, and export account-owned text documents.",
      ...(!input.runtimeConfigured ? { requirement: "Application database and authentication configuration" } : {}),
    },
    {
      id: "image_generation",
      name: "Image generation",
      status: input.runtimeConfigured && input.imageConfigured ? "available" : "needs_configuration",
      description: "Generate images from text prompts.",
      ...(!input.runtimeConfigured
        ? { requirement: "Application database and authentication configuration" }
        : !input.imageConfigured
          ? { requirement: "An administrator-configured image-generation service and valid access" }
          : {}),
    },
    {
      id: "web_search",
      name: "Web search and research",
      status: input.runtimeConfigured && input.webSearchConfigured ? "available" : "needs_configuration",
      description: "Search public web sources and produce a source-grounded report with links.",
      ...(!input.runtimeConfigured
        ? { requirement: "Application database and authentication configuration" }
        : !input.webSearchConfigured
          ? { requirement: "A configured Gemini Search path, or Tavily plus a working AI model connection" }
          : {}),
    },
    {
      id: "file_analysis",
      name: "Text file analysis and citations",
      status: input.runtimeConfigured && input.chatConfigured ? "available" : "needs_configuration",
      description: "Analyze PDF, DOCX, XLSX, TXT, Markdown, CSV, JSON, logs, and source-code text with source line citations. Scanned PDFs cannot be read (no OCR).",
      ...(!input.runtimeConfigured
        ? { requirement: "Application database and authentication configuration" }
        : !input.chatConfigured
          ? { requirement: "A working server-side AI model connection" }
          : {}),
    },
    {
      id: "data_analysis",
      name: "CSV data analysis",
      status: "available",
      description: "Preview CSV files locally in the browser, calculate basic numeric summaries, view a quick numeric bar chart, and export a summary CSV. Spreadsheet formats and advanced charting are not yet supported.",
    },
    {
      id: "voice",
      name: "Voice typing and read-aloud",
      status: input.runtimeConfigured && input.chatConfigured ? "available" : "needs_configuration",
      description: "Browser speech-to-text dictation and text-to-speech playback. Real-time duplex voice conversations are not yet supported.",
      ...(!input.runtimeConfigured
        ? { requirement: "Application database and authentication configuration" }
        : !input.chatConfigured
          ? { requirement: "A working server-side AI model connection" }
          : {}),
    },
    {
      id: "memory_projects",
      name: "Memory, projects and assistants",
      status: input.runtimeConfigured ? "available" : "needs_configuration",
      description: "User-controlled memory, projects, custom assistants, sharing, export and account deletion in Studio Workspace.",
    },
    {
      id: "connectors",
      name: "Connectors and tools",
      status: input.runtimeConfigured ? "available" : "needs_configuration",
      description: "GitHub and Vercel connectors, any public HTTPS MCP server, and built-in text tools in Studio Connect. Google Drive (drive.file) and Slack (search) activate when their OAuth credentials are configured.",
    },
    {
      id: "complete_output",
      name: "Complete files, no truncated dumps",
      status: input.runtimeConfigured && input.chatConfigured ? "available" : "needs_configuration",
      description: "Long answers auto-continue until finished. Every code file can be downloaded on its own, as a bundle, or saved to Documents as a workspace artifact.",
    },
    {
      id: "terminal",
      name: "Terminal sandbox and API explorer",
      status: "available",
      description: "Run JavaScript in an isolated browser worker with no network and a 5 second limit, and explore SAMURA APIs read only. GitHub, Vercel and MCP writes stay approval gated.",
    },
    {
      id: "logical_sandbox",
      name: "Logical sandbox per agent run",
      status: input.runtimeConfigured ? "available" : "needs_configuration",
      description: "Every agent run carries a named logical sandbox manifest: run scoped owner only workspace, guarded public HTTPS read only with private ranges blocked, browser JavaScript terminal with no network and a 5 second limit, a read tool allowlist copied from the plan, and approval gates for write, publish, deploy, delete, spend and external contact. Studio Agent shows the sandbox panel and event log, exports the full run record, and destroys the run workspace on owner confirm. Terminal runs become destroy eligible after 30 days. Deletion is manual only, and a run waiting for approval never expires.",
    },
    {
      id: "virtual_computer",
      name: "Separate virtual computer per run",
      status: "planned",
      description: "A real browser, container or VM per run is not live today. The sandbox contract is defined, and only the logical sandbox is implemented.",
      requirement: "An approved sandbox service that proves isolation, network egress control, secret handling, snapshot restore, destroy verification and cost caps",
    },
    {
      id: "multi_model_fallback",
      name: "Multi model routing and fallback",
      status: input.runtimeConfigured && input.chatConfigured ? "available" : "needs_configuration",
      description: "Agent synthesis tries the selected model route first, then other configured routes with smaller budgets and chunk continuation. An empty answer is a failed attempt, never an empty delivery.",
      ...(!input.runtimeConfigured
        ? { requirement: "Application database and authentication configuration" }
        : !input.chatConfigured
          ? { requirement: "A working server-side AI model connection" }
          : {}),
    },
    {
      id: "workforce_metrics",
      name: "Workforce metrics and run artifacts",
      status: input.runtimeConfigured ? "available" : "needs_configuration",
      description: "Every opened agent run shows specialist metrics from its stored checkpoints and handoffs, plus one shared artifact list of complete files, incomplete fragments, cited sources and browser evidence.",
      ...(!input.runtimeConfigured ? { requirement: "Application database and authentication configuration" } : {}),
    },
    {
      id: "public_capability_status",
      name: "Public capability status",
      status: "available",
      description: "Anyone can read live, setup required and planned capability state at /capabilities. The page shows state only, never private configuration values.",
    },
    {
      id: "agent_workflows",
      name: "Agent workflows",
      status: input.runtimeConfigured ? "available" : "needs_configuration",
      description: "Workforce agent in Studio Agent: a supervisor delegates to specialist roles in parallel across cited web search, guarded page reads with evidence hashes, your workspace, GitHub and Vercel when connected. Runs are stored with checkpoints and history, can be queued, and resume after a block or failure. Writes stop for your approval. Scheduled tasks run for real: daily cron plus catch-up on workspace open.",
    },
  ];
}
