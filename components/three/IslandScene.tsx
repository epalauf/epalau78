"use client";

import type { SceneData } from "@/lib/scene";
import { GROUND_RADIUS } from "@/lib/scene";
import { seasonGround } from "@/lib/season";
import LivingEnvironment from "./LivingEnvironment";
import DioramaBase from "./DioramaBase";
import AssetInstances from "./AssetInstances";

/**
 * A saved space as a floating island: sky, weather, ground, cliff and
 * objects. Shared by the live viewer and the flythrough video recorder so
 * both always render the same world.
 */
export default function IslandScene({
  scene,
  onArtClick,
}: Readonly<{ scene: SceneData; onArtClick?: (id: string) => void }>) {
  return (
    <>
      <LivingEnvironment environment={scene.environment} />

      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[GROUND_RADIUS, 48]} />
        <meshStandardMaterial
          color={seasonGround(scene.terrain.groundColor, scene.environment.season)}
        />
      </mesh>
      <DioramaBase radius={GROUND_RADIUS} groundColor={scene.terrain.groundColor} />

      <AssetInstances
        objects={scene.objects}
        windStrength={scene.environment.windStrength}
        season={scene.environment.season}
        onArtClick={onArtClick}
      />
    </>
  );
}
