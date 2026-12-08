"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useUser } from "@/lib/supabase/useUser";

/** Where a visitor's camera is, sent a few times per second. */
export type Pose = { p: [number, number, number]; w: boolean };

export type Visitor = {
  key: string;
  name: string;
  color: string;
  /** Latest pose received; mutated in place so 3D can read it every frame */
  pose: Pose | null;
};

const VISITOR_COLORS = ["#e8b54a", "#d98fb0", "#7ab5c4", "#c9a0dc", "#f2f0e4", "#6fa470"];
const SEND_INTERVAL_MS = 150;
const MAX_VISITORS = 24;

function randomKey() {
  return crypto.randomUUID().slice(0, 12);
}

/**
 * Live presence for one space: who else is here and where they are.
 * Presence tracks joins/leaves; broadcast streams camera poses (throttled).
 * Visitors are kept in a ref so the 3D scene can read poses without
 * re-rendering React ~7 times a second per visitor.
 */
export function useSpacePresence(spaceId: string, anonymousName: string) {
  const { user, supabase, loading } = useUser();
  const channelRef = useRef<RealtimeChannel | null>(null);
  const visitorsRef = useRef<Map<string, Visitor>>(new Map());
  const [visitors, setVisitors] = useState<Visitor[]>([]);
  const lastSent = useRef(0);
  const myKey = useRef(randomKey());

  useEffect(() => {
    if (!supabase || loading) return;
    let cancelled = false;
    const visitors = visitorsRef.current;
    const key = myKey.current;
    const color = VISITOR_COLORS[Math.floor(Math.random() * VISITOR_COLORS.length)];

    const channel = supabase.channel(`space:${spaceId}`, {
      config: { presence: { key }, broadcast: { self: false } },
    });
    channelRef.current = channel;

    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState<{ name: string; color: string }>();
        const keys = Object.keys(state).filter((k) => k !== key).slice(0, MAX_VISITORS);
        for (const k of [...visitors.keys()]) {
          if (!keys.includes(k)) visitors.delete(k);
        }
        for (const k of keys) {
          const meta = state[k]?.[0];
          if (!meta) continue;
          const existing = visitors.get(k);
          visitors.set(k, {
            key: k,
            name: String(meta.name ?? "").slice(0, 24),
            color: VISITOR_COLORS.includes(meta.color) ? meta.color : VISITOR_COLORS[0],
            pose: existing?.pose ?? null,
          });
        }
        setVisitors([...visitors.values()]);
      })
      .on("broadcast", { event: "pose" }, ({ payload }) => {
        const msg = payload as { k?: unknown; p?: unknown; w?: unknown };
        if (typeof msg.k !== "string") return;
        const visitor = visitors.get(msg.k);
        if (!visitor || !Array.isArray(msg.p) || msg.p.length !== 3) return;
        const p = msg.p.map((n) => (typeof n === "number" && Number.isFinite(n) ? n : 0));
        // Clamp to the world so a crafted message can't fling orbs anywhere
        const clamp = (n: number, m: number) => Math.max(-m, Math.min(m, n));
        visitor.pose = {
          p: [clamp(p[0], 80), clamp(p[1], 60), clamp(p[2], 80)],
          w: msg.w === true,
        };
      })
      .subscribe(async (status) => {
        if (status !== "SUBSCRIBED" || cancelled) return;
        let name = anonymousName;
        if (user) {
          const { data } = await supabase
            .from("profiles")
            .select("username")
            .eq("id", user.id)
            .maybeSingle();
          if (data?.username) name = data.username;
        }
        if (!cancelled) await channel.track({ name, color });
      });

    return () => {
      cancelled = true;
      channelRef.current = null;
      visitors.clear();
      supabase.removeChannel(channel);
    };
  }, [supabase, loading, user, spaceId, anonymousName]);

  /** Call every frame with the local camera; sends at most every 150 ms. */
  const sendPose = useCallback((p: [number, number, number], walking: boolean) => {
    const channel = channelRef.current;
    if (!channel || visitorsRef.current.size === 0) return;
    const now = performance.now();
    if (now - lastSent.current < SEND_INTERVAL_MS) return;
    lastSent.current = now;
    channel.send({
      type: "broadcast",
      event: "pose",
      payload: {
        k: myKey.current,
        p: p.map((n) => Math.round(n * 100) / 100),
        w: walking,
      },
    });
  }, []);

  return { visitors, sendPose };
}
