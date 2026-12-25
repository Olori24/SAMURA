export interface AIProviderEnv {
  SAMURA_AI_PROVIDER: "ollama" | "openai" | "gemini" | "openrouter";
  SAMURA_OLLAMA_BASE_URL: string;
  SAMURA_OLLAMA_MODEL: string;
  OPENAI_API_KEY?: string;
  SAMURA_OPENAI_MODEL: string;
  OPENROUTER_API_KEY?: string;
  SAMURA_OPENROUTER_MODEL: string;
  GEMINI_API_KEY?: string;
  SAMURA_GEMINI_MODEL: string;
  NODE_ENV?: string;
}

export function getAIProviderConfig(env: AIProviderEnv) {
  if (env.SAMURA_AI_PROVIDER === "openai") {
    if (!env.OPENAI_API_KEY) {
      throw new Error("OpenAI provider selected but OPENAI_API_KEY is not configured.");
    }
    return {
      provider: "openai" as const,
      model: env.SAMURA_OPENAI_MODEL,
      apiKey: env.OPENAI_API_KEY,
      baseURL: undefined,
    };
  }

  if (env.SAMURA_AI_PROVIDER === "openrouter") {
    if (!env.OPENROUTER_API_KEY) {
      throw new Error("OpenRouter provider selected but OPENROUTER_API_KEY is not configured.");
    }
    return {
      provider: "openrouter" as const,
      model: env.SAMURA_OPENROUTER_MODEL,
      apiKey: env.OPENROUTER_API_KEY,
      baseURL: "https://openrouter.ai/api/v1",
    };
  }

  if (env.SAMURA_AI_PROVIDER === "gemini") {
    if (!env.GEMINI_API_KEY) {
      throw new Error("Gemini provider selected but GEMINI_API_KEY is not configured.");
    }
    return {
      provider: "gemini" as const,
      model: env.SAMURA_GEMINI_MODEL,
      apiKey: env.GEMINI_API_KEY,
      baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
    };
  }

  if (env.NODE_ENV === "production") {
    const host = new URL(env.SAMURA_OLLAMA_BASE_URL).hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]") {
      throw new Error("Ollama is configured for localhost in production; configure a reachable, secured Ollama endpoint.");
    }
  }

  return {
    provider: "ollama" as const,
    model: env.SAMURA_OLLAMA_MODEL,
    // Ollama's local OpenAI-compatible endpoint ignores the key. This is not a secret.
    apiKey: "ollama",
    baseURL: env.SAMURA_OLLAMA_BASE_URL,
  };
}

export type AIProviderConfig = ReturnType<typeof getAIProviderConfig>;

/**
 * Ordered provider fallback chain. The selected provider comes first,
 * then every other hosted provider whose key is already configured, so
 * one provider returning an empty answer, a rate limit or a model error
 * never kills a run on its own. Ollama only joins the chain when it is
 * the selected provider, because a local endpoint is not a production
 * fallback. No new provider is introduced and no key is invented: a
 * provider without a configured key is simply absent from the chain.
 */
export function getAIProviderConfigs(env: AIProviderEnv): AIProviderConfig[] {
  const chain: AIProviderConfig[] = [getAIProviderConfig(env)];
  const hosted: Array<AIProviderEnv["SAMURA_AI_PROVIDER"]> = ["gemini", "openrouter", "openai"];
  for (const provider of hosted) {
    if (provider === env.SAMURA_AI_PROVIDER) continue;
    try {
      chain.push(getAIProviderConfig({ ...env, SAMURA_AI_PROVIDER: provider }));
    } catch {
      // Key not configured for this provider, so it cannot be a fallback.
    }
  }
  return chain;
}

export type ChatModelOption = {
  id: string;
  provider: AIProviderConfig["provider"];
  model: string;
  label: string;
};

/** Speed rank measured in production 24 Dec 2026: the selected
 * openrouter/free reasoning route took over 24s for one sentence.
 * Auto therefore prefers hosted non-reasoning providers first and
 * keeps the free reasoning route as fallback, not the default. */
const SPEED_RANK: Record<AIProviderConfig["provider"], number> = {
  gemini: 0,
  openai: 1,
  ollama: 2,
  openrouter: 3,
};

export function chatModelId(config: AIProviderConfig): string {
  return config.provider + ":" + config.model;
}

/** Only providers with a configured key are offered. No key, no option. */
export function getChatModelOptions(env: AIProviderEnv): ChatModelOption[] {
  return getAIProviderConfigs(env)
    .slice()
    .sort((a, b) => SPEED_RANK[a.provider] - SPEED_RANK[b.provider])
    .map((config) => ({
      id: chatModelId(config),
      provider: config.provider,
      model: config.model,
      label: config.model + " (" + config.provider + ")",
    }));
}

/**
 * Ordered configs for one chat turn. No explicit pick means Auto:
 * fastest configured provider first, rest as fallback. An explicit
 * pick goes first with the same fallback behind it. An id that is
 * not configured returns null so the caller can reject it honestly
 * instead of silently using a different model.
 */
export function orderChatProviderConfigs(
  env: AIProviderEnv,
  requestedModelId?: string,
): AIProviderConfig[] | null {
  const configs = getAIProviderConfigs(env)
    .slice()
    .sort((a, b) => SPEED_RANK[a.provider] - SPEED_RANK[b.provider]);
  if (!requestedModelId || requestedModelId === "auto") return configs;
  const index = configs.findIndex((config) => chatModelId(config) === requestedModelId);
  if (index < 0) return null;
  const [chosen] = configs.splice(index, 1);
  return [chosen, ...configs];
}
