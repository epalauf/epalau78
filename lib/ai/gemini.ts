import "server-only";

import { z } from "zod";
import { GeneratedScene, SYSTEM_PROMPT, toSceneResult, type SceneResult } from "./sceneSchema";

/**
 * Gemini provider via Google's Interactions API (free tier available).
 * Note: on Google's free tier, prompts may be used to improve their products.
 *
 * Docs: https://aistudio.google.com/docs/structured-output
 *       https://aistudio.google.com/api-reference/interactions-api
 */
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions";
const API_REVISION = "2026-05-20";
const DEFAULT_MODEL = "gemini-4-hydrogen";
const TIMEOUT_MS = 60_000;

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

export async function generateWithGemini(prompt: string): Promise<SceneResult | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new GeminiError("auth", "GEMINI_API_KEY is not set");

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
        model: process.env.GEMINI_MODEL || DEFAULT_MODEL,
        system_instruction: SYSTEM_PROMPT,
        input: prompt,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: RESPONSE_SCHEMA,
        },
        generation_config: { max_output_tokens: 12000 },
        // Don't keep the interaction server-side; it's a one-shot request
        store: false,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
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
