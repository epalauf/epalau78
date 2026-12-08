import {
  ASSET_DEFAULTS,
  DEFAULT_ENVIRONMENT,
  DEFAULT_GROUND_COLOR,
  createSceneData,
  parseSceneData,
  type AssetId,
  type EnvironmentSettings,
  type SceneObject,
  type Season,
  type Weather,
} from "@/lib/scene";
import { hashSeed, mulberry32, pick } from "@/lib/random";
import type { SceneResult } from "./sceneSchema";

/**
 * Free, instant, offline world generator: reads keywords (English and
 * Spanish, accent-insensitive) and composes a scene from hand-tuned layouts.
 * Deterministic: the same prompt always grows the same world.
 */

const PLACE_RADIUS = 24;

const FOLIAGE = ["#3f7145", "#4c8552", "#57904f", "#6fa470"];
const PINE_GREENS = ["#2f5d3a", "#3f7145", "#35603e"];
const FLOWER_TINTS = ["#f2f0e4", "#e8b54a", "#d98fb0", "#c9a0dc", "#c9503e", "#f6d4a8"];
const ROCK_TINTS = ["#9aa48f", "#8a8f86", "#a39a8a", "#7d8578"];
const BUILDING_TINTS = ["#3a4252", "#c9b48f", "#e8e4da", "#a35d4a", "#6b7f99"];

