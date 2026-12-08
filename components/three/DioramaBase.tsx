"use client";

import { useMemo } from "react";
import CloudPuff from "@/components/three/nature/CloudPuff";
import FloatingIsland from "@/components/three/nature/FloatingIsland";
import { mulberry32 } from "@/lib/random";

const EARTH_TOP = "#7a5c3e";
const EARTH_DEEP = "#5b4330";

type DioramaBaseProps = {
  /** Radius of the ground disc this island carries */
  radius: number;
  /** Grass tint for the distant islets (usually the ground color) */
  groundColor?: string;
  /** Distant islets drifting in the sky; off for tight framings */
  islets?: boolean;
  seed?: number;
};

/**
 * Turns a flat ground disc into a floating island: a rocky cliff tapering
 * underneath, a sea of clouds below, and a few islets drifting nearby.
 * Everything sits below y = 0 or far out, so it never touches the scene.
 */
export default function DioramaBase({
  radius,
  groundColor = "#7cb56b",
  islets = true,
  seed = 7,
}: Readonly<DioramaBaseProps>) {
  const cliffHeight = radius * 0.32;
  const tipHeight = radius * 0.45;

  const layout = useMemo(() => {
    const rand = mulberry32(seed);
    const clouds = Array.from({ length: 14 }, (_, i) => {
      const a = (i / 14) * Math.PI * 2 + rand() * 0.3;
      const d = radius * (0.95 + rand() * 0.6);
      return {
        x: Math.cos(a) * d,
        y: -cliffHeight * (0.7 + rand() * 0.9),
        z: Math.sin(a) * d,
        scale: radius * (0.22 + rand() * 0.18),
        seed: Math.floor(rand() * 10_000),
        phase: rand() * Math.PI * 2,
      };
    });
    const isles = Array.from({ length: 4 }, (_, i) => {
      const a = (i / 4) * Math.PI * 2 + 0.6 + rand() * 0.8;
      const d = radius * (1.7 + rand() * 0.7);
      return {
        x: Math.cos(a) * d,
        y: radius * (0.05 + rand() * 0.35),
        z: Math.sin(a) * d,
        scale: radius * (0.08 + rand() * 0.08),
        seed: Math.floor(rand() * 10_000),
        phase: rand() * Math.PI * 2,
        rot: rand() * Math.PI * 2,
      };
    });
    return { clouds, isles };
  }, [radius, cliffHeight, seed]);

  return (
    <group>
      {/* Cliff band right under the ground edge */}
      <mesh position={[0, -cliffHeight / 2 - 0.02, 0]}>
        <cylinderGeometry args={[radius, radius * 0.78, cliffHeight, 28, 1]} />
        <meshStandardMaterial color={EARTH_TOP} flatShading />
      </mesh>
      {/* Tapering rocky underside */}
      <mesh
        position={[0, -cliffHeight - tipHeight / 2 - 0.02, 0]}
        rotation={[Math.PI, 0, 0]}
      >
        <coneGeometry args={[radius * 0.78, tipHeight, 14, 1]} />
        <meshStandardMaterial color={EARTH_DEEP} flatShading />
      </mesh>

      {layout.clouds.map((c, i) => (
        <group key={`c${i}`} position={[c.x, c.y, c.z]}>
          <CloudPuff scale={c.scale} seed={c.seed} phase={c.phase} />
        </group>
      ))}

      {islets &&
        layout.isles.map((s, i) => (
          <group key={`i${i}`} position={[s.x, s.y, s.z]}>
            <FloatingIsland
              scale={s.scale}
              tint={groundColor}
              seed={s.seed}
              phase={s.phase}
              rotationY={s.rot}
            />
          </group>
        ))}
    </group>
  );
}
