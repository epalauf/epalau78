"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Color, DoubleSide, type InstancedMesh, Object3D } from "three";
import { mulberry32 } from "@/lib/random";
import { AUTUMN_LEAF_COLORS } from "@/lib/season";

export type PrecipitationKind = "rain" | "snow" | "leaves";

const SETTINGS: Record<
  PrecipitationKind,
  { count: number; height: number; fall: [number, number] }
> = {
  rain: { count: 1400, height: 22, fall: [16, 22] },
  snow: { count: 1100, height: 18, fall: [0.7, 1.3] },
  leaves: { count: 160, height: 9, fall: [0.5, 0.9] },
};

type Particle = {
  x: number;
  y: number;
  z: number;
  speed: number;
  phase: number;
  spin: number;
};

/**
 * Falling particles over the island. One instanced mesh per kind keeps it
 * to a single draw call; particles respawn at the top when they land.
 */
export default function Weather({
  kind,
  radius,
  windStrength = 0.5,
  seed = 11,
}: Readonly<{
  kind: PrecipitationKind;
  radius: number;
  windStrength?: number;
  seed?: number;
}>) {
  const mesh = useRef<InstancedMesh>(null);
  const dummy = useMemo(() => new Object3D(), []);
  const { count, height, fall } = SETTINGS[kind];

  const particles = useMemo<Particle[]>(() => {
    const rand = mulberry32(seed);
    return Array.from({ length: count }, () => {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * radius;
      return {
        x: Math.cos(a) * r,
        y: rand() * height,
        z: Math.sin(a) * r,
        speed: fall[0] + rand() * (fall[1] - fall[0]),
        phase: rand() * Math.PI * 2,
        spin: 0.5 + rand() * 2,
      };
    });
  }, [count, height, fall, radius, seed]);

  // Per-leaf autumn colors
  useLayoutEffect(() => {
    if (kind !== "leaves" || !mesh.current) return;
    const color = new Color();
    particles.forEach((_, i) => {
      color.set(AUTUMN_LEAF_COLORS[i % AUTUMN_LEAF_COLORS.length]);
      mesh.current!.setColorAt(i, color);
    });
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
  }, [kind, particles]);

  useFrame(({ clock }, rawDelta) => {
    const m = mesh.current;
    if (!m) return;
    // Cap delta so a backgrounded tab doesn't teleport everything on return
    const delta = Math.min(rawDelta, 0.05);
    const t = clock.elapsedTime;
    const drift = windStrength * (kind === "rain" ? 2.2 : 0.9);

    particles.forEach((p, i) => {
      p.y -= p.speed * delta;
      p.x += drift * delta;
      if (kind !== "rain") {
        p.x += Math.sin(t * 0.8 + p.phase) * 0.25 * delta;
        p.z += Math.cos(t * 0.6 + p.phase) * 0.25 * delta;
      }
      if (p.y < 0 || p.x * p.x + p.z * p.z > radius * radius * 1.2) {
        const a = p.phase + t;
        const r = Math.sqrt((Math.sin(t * 13.1 + i) + 1) / 2) * radius;
        p.x = Math.cos(a) * r - drift * 2;
        p.z = Math.sin(a) * r;
        p.y = height;
      }
      dummy.position.set(p.x, p.y, p.z);
      if (kind === "rain") {
        dummy.rotation.set(0, 0, -drift * 0.04);
      } else if (kind === "leaves") {
        dummy.rotation.set(t * p.spin + p.phase, t * p.spin * 0.7, p.phase);
      } else {
        dummy.rotation.set(0, 0, 0);
      }
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, count]} frustumCulled={false}>
      {kind === "rain" && <boxGeometry args={[0.012, 0.55, 0.012]} />}
      {kind === "snow" && <icosahedronGeometry args={[0.055, 0]} />}
      {kind === "leaves" && <planeGeometry args={[0.2, 0.13]} />}
      {kind === "rain" && (
        <meshBasicMaterial color="#b9cfdd" transparent opacity={0.5} depthWrite={false} />
      )}
      {kind === "snow" && <meshBasicMaterial color="#ffffff" />}
      {kind === "leaves" && <meshStandardMaterial side={DoubleSide} />}
    </instancedMesh>
  );
}