function normalize(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

// Keyword groups; each is matched as a word prefix, so "forests"/"bosques" match too
const WORDS = {
  night: ["night", "noche", "star", "estrella", "moon", "luna", "midnight", "medianoche"],
  dawn: ["dawn", "sunrise", "amanecer", "alba", "madrugada", "morning", "manana"],
  dusk: ["dusk", "sunset", "twilight", "atardecer", "anochecer", "ocaso", "crepusculo", "evening", "tarde"],
  noon: ["noon", "sunny", "midday", "mediodia", "soleado", "bright", "sol "],
  rain: ["rain", "lluvi", "storm", "tormenta", "drizzle", "llovizna"],
  snow: ["snow", "niev", "nevad", "frost", "escarcha", "ice", "hielo"],
  windy: ["wind", "vient", "breez", "brisa", "gust"],
  calm: ["calm", "quiet", "still", "tranquil", "peaceful", "serene", "sereno", "calma", "pacific", "silenc"],
  spring: ["spring", "primavera", "bloom", "florec"],
  summer: ["summer", "verano"],
  autumn: ["autumn", "fall ", "otono", "harvest", "cosecha"],
  winter: ["winter", "invierno"],
  butterflies: ["butterfl", "mariposa"],
  fireflies: ["firefl", "luciernaga", "magic", "magia", "fairy", "hada", "enchant", "encantad", "glow"],
  clouds: ["cloud", "nube", "mist", "niebla", "fog", "bruma", "neblina"],
  forest: ["forest", "bosque", "wood", "jungle", "selva", "grove", "arboleda", "tree", "arbol"],
  pine: ["pine", "pino", "conifer", "fir ", "abeto", "spruce", "taiga"],
  meadow: ["meadow", "prado", "pradera", "field", "campo", "grass", "pasto", "hierba"],
  flowers: ["flower", "flor", "garden", "jardin", "bloom", "petal", "rose", "rosa", "tulip"],
  water: ["pond", "estanque", "lake", "lago", "river", "rio ", "water", "agua", "laguna", "oasis"],
  rocks: ["rock", "roca", "stone", "piedra", "boulder", "mountain", "montana", "cliff", "acantilado", "canyon", "canon"],
  desert: ["desert", "desierto", "dune", "duna", "sand", "arena", "arid", "arido"],
  mushrooms: ["mushroom", "hongo", "seta", "fungi", "toadstool"],
  village: ["village", "pueblo", "aldea", "town", "city", "ciudad", "street", "calle", "plaza", "square", "house", "casa", "neighborhood", "barrio"],
  park: ["park", "parque", "bench", "banco"],
  ruins: ["ruin", "castle", "castillo", "maze", "laberint", "wall", "muro", "ancient", "antigu", "temple", "templo", "fortress", "fortaleza"],
  gallery: ["gallery", "galeria", "museum", "museo", "sculpture", "escultura", "exhibit", "exposicion", "statue", "estatua", "art", "arte"],
  photo: ["photo", "foto", "camera", "camara"],
  sky: ["sky", "cielo", "float", "flotant", "island", "isla", "heaven", "paraiso", "levitat"],
  birds: ["bird", "pajaro", "ave ", "aves", "flock", "bandada", "seagull", "gaviota"],
} as const;

type Topic = keyof typeof WORDS;

/**
 * Keywords match at the start of a word ("forest" matches "forests" but
 * "tree" doesn't match "street"); a trailing space in the list means the
 * whole word must match ("fall " won't match "falling", "sol " not "soleado").
 */
const PATTERNS = Object.fromEntries(
  (Object.entries(WORDS) as [Topic, readonly string[]][]).map(([topic, words]) => [
    topic,
    words.map(
      (w) =>
        new RegExp(`(^|[^a-z])${w.trim()}${w.endsWith(" ") ? "($|[^a-z])" : ""}`),
    ),
  ]),
) as Record<Topic, RegExp[]>;

function detect(prompt: string): Set<Topic> {
  const text = normalize(prompt);
  const found = new Set<Topic>();
  for (const topic of Object.keys(PATTERNS) as Topic[]) {
    if (PATTERNS[topic].some((re) => re.test(text))) found.add(topic);
  }
  return found;
}

/** Places objects without overlaps, inside the island. */
class Planter {
  readonly objects: SceneObject[] = [];
  private occupied: { x: number; z: number; r: number }[] = [];

  constructor(private rand: () => number) {}

  /** Reserve an empty area (a pond, a plaza) so nothing grows there. */
  reserve(x: number, z: number, r: number) {
    this.occupied.push({ x, z, r });
  }

  private free(x: number, z: number, r: number) {
    if (Math.hypot(x, z) > PLACE_RADIUS) return false;
    return this.occupied.every((o) => Math.hypot(o.x - x, o.z - z) >= o.r + r);
  }

  add(
    asset: AssetId,
    x: number,
    z: number,
    opts: { r?: number; scale?: number; tint?: string; rotationY?: number; y?: number; force?: boolean } = {},
  ): boolean {
    const r = opts.r ?? 1;
    if (!opts.force && !this.free(x, z, r)) return false;
    this.occupied.push({ x, z, r });
    this.objects.push({
      id: crypto.randomUUID(),
      asset,
      position: [x, opts.y ?? 0, z],
      rotationY: opts.rotationY ?? this.rand() * Math.PI * 2,
      scale: opts.scale ?? 0.8 + this.rand() * 0.6,
      tint: opts.tint ?? ASSET_DEFAULTS[asset].tint,
    });
    return true;
  }

  /** Scatter `count` objects around a center, trying a few spots for each. */
  scatter(
    asset: AssetId,
    count: number,
    cx: number,
    cz: number,
    spread: number,
    opts: { r?: number; tints?: readonly string[]; scale?: [number, number] } = {},
  ) {
    let placed = 0;
    for (let i = 0; i < count; i++) {
      for (let attempt = 0; attempt < 12; attempt++) {
        const a = this.rand() * Math.PI * 2;
        const d = Math.sqrt(this.rand()) * spread;
        const [lo, hi] = opts.scale ?? [0.75, 1.45];
        if (
          this.add(asset, cx + Math.cos(a) * d, cz + Math.sin(a) * d, {
            r: opts.r,
            tint: opts.tints ? pick(this.rand, opts.tints) : undefined,
            scale: lo + this.rand() * (hi - lo),
          })
        ) {
          placed++;
          break;
        }
      }
    }
    return placed;
  }

  /** A random point on the island, away from the center if requested. */
  spot(minR = 0, maxR = PLACE_RADIUS - 3): [number, number] {
    const a = this.rand() * Math.PI * 2;
    const d = minR + this.rand() * (maxR - minR);
    return [Math.cos(a) * d, Math.sin(a) * d];
  }
}

function environmentFor(topics: Set<Topic>): EnvironmentSettings {
  let season: Season | undefined;
  if (topics.has("spring")) season = "spring";
  else if (topics.has("autumn")) season = "autumn";
  else if (topics.has("winter") || topics.has("snow")) season = "winter";
  else if (topics.has("summer")) season = "summer";

  let weather: Weather | undefined;
  if (topics.has("snow")) weather = "snow";
  else if (topics.has("rain")) weather = "rain";

  let timeOfDay = DEFAULT_ENVIRONMENT.timeOfDay;
  if (topics.has("night")) timeOfDay = 0.03;
  else if (topics.has("dusk")) timeOfDay = 0.76;
  else if (topics.has("dawn")) timeOfDay = 0.27;
  else if (topics.has("noon")) timeOfDay = 0.5;

  const dark = timeOfDay < 0.15 || timeOfDay > 0.72;
  const windStrength = topics.has("windy") || weather === "rain" ? 1.1 : topics.has("calm") ? 0.2 : 0.5;

  return {
    timeOfDay,
    windStrength,
    season,
    weather,
    effects: {
      butterflies: topics.has("butterflies") || (!dark && !weather && (topics.has("flowers") || topics.has("meadow"))),
      clouds: topics.has("clouds") || topics.has("sky") || weather === "rain" || !dark,
      fireflies: topics.has("fireflies") || (dark && !weather),
    },
  };
}

function groundFor(topics: Set<Topic>): string {
  if (topics.has("desert")) return "#d4c39a";
  if (topics.has("village") || topics.has("ruins")) return "#a9b665";
  if (topics.has("forest") || topics.has("pine")) return "#6f9f5f";
  if (topics.has("meadow") || topics.has("flowers")) return "#8ec07a";
  return DEFAULT_GROUND_COLOR;
}

export function generateWithRecipe(prompt: string): SceneResult {
  const topics = detect(prompt);
  const rand = mulberry32(hashSeed(normalize(prompt)) || 1);
  const p = new Planter(rand);

  const built = topics.has("village") || topics.has("ruins") || topics.has("gallery") || topics.has("park");
  const wild = topics.has("forest") || topics.has("pine") || topics.has("meadow") || topics.has("flowers");
  // Nothing recognisable: a friendly mixed meadow with a grove and a pond
  if (!built && !wild && !topics.has("rocks") && !topics.has("desert") && !topics.has("sky")) {
    topics.add("meadow");
    topics.add("water");
    topics.add("forest");
  }

  // ── Focal point ───────────────────────────────────────────────────────────
  if (topics.has("water")) {
    const [x, z] = built ? p.spot(13, 18) : p.spot(0, 5);
    p.add("pond", x, z, { r: 3, scale: 1.3 + rand() * 0.6, rotationY: 0, force: true });
    p.scatter("rock", 4, x, z, 4.5, { r: 0.8, tints: ROCK_TINTS, scale: [0.4, 0.9] });
    if (!topics.has("winter") && !topics.has("snow")) {
      p.scatter("flower", 5, x, z, 5, { r: 0.6, tints: FLOWER_TINTS });
    }
  }

  if (topics.has("village")) {
    p.reserve(0, 0, 4.5); // the plaza
    const houses = 7;
    for (let i = 0; i < houses; i++) {
      const a = (i / houses) * Math.PI * 2 + rand() * 0.2;
      const d = 9 + rand() * 2.5;
      // Face the plaza
      p.add("building", Math.cos(a) * d, Math.sin(a) * d, {
        r: 2.6,
        rotationY: -a - Math.PI / 2,
        tint: pick(rand, BUILDING_TINTS),
        scale: 0.85 + rand() * 0.4,
      });
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      p.add("streetlamp", Math.cos(a) * 5.5, Math.sin(a) * 5.5, { r: 0.6, scale: 1, rotationY: 0 });
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.9;
      p.add("bench", Math.cos(a) * 3.3, Math.sin(a) * 3.3, {
        r: 0.8,
        rotationY: -a + Math.PI / 2,
        scale: 1,
        force: true, // the plaza is reserved for exactly this
      });
    }
  }

  if (topics.has("park") && !topics.has("village")) {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + rand() * 0.4;
      p.add("bench", Math.cos(a) * 5, Math.sin(a) * 5, { r: 0.9, rotationY: -a + Math.PI / 2, scale: 1 });
      p.add("streetlamp", Math.cos(a + 0.4) * 6.5, Math.sin(a + 0.4) * 6.5, { r: 0.6, scale: 1, rotationY: 0 });
    }
  }

  if (topics.has("ruins")) {
    // A broken ring of walls with a doorway, some segments missing
    const [cx, cz] = topics.has("village") ? p.spot(15, 19) : [0, 0];
    const segments = 8;
    for (let i = 0; i < segments; i++) {
      if (i !== 0 && rand() < 0.3) continue; // keep the doorway, drop some walls
      const a = (i / segments) * Math.PI * 2;
      const d = 7;
      p.add(i === 0 ? "doorway" : "wall", cx + Math.cos(a) * d, cz + Math.sin(a) * d, {
        r: 1.5,
        rotationY: -a + Math.PI / 2,
        scale: 1,
        tint: "#a39a8a",
      });
    }
    p.scatter("rock", 6, cx, cz, 9, { r: 0.8, tints: ROCK_TINTS, scale: [0.4, 1] });
  }

  if (topics.has("gallery")) {
    const [cx, cz] = topics.has("village") || topics.has("ruins") ? p.spot(14, 18) : [0, 0];
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 3; col++) {
        p.add("pedestal", cx + (col - 1) * 3.2, cz + (row - 0.5) * 4, {
          r: 1,
          rotationY: 0,
          scale: 0.9 + rand() * 0.3,
          tint: pick(rand, ["#c9503e", "#f6f3ea", "#e8b54a", "#7ab5c4"]),
        });
      }
    }
    p.add("wall", cx, cz - 5.5, { r: 2, rotationY: 0, scale: 1.3, tint: "#f6f3ea" });
  }

  if (topics.has("photo")) {
    p.scatter("tripod", 3, 0, 0, 12, { r: 1 });
  }

  // ── Vegetation ────────────────────────────────────────────────────────────
  const forestTrees = topics.has("forest") || topics.has("pine") ? 26 : built ? 8 : 10;
  const wintry = topics.has("winter") || topics.has("snow");
  // Leafy trees carry autumn color; evergreens carry winter
  const pineShare = topics.has("pine")
    ? 0.8
    : wintry
      ? 0.65
      : topics.has("autumn")
        ? 0.2
        : topics.has("forest")
          ? 0.45
          : 0.3;
  const groves = Math.max(2, Math.round(forestTrees / 7));
  for (let g = 0; g < groves && !topics.has("desert"); g++) {
    const [gx, gz] = p.spot(built ? 13 : 7, PLACE_RADIUS - 4);
    const inGrove = Math.ceil(forestTrees / groves);
    for (let t = 0; t < inGrove; t++) {
      const isPine = rand() < pineShare;
      p.scatter(isPine ? "pine" : "broadleaf", 1, gx, gz, 7, {
        r: 1.6,
        tints: isPine ? PINE_GREENS : FOLIAGE,
        scale: [0.8, 1.6],
      });
    }
    p.scatter("bush", 3, gx, gz, 6, { r: 0.9, tints: FOLIAGE, scale: [0.6, 1.2] });
  }

  if (wintry) {
    // No flowers in the snow
  } else if (topics.has("meadow") || topics.has("flowers")) {
    const drifts = topics.has("flowers") ? 5 : 3;
    for (let d = 0; d < drifts; d++) {
      const [fx, fz] = p.spot(3, PLACE_RADIUS - 3);
      const tint = pick(rand, FLOWER_TINTS);
      p.scatter("flower", 5, fx, fz, 3, { r: 0.5, tints: [tint, tint, pick(rand, FLOWER_TINTS)], scale: [0.8, 1.3] });
    }
  } else if (!topics.has("desert")) {
    p.scatter("flower", 4, 0, 0, PLACE_RADIUS, { r: 0.6, tints: FLOWER_TINTS });
  }

  if (topics.has("mushrooms") || topics.has("fireflies")) {
    for (let c = 0; c < 3; c++) {
      const [mx, mz] = p.spot(4, PLACE_RADIUS - 4);
      p.scatter("mushroom", 4, mx, mz, 2.5, { r: 0.45, tints: ["#c9503e", "#e8b54a", "#d98fb0"], scale: [0.6, 1.3] });
    }
  }

  const rockGroups = topics.has("rocks") || topics.has("desert") ? 6 : 2;
  for (let r = 0; r < rockGroups; r++) {
    const [rx, rz] = p.spot(5, PLACE_RADIUS - 2);
    p.scatter("rock", topics.has("rocks") ? 4 : 3, rx, rz, 3, { r: 1, tints: ROCK_TINTS, scale: [0.5, 1.8] });
  }
  if (topics.has("desert")) p.scatter("bush", 5, 0, 0, PLACE_RADIUS, { r: 1, tints: ["#8a9a5b", "#a9b665"] });

  // ── Sky ───────────────────────────────────────────────────────────────────
  if (topics.has("sky")) {
    for (let i = 0; i < 4; i++) {
      const [x, z] = p.spot(6, PLACE_RADIUS);
      p.add("island", x, z, { force: true, y: 3 + rand() * 5, scale: 0.8 + rand() * 0.8, tint: groundFor(topics) });
    }
  }
  if (topics.has("sky") || topics.has("clouds")) {
    for (let i = 0; i < 4; i++) {
      const [x, z] = p.spot(0, PLACE_RADIUS);
      p.add("cloud", x, z, { force: true, y: 7 + rand() * 5, scale: 1 + rand() });
    }
  }
  if (topics.has("birds") || topics.has("sky")) {
    for (let i = 0; i < 2; i++) {
      const [x, z] = p.spot(0, PLACE_RADIUS);
      p.add("birds", x, z, { force: true, y: 5 + rand() * 4, scale: 1 });
    }
  }

  const scene = parseSceneData(createSceneData(p.objects, environmentFor(topics), groundFor(topics)));
  const title = prompt.trim().replace(/\s+/g, " ");
  return {
    // parseSceneData never fails on our own well-formed data
    scene: scene!,
    title: (title.charAt(0).toUpperCase() + title.slice(1)).slice(0, 60),
  };
}
