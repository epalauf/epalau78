import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { GeneratedScene, SYSTEM_PROMPT, toSceneResult, type SceneResult } from "./sceneSchema";

/**
 * Claude provider (paid). Structured outputs guarantee the schema; a
 * server-side fallback retries on another model if the request is declined.
 * Throws Anthropic.* errors; returns null for refusals or unusable output.
 */
export async function generateWithClaude(prompt: string, locale: string): Promise<SceneResult | null> {
  const client = new Anthropic();
  const response = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    // Thinking stays adaptive (the default); medium effort balances quality and wait time
    output_config: {
      effort: "medium",
      format: betaZodOutputFormat(GeneratedScene),
    },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: `${prompt}\n\n(Interface language: ${locale})` }],
  });

  if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") return null;
  return response.parsed_output ? toSceneResult(response.parsed_output) : null;
}
