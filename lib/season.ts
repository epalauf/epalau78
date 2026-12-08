import { Color } from "three";
import type { AssetId, Season } from "@/lib/scene";

/**
 * Season looks are applied at render time on top of each object's saved
 * tint, so switching back to summer restores every original color.
 */

const LEAFY = new Set<AssetId>(["broadleaf", "bush"]);
const CONIFER = new Set<AssetId>(["pine"]);

const AUTUMN_LEAVES = ["#d9822b", "#c9503e", "#e8b54a", "#b5562b", "#e0a03a"];
const SPRING_FRESH = new Color("#9bd88f");
const WINTER_BARE = new Color("#8a7f66");
const SNOW = new Color("#eef3f4");
const AUTUMN_GROUND = new Color("#b39a5a");
const SPRING_GROUND = new Color("#a6d98f");

const scratch = new Color();

function mix(hex: string, toward: Color, amount: number): string {
  return `#${scratch.set(hex).lerp(toward, amount).getHexString()}`;
}

export function seasonTint(
  asset: AssetId,
  tint: string,
  season: Season | undefined,
  seed: number,
): string {
  if (!season || season === "summer") return tint;
  if (LEAFY.has(asset)) {
    if (season === "autumn") {
      const leaf = new Color(AUTUMN_LEAVES[seed % AUTUMN_LEAVES.length]);
      return mix(tint, leaf, 0.8);
    }
    if (season === "winter") return mix(tint, WINTER_BARE, 0.55);
    return mix(tint, SPRING_FRESH, 0.3);
  }
  if (CONIFER.has(asset)) {
    if (season === "winter") return mix(tint, SNOW, 0.35);
    if (season === "autumn") return mix(tint, AUTUMN_GROUND, 0.12);
    return mix(tint, SPRING_FRESH, 0.15);
  }
  return tint;
}

export function seasonGround(color: string, season: Season | undefined): string {
  switch (season) {
    case "winter":
      return mix(color, SNOW, 0.8);
    case "autumn":
      return mix(color, AUTUMN_GROUND, 0.35);
    case "spring":
      return mix(color, SPRING_GROUND, 0.2);
    default:
      return color;
  }
}

export const AUTUMN_LEAF_COLORS = AUTUMN_LEAVES;
