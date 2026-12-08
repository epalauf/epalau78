import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { generateWithRecipe } from "@/lib/ai/recipe";
import { generateWithGemini, GeminiError } from "@/lib/ai/gemini";
import { generateWithClaude } from "@/lib/ai/claude";
import type { SceneResult } from "@/lib/ai/sceneSchema";

const MAX_PROMPT_CHARS = 400;
const AI_LIMIT_PER_HOUR = 8;

type Provider = "recipe" | "gemini" | "claude";

/**
 * Which generator to use. AI_SCENE_PROVIDER forces one; otherwise Gemini
 * (free tier) when its key is set, then Claude, then the free recipe.
 */
function aiProvider(): Provider {
  const forced = process.env.AI_SCENE_PROVIDER;
  if (forced === "recipe" || forced === "gemini" || forced === "claude") return forced;
  if (process.env.GEMINI_API_KEY) return "gemini";
  if (process.env.ANTHROPIC_API_KEY) return "claude";
  return "recipe";
}

/**
 * Per-user limit on AI calls only (the recipe is free and instant).
 * In-memory, so it's per server instance; move to a DB/KV store if the app
 * runs on many instances.
 */
const recent = new Map<string, number[]>();

function overLimit(userId: string): boolean {
  const hourAgo = Date.now() - 60 * 60 * 1000;
  const times = (recent.get(userId) ?? []).filter((t) => t > hourAgo);
  if (times.length >= AI_LIMIT_PER_HOUR) {
    recent.set(userId, times);
    return true;
  }
  times.push(Date.now());
  recent.set(userId, times);
  return false;
}

/** Calls the AI provider; any failure returns null so we fall back to the recipe. */
async function tryAi(
  provider: "gemini" | "claude",
  prompt: string,
  locale: string,
): Promise<SceneResult | null> {
  try {
    return provider === "gemini"
      ? await generateWithGemini(prompt, locale)
      : await generateWithClaude(prompt, locale);
  } catch (error) {
    // Log server-side only; the browser never sees provider details
    if (error instanceof GeminiError) {
      console.warn(`[generate-scene] Gemini ${error.kind}: ${error.message}`);
    } else if (error instanceof Anthropic.RateLimitError) {
      console.warn("[generate-scene] Claude rate limited");
    } else if (error instanceof Anthropic.AuthenticationError) {
      console.error("[generate-scene] Anthropic API key rejected");
    } else if (error instanceof Anthropic.APIError) {
      console.error(`[generate-scene] Claude API error ${error.status}: ${error.message}`);
    } else {
      console.error("[generate-scene] unexpected AI error", error);
    }
    return null;
  }
}

export async function POST(request: Request) {
  let prompt: unknown;
  let locale: unknown;
  try {
    ({ prompt, locale } = await request.json());
  } catch {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }
  if (typeof prompt !== "string" || !prompt.trim()) {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }
  const text = prompt.trim().slice(0, MAX_PROMPT_CHARS);
  const lang = locale === "es" ? "es" : "en";

  const provider = aiProvider();
  let result: SceneResult | null = null;
  let source: Provider = "recipe";
  let notice: "sign_in_for_ai" | "ai_limit" | "ai_unavailable" | null = null;

  if (provider !== "recipe") {
    // AI calls use a quota / cost money: signed-in users only, rate limited
    const supabase = isSupabaseConfigured ? await createClient() : null;
    const user = supabase ? (await supabase.auth.getUser()).data.user : null;
    if (!user) {
      notice = "sign_in_for_ai";
    } else if (overLimit(user.id)) {
      notice = "ai_limit";
    } else {
      result = await tryAi(provider, text, lang);
      if (result) source = provider;
      else notice = "ai_unavailable";
    }
  }

  // The free recipe always works: it's the default and the safety net
  result ??= generateWithRecipe(text);
  return Response.json({ scene: result.scene, title: result.title, source, notice });
}
