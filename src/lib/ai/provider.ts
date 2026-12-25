import "server-only";
import OpenAI from "openai";
import { getServerEnv } from "@/lib/env";
import { getAIProviderConfig, getAIProviderConfigs, orderChatProviderConfigs } from "@/lib/ai/provider-config";

export { getAIProviderConfig, getAIProviderConfigs } from "@/lib/ai/provider-config";

function clientFor(config: ReturnType<typeof getAIProviderConfig>) {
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
