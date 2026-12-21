import "server-only";
import { buildCapabilityRegistry, type Capability } from "./capability-registry";
import { getAIProviderConfig } from "./provider-config";
import { getImageProviderConfig } from "./image-provider-config";
import { getServerEnv } from "@/lib/env";
import { isRuntimeConfigured } from "@/lib/runtime-config";

/**
 * Capability state only. Configuration is reduced to booleans here so
 * neither the signed in API nor the public page can leak a private
 * configuration value.
 */
export function currentCapabilities(): Capability[] {
  const env = getServerEnv();
  let chatConfigured = false;
  try {
    getAIProviderConfig(env);
    chatConfigured = true;
  } catch {
    chatConfigured = false;
  }
  return buildCapabilityRegistry({
    runtimeConfigured: isRuntimeConfigured(),
    chatConfigured,
    imageConfigured: Boolean(getImageProviderConfig(env)),
    webSearchConfigured: Boolean(
      (env.SAMURA_WEB_SEARCH_API_KEY && chatConfigured) ||
      (env.GEMINI_API_KEY && env.SAMURA_GEMINI_GROUNDING_ENABLED),
    ),
  });
}
