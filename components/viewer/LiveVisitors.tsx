"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { AdditiveBlending, type Group, Vector3 } from "three";
import type { Pose, Visitor } from "@/hooks/useSpacePresence";

/** Streams this visitor's camera position to everyone else in the space. */
export function PoseBroadcaster({
  sendPose,
  walking,
}: Readonly<{
  sendPose: (p: [number, number, number], walking: boolean) => void;
  walking: boolean;
}>) {
  useFrame(({ camera }) => {
    sendPose([camera.position.x, camera.position.y, camera.position.z], walking);
  });
  return null;
}

/** Orbs shown slightly below a walking visitor's eye, like a lantern they carry. */
const WALK_DROP = 0.45;

function VisitorOrb({ visitor }: Readonly<{ visitor: Visitor }>) {
  const group = useRef<Group>(null);
  const target = useRef(new Vector3());
  const placed = useRef(false);
  // Stable per-visitor bob offset so orbs don't pulse in sync
  const phase = useRef(
    (Array.from(visitor.key).reduce((n, c) => n + c.charCodeAt(0), 0) % 628) / 100,
  );

  useFrame(({ clock }, delta) => {
    const g = group.current;
    const pose: Pose | null = visitor.pose;
    if (!g) return;
    g.visible = Boolean(pose);
    if (!pose) return;
    target.current.set(pose.p[0], pose.p[1] - (pose.w ? WALK_DROP : 0), pose.p[2]);
    if (!placed.current) {
      g.position.copy(target.current);
      placed.current = true;
    }
    // Glide between the ~7 updates per second instead of jumping
    g.position.lerp(target.current, Math.min(1, delta * 6));
    g.position.y += Math.sin(clock.elapsedTime * 2 + phase.current) * 0.004;
    const pulse = 1 + Math.sin(clock.elapsedTime * 3 + phase.current) * 0.08;
    g.scale.setScalar(pulse);
  });

  return (
    <group ref={group} visible={false}>
      <mesh>
        <sphereGeometry args={[0.16, 16, 16]} />
        <meshBasicMaterial color={visitor.color} toneMapped={false} />
      </mesh>
      <mesh>
        <sphereGeometry args={[0.42, 16, 16]} />
        <meshBasicMaterial
          color={visitor.color}
          transparent
          opacity={0.22}
          depthWrite={false}
          blending={AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
      <Html center position={[0, 0.55, 0]} distanceFactor={14} zIndexRange={[10, 0]}>
        <span className="pointer-events-none select-none whitespace-nowrap rounded-full bg-fir/75 px-2 py-0.5 text-[11px] font-semibold text-mist">
          {visitor.name}
        </span>
      </Html>
    </group>
  );
}

/** Everyone else currently in the space (list changes only on join/leave). */
export function LiveVisitors({ visitors }: Readonly<{ visitors: Visitor[] }>) {
  return (
    <>
      {visitors.map((v) => (
        <VisitorOrb key={v.key} visitor={v} />
      ))}
    </>
  );
}
