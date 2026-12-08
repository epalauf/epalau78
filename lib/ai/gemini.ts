import "server-only";

import { z } from "zod";
import { GeneratedScene, SYSTEM_PROMPT, toSceneResult, type SceneResult } from "./sceneSchema";

/**
 * Gemini provider via Google's Interactions API (free tier available).
 * Free-tier models are frequently overloaded (HTTP 503); callers fall back
 * to the recipe generator, so failures here are expected and harmless.
 * Note: on Google's free tier, prompts may be used to improve their products.
 *
 * Docs: https://aistudio.google.com/docs/structured-output
 *       https://aistudio.google.com/api-reference/interactions-api
 */
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions";
const API_REVISION = "2026-05-20";
/**
 * Free-tier models. Flash-Lite answers in ~11 s (and says "busy" in ~4 s);
 * Hydrogen gives richer worlds but takes 20-70 s and is often overloaded,
 * so it's the second choice. Override with GEMINI_MODEL / GEMINI_FALLBACK_MODEL.
 */
const DEFAULT_MODEL = "gemini-3.5-flash-lite";
/** Tried once when the main model is overloaded (503) or out of quota (429). */
const DEFAULT_FALLBACK_MODEL = "gemini-4-hydrogen";
/** Kept short so a busy free tier falls back to the recipe in under a minute. */
const TIMEOUT_MS = { primary: 25_000, fallback: 30_000 };

/** Errors the route maps to user-facing messages. */
export class GeminiError extends Error {
  constructor(
    readonly kind: "quota" | "auth" | "unavailable" | "failed",
    message: string,
  ) {
    super(message);
  }
}

// JSON Schema for the response, derived from the same Zod schema Claude uses
const { $schema: _ignored, ...RESPONSE_SCHEMA } = z.toJSONSchema(GeneratedScene) as Record<
  string,
  unknown
>;
void _ignored;

/** The documented response: steps[] with a model_output step holding text parts. */
type InteractionResponse = {
  status?: string;
  steps?: { type?: string; content?: { type?: string; text?: string }[] }[];
};

function outputText(body: InteractionResponse): string {
  return (body.steps ?? [])
    .filter((step) => step.type === "model_output")
    .flatMap((step) => step.content ?? [])
    .filter((part) => part.type === "text" && typeof part.text === "string")
    .map((part) => part.text)
    .join("");
}

export async function generateWithGemini(prompt: string, locale: string): Promise<SceneResult | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new GeminiError("auth", "GEMINI_API_KEY is not set");
  const primary = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const fallback = process.env.GEMINI_FALLBACK_MODEL || DEFAULT_FALLBACK_MODEL;
  try {
    return await callModel(key, primary, prompt, locale, TIMEOUT_MS.primary);
  } catch (error) {
    // Free tiers get busy: give the lighter model one chance before the recipe
    const retryable =
      error instanceof GeminiError && (error.kind === "quota" || error.kind === "unavailable");
    if (!retryable || fallback === primary) throw error;
    console.warn(`[generate-scene] ${primary} ${error.kind}, trying ${fallback}`);
    return await callModel(key, fallback, prompt, locale, TIMEOUT_MS.fallback);
  }
}

async function callModel(
  key: string,
  model: string,
  prompt: string,
  locale: string,
  timeoutMs: number,
): Promise<SceneResult | null> {
  let res: Response;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        // Header, not ?key= query param, so the key never lands in URL logs
        "x-goog-api-key": key,
        "Api-Revision": API_REVISION,
      },
      body: JSON.stringify({
        model,
        system_instruction: SYSTEM_PROMPT,
        input: `${prompt}\n\n(Interface language: ${locale})`,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: RESPONSE_SCHEMA,
        },
        generation_config: { max_output_tokens: 12000 },
        // Don't keep the interaction server-side; it's a one-shot request
        store: false,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new GeminiError("unavailable", `request failed: ${String(error)}`);
  }

  if (res.status === 429) throw new GeminiError("quota", "free-tier quota exhausted (429)");
  if (res.status === 401 || res.status === 403) {
    throw new GeminiError("auth", `key rejected (${res.status})`);
  }
  if (res.status >= 500) throw new GeminiError("unavailable", `server error ${res.status}`);
  if (!res.ok) throw new GeminiError("failed", `HTTP ${res.status}`);

  const body = (await res.json()) as InteractionResponse;
  if (body.status !== "completed") return null;

  // The schema constrains Gemini's output, but validate it ourselves too
  let json: unknown;
  try {
    json = JSON.parse(outputText(body));
  } catch {
    return null;
  }
  const parsed = GeneratedScene.safeParse(json);
  return parsed.success ? toSceneResult(parsed.data) : null;
}
