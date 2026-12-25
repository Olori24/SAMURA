import "server-only";
import OpenAI from "openai";
import { getServerEnv } from "@/lib/env";
import { getAIProviderConfig, getAIProviderConfigs, orderChatProviderConfigs } from "@/lib/ai/provider-config";

export { getAIProviderConfig, getAIProviderConfigs } from "@/lib/ai/provider-config";

function clientFor(config: ReturnType<typeof getAIProviderConfig>): {
  client: OpenAI;
  provider: ReturnType<typeof getAIProviderConfig>["provider"];
  model: string;
  extraBody?: Record<string, unknown>;
} {
  const client = new OpenAI({
    apiKey: config.apiKey,
    ...(config.baseURL ? { baseURL: config.baseURL } : {}),
    timeout: 50_000,
    maxRetries: 0,
  });
  return {
    client,
    provider: config.provider,
    model: config.model,
    // OpenRouter free models are reasoning models: uncapped reasoning
    // can consume the entire output budget and return empty content
    // with finish length. Cap reasoning low and exclude it from the
    // answer so the budget goes to real content.
    ...(config.provider === "openrouter"
      ? { extraBody: { reasoning: { effort: "low", exclude: true } } }
      : config.provider === "gemini"
        // Gemini 3.8 Flash defaults to medium thinking and works
        // harder on complex tasks; uncapped, its first content token
        // missed the 12s chat budget in production on 25 Dec 2026
        // ("first token timeout after 12000ms") and the turn silently
        // fell back. The OpenAI-compatible layer maps reasoning_effort
        // to thinking level; low is valid, minimal is rejected.
        ? { extraBody: { reasoning_effort: "low" } }
        : {}),
  };
}

export function createAIClient(env: ReturnType<typeof getServerEnv>) {
  return clientFor(getAIProviderConfig(env));
}

/**
 * Every configured provider as a ready client, selected provider first.
 * Agent synthesis walks this chain so an empty answer or a provider
 * error falls through to the next configured provider instead of
 * failing the whole run.
 */
export function createAIClients(env: ReturnType<typeof getServerEnv>) {
  return getAIProviderConfigs(env).map(clientFor);
}


/** Chat clients in speed order, or null for an unconfigured model id. */
export function createChatAIClients(env: ReturnType<typeof getServerEnv>, requestedModelId?: string) {
  const configs = orderChatProviderConfigs(env, requestedModelId);
  if (!configs) return null;
  return configs.map(clientFor);
}
