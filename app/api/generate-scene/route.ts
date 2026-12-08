import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { generateScene } from "@/lib/ai/generateScene";

const MAX_PROMPT_CHARS = 400;
const LIMIT_PER_HOUR = 8;

/**
 * Per-user rate limit. In-memory, so it's per server instance: enough to stop
 * accidental loops and casual abuse; move to a DB table or KV store if the
 * app runs on many instances.
 */
const recent = new Map<string, number[]>();

function overLimit(userId: string): boolean {
  const hourAgo = Date.now() - 60 * 60 * 1000;
  const times = (recent.get(userId) ?? []).filter((t) => t > hourAgo);
  if (times.length >= LIMIT_PER_HOUR) {
    recent.set(userId, times);
    return true;
  }
  times.push(Date.now());
  recent.set(userId, times);
  return false;
}

function json(body: unknown, status = 200) {
  return Response.json(body, { status });
}

export async function POST(request: Request) {
  // The key only ever lives on the server
  if (!process.env.ANTHROPIC_API_KEY) return json({ error: "not_configured" }, 503);
  if (!isSupabaseConfigured) return json({ error: "not_configured" }, 503);

  // Generations cost money: signed-in users only
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return json({ error: "unauthorized" }, 401);

  let prompt: unknown;
  try {
    ({ prompt } = await request.json());
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  if (typeof prompt !== "string" || !prompt.trim()) {
    return json({ error: "bad_request" }, 400);
  }
  const text = prompt.trim().slice(0, MAX_PROMPT_CHARS);

  if (overLimit(user.id)) return json({ error: "rate_limited" }, 429);

  const client = new Anthropic();
  try {
    const result = await generateScene(client, text);
    if (!result.ok) return json({ error: result.reason }, 422);
    return json({ scene: result.scene, title: result.title });
  } catch (error) {
    // Most specific first; never leak provider details to the browser
    if (error instanceof Anthropic.RateLimitError) {
      return json({ error: "busy" }, 503);
    }
    if (error instanceof Anthropic.AuthenticationError) {
      console.error("[generate-scene] Anthropic API key rejected");
      return json({ error: "not_configured" }, 503);
    }
    if (error instanceof Anthropic.APIConnectionError) {
      console.error("[generate-scene] cannot reach Anthropic API");
      return json({ error: "busy" }, 503);
    }
    if (error instanceof Anthropic.APIError) {
      console.error(`[generate-scene] Anthropic API error ${error.status}: ${error.message}`);
      return json({ error: "failed" }, 502);
    }
    console.error("[generate-scene] unexpected error", error);
    return json({ error: "failed" }, 500);
  }
}
