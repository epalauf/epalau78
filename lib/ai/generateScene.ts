import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import {
  ASSET_IDS,
  FLOAT_DEFAULT_Y,
  FLOATING_ASSETS,
  MAX_SCENE_OBJECTS,
  SEASONS,
  WEATHERS,
  createSceneData,
  parseSceneData,
  type AssetId,
  type SceneData,
} from "@/lib/scene";

/** Objects the model may place; picture assets need user images, so skip them. */
const GENERATABLE = ASSET_IDS.filter((a) => a !== "frame" && a !== "easel") as [
  AssetId,
  ...AssetId[],
];

/** Plenty for a lush scene while keeping the reply (and cost) small. */
const MAX_GENERATED_OBJECTS = 90;

/**
 * The shape Claude must return. Structured outputs guarantee this shape;
 * numeric ranges aren't enforceable by the API, so parseSceneData clamps them.
 */
const GeneratedScene = z.object({
  title: z.string().describe("Short evocative title, max 60 characters, in the user's language"),
  timeOfDay: z.number().describe("0.03 night, 0.27 dawn, 0.5 noon, 0.76 sunset"),
  windStrength: z.number().describe("0 calm to 1.6 stormy"),
  season: z.enum(SEASONS),
  weather: z.enum(WEATHERS),
  butterflies: z.boolean(),
  clouds: z.boolean(),
  fireflies: z.boolean(),
  groundColor: z.string().describe("Hex color like #7cb56b"),
  objects: z.array(
    z.object({
      asset: z.enum(GENERATABLE),
      x: z.number(),
      z: z.number(),
      height: z
        .number()
        .describe("Only for cloud, island, birds: altitude 3 to 14. Use 0 for everything else."),
      rotationY: z.number().describe("Radians, 0 to 6.28"),
      scale: z.number().describe("0.4 to 2.5, usually 0.7 to 1.6"),
      tint: z.string().describe("Hex color like #3f7145"),
    }),
  ),
});

/**
 * Stable system prompt: kept byte-identical across requests so it can be
 * prompt-cached (it only caches once it passes the model's minimum prefix
 * size; below that the cache_control marker is simply ignored).
 */
const SYSTEM_PROMPT = `You design small 3D nature worlds for Natura78, a web app where each world is a round floating island.

THE WORLD
- The ground is a disc of radius 28 centered at (x=0, z=0). Place every object with x and z inside radius 25 (x² + z² ≤ 625).
- The camera starts south-east, high up, then flies toward the center. Composition matters from above and from eye level.
- y is up. Ground objects sit on the ground: give them height 0.

ASSETS (asset id: what it is)
- pine: conifer tree, tall. broadleaf: round leafy tree. bush: low shrub. rock: boulder.
- flower: small flower cluster. mushroom: little mushroom. pond: small round pond (keep 3+ units from other objects).
- building: small house/building. streetlamp: lamp post. bench: park bench.
- tripod: camera on a tripod. pedestal: sculpture on a pedestal.
- wall: straight wall segment (~4 wide). doorway: wall segment with an opening.
- cloud: floating cloud (height 6-12). island: small floating islet (height 3-8). birds: a flock (height 4-10).

GOOD WORLDS
- Tell a small story with a focal point (a pond, a clearing, a ruin, a grove) and supporting detail around it.
- Cluster naturally: groves of trees with bushes at their feet, flowers in drifts, rocks in groups of 2-4. Vary scale and rotation.
- Leave walkable open space; never stack objects on the same spot (keep ~1.5 units apart, trees ~2.5).
- Use between 15 and ${MAX_GENERATED_OBJECTS} objects; around 30-60 is typical.
- Tints: natural greens for foliage (#3f7145, #4c8552, #57904f, #6fa470), warm or pastel for flowers, greys/browns for rocks. Season and weather are applied on top of tints by the app, so keep foliage tints green even for autumn or winter.
- Match mood to the request: time of day, wind, season, weather, and the life effects (butterflies by day, fireflies at dusk/night, clouds).
- groundColor: a natural ground tone (greens, ochres, sand, snow white, dark soil) that fits the request.

Write the title in the same language as the user's request.`;

export type GenerateResult =
  | { ok: true; scene: SceneData; title: string }
  | { ok: false; reason: "refused" | "invalid" };

export async function generateScene(
  client: Anthropic,
  prompt: string,
): Promise<GenerateResult> {
  const response = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    // Thinking stays adaptive (the default); medium effort balances quality and wait time
    output_config: {
      effort: "medium",
      format: betaZodOutputFormat(GeneratedScene),
    },
    // If the model declines, the API retries on a fallback model within the same call
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: prompt }],
  });

  if (response.stop_reason === "refusal") return { ok: false, reason: "refused" };
  const out = response.parsed_output;
  if (!out || response.stop_reason === "max_tokens") return { ok: false, reason: "invalid" };

  const objects = out.objects.slice(0, Math.min(MAX_GENERATED_OBJECTS, MAX_SCENE_OBJECTS)).map((o) => ({
    id: crypto.randomUUID(),
    asset: o.asset,
    position: [
      o.x,
      FLOATING_ASSETS.has(o.asset) ? o.height || (FLOAT_DEFAULT_Y[o.asset] ?? 5) : 0,
      o.z,
    ] as [number, number, number],
    rotationY: o.rotationY,
    scale: o.scale,
    tint: o.tint,
  }));

  // Same defensive parser used for every stored scene: clamps numbers,
  // validates colors and drops anything malformed
  const scene = parseSceneData(
    createSceneData(
      objects,
      {
        timeOfDay: out.timeOfDay,
        windStrength: out.windStrength,
        season: out.season,
        weather: out.weather,
        effects: {
          butterflies: out.butterflies,
          clouds: out.clouds,
          fireflies: out.fireflies,
        },
      },
      out.groundColor,
    ),
  );
  if (!scene || scene.objects.length === 0) return { ok: false, reason: "invalid" };

  return { ok: true, scene, title: out.title.trim().slice(0, 60) || "AI space" };
}
