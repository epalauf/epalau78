"use client";

import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { useTranslations } from "next-intl";
import { Vector3 } from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import type { SceneData, SceneObject } from "@/lib/scene";
import { GROUND_RADIUS } from "@/lib/scene";
import LivingEnvironment from "@/components/three/LivingEnvironment";
import DioramaBase from "@/components/three/DioramaBase";
import { seasonGround } from "@/lib/season";
import { useIsTouch } from "@/lib/useIsTouch";
import AssetInstances, {
  ARTWORK_ASSETS,
} from "@/components/three/AssetInstances";
import WalkControls from "./WalkControls";
import { LiveVisitors, PoseBroadcaster } from "./LiveVisitors";
import { useSpacePresence } from "@/hooks/useSpacePresence";
import { artworkViewpoint } from "./walk";

type SpaceViewerProps = {
  /** Creation id: the live-visitors room everyone in this space joins */
  spaceId: string;
  scene: SceneData;
  title: string;
  author?: string;
  /** Likes / visits / guestbook bar, hidden while walking or focused */
  social?: ReactNode;
  /** Inside an iframe embed: no site navbar above, so overlays hug the top */
  embedded?: boolean;
};

type ViewMode = "orbit" | "walk";

/** Glides the camera to face the focused artwork. */
function FocusRig({ target }: Readonly<{ target: SceneObject }>) {
  const pose = useMemo(() => artworkViewpoint(target), [target]);
  const lookPoint = useRef<Vector3 | null>(null);
  const goal = useRef(new Vector3());

  useFrame(({ camera }, delta) => {
    const ease = Math.min(1, delta * 4);
    if (!lookPoint.current) {
      // Start looking wherever the camera is currently pointed
      lookPoint.current = camera
        .getWorldDirection(new Vector3())
        .multiplyScalar(4)
        .add(camera.position);
    }
    goal.current.set(...pose.position);
    camera.position.lerp(goal.current, ease);
    goal.current.set(...pose.look);
    lookPoint.current.lerp(goal.current, ease);
    camera.lookAt(lookPoint.current);
  });

  return null;
}

const VIEW_START = new Vector3(34, 24, 44);
const TOUR_DWELL_MS = 9000;
const VIEW_HOME = new Vector3(12, 8, 16);
const INTRO_SECONDS = 3.2;

/**
 * Opens on the whole floating island, then glides in to the usual view.
 * Any pointer or wheel input hands control to the visitor immediately.
 */
function IntroFlight() {
  const elapsed = useRef(0);
  const done = useRef(false);

  useEffect(() => {
    const stop = () => {
      done.current = true;
    };
    window.addEventListener("pointerdown", stop, { once: true });
    window.addEventListener("wheel", stop, { once: true });
    return () => {
      window.removeEventListener("pointerdown", stop);
      window.removeEventListener("wheel", stop);
    };
  }, []);

  useFrame(({ camera }, delta) => {
    if (done.current) return;
    elapsed.current += delta;
    const k = Math.min(1, elapsed.current / INTRO_SECONDS);
    // easeInOutCubic
    const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    camera.position.lerpVectors(VIEW_START, VIEW_HOME, e);
    if (k >= 1) done.current = true;
  });

  return null;
}

export default function SpaceViewer({
  spaceId,
  scene,
  title,
  author,
  social,
  embedded = false,
}: Readonly<SpaceViewerProps>) {
  const t = useTranslations("viewer");
  const [mode, setMode] = useState<ViewMode>("orbit");
  const [focusId, setFocusId] = useState<string | null>(null);
  const [nearId, setNearId] = useState<string | null>(null);
  const [walkLocked, setWalkLocked] = useState(false);
  /** Guided tour through the artworks: current stop and autoplay */
  const [tour, setTour] = useState<{ index: number; playing: boolean } | null>(null);
  const orbitRef = useRef<OrbitControlsImpl | null>(null);
  // Walk mode needs pointer lock + keyboard — not available on touch devices
  const isTouch = useIsTouch();
  const activeMode: ViewMode = isTouch ? "orbit" : mode;

  const { visitors, sendPose } = useSpacePresence(spaceId, t("live.anonymous"));

  const focusables = useMemo(
    () => scene.objects.filter((o) => ARTWORK_ASSETS.has(o.asset)),
    [scene.objects],
  );
  const focused = focusId
    ? (scene.objects.find((o) => o.id === focusId) ?? null)
    : null;

  function focusArtwork(id: string) {
    if (document.pointerLockElement) document.exitPointerLock();
    setNearId(null);
    setFocusId(id);
  }

  function goToStop(index: number, playing: boolean) {
    const stop = focusables[index];
    if (!stop) return;
    if (activeMode === "walk") setMode("orbit");
    setTour({ index, playing });
    focusArtwork(stop.id);
  }

  function nextStop() {
    if (!tour) return;
    if (tour.index + 1 < focusables.length) goToStop(tour.index + 1, tour.playing);
    else setTour({ ...tour, playing: false });
  }

  function prevStop() {
    if (tour && tour.index > 0) goToStop(tour.index - 1, tour.playing);
  }

  function leaveFocus() {
    setTour(null);
    if (focused && orbitRef.current) {
      // Keep orbiting around the piece we were just admiring
      const pose = artworkViewpoint(focused);
      orbitRef.current.target.set(...pose.look);
    }
    setFocusId(null);
  }

  // Autoplay: linger on each piece, then move on; stop at the last one
  useEffect(() => {
    if (!tour?.playing) return;
    const timer = setTimeout(nextStop, TOUR_DWELL_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour]);

  // Esc leaves focus mode; arrows step through the tour
  useEffect(() => {
    if (!focusId) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.code === "Escape") leaveFocus();
      if (e.code === "ArrowRight") nextStop();
      if (e.code === "ArrowLeft") prevStop();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, tour]);

  const walking = activeMode === "walk" && !focused;

  return (
    <div className="relative h-screen w-full overflow-hidden">
      <Canvas
        camera={{ position: VIEW_START.toArray(), fov: 45 }}
        dpr={[1, 1.75]}
        performance={{ min: 0.5 }}
        className="!absolute inset-0"
      >
        <LivingEnvironment environment={scene.environment} />

        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[GROUND_RADIUS, 48]} />
          <meshStandardMaterial
            color={seasonGround(scene.terrain.groundColor, scene.environment.season)}
          />
        </mesh>
        <DioramaBase
          radius={GROUND_RADIUS}
          groundColor={scene.terrain.groundColor}
        />

        <AssetInstances
          objects={scene.objects}
          windStrength={scene.environment.windStrength}
          season={scene.environment.season}
          onArtClick={
            activeMode === "orbit" && !focused ? focusArtwork : undefined
          }
        />

        <IntroFlight />

        {activeMode === "orbit" && (
          <OrbitControls
            ref={orbitRef}
            makeDefault
            enabled={!focused}
            autoRotate={!focused}
            autoRotateSpeed={0.5}
            target={[0, 0.5, 0]}
            maxPolarAngle={Math.PI / 2 - 0.08}
            minDistance={1.5}
            maxDistance={70}
          />
        )}

        {walking && (
          <WalkControls
            objects={scene.objects}
            focusables={focusables}
            onNearChange={setNearId}
            onInteract={focusArtwork}
            onLockChange={setWalkLocked}
          />
        )}

        {focused && <FocusRig target={focused} />}

        <LiveVisitors visitors={visitors} />
        <PoseBroadcaster sendPose={sendPose} walking={walking} />
      </Canvas>

      {!focused && !walkLocked && (social || visitors.length > 0) && (
        <div className={`pointer-events-none absolute left-4 z-10 flex flex-col items-start gap-2 ${embedded ? "top-4" : "top-24"}`}>
          {visitors.length > 0 && (
            <p
              className="seed-pill glass-leaf flex items-center gap-2 px-3.5 py-1.5 text-sm font-semibold text-fir"
              aria-live="polite"
            >
              <span className="relative flex size-2.5" aria-hidden>
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-pollen opacity-75" />
                <span className="relative inline-flex size-2.5 rounded-full bg-pollen" />
              </span>
              {t("live.hereNow", { count: visitors.length })}
            </p>
          )}
          {social}
        </div>
      )}

      {/* Tour + mode toggle */}
      {!focused && !walkLocked && (
        <div className="absolute right-4 bottom-6 flex flex-col items-end gap-2">
          {focusables.length >= 2 && (
            <button
              onClick={() => goToStop(0, true)}
              className="seed-pill bg-pollen px-4 py-2 text-sm font-semibold text-fir shadow-lg transition-transform hover:scale-105"
            >
              🖼️ {t("tour.start", { count: focusables.length })}
            </button>
          )}
          {!isTouch && (
          <button
            onClick={() => {
              if (document.pointerLockElement) document.exitPointerLock();
              setNearId(null);
              setMode(activeMode === "orbit" ? "walk" : "orbit");
            }}
            className="seed-pill glass-leaf px-4 py-2 text-sm font-semibold text-fir transition-transform hover:scale-105"
          >
            {activeMode === "orbit" ? <>🚶 {t("walk")}</> : <>🌀 {t("orbit")}</>}
          </button>
          )}
        </div>
      )}

      {/* Walk-mode hints */}
      {walking && !walkLocked && (
        <div className="pointer-events-none absolute inset-x-0 top-24 flex justify-center px-4">
          <p className="glass-leaf px-5 py-2.5 text-sm font-medium text-fir">
            {t("walkHint")}
          </p>
        </div>
      )}
      {walking && walkLocked && (
        <div
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/80 shadow"
        />
      )}
      {walking && walkLocked && nearId && (
        <div className="pointer-events-none absolute inset-x-0 bottom-24 flex justify-center px-4">
          <p className="glass-leaf px-5 py-2.5 text-sm font-semibold text-fir">
            {t("interactHint")}
          </p>
        </div>
      )}

      {/* Space title card / artwork info card */}
      <div className="pointer-events-none absolute inset-x-0 bottom-6 flex justify-center px-4">
        {focused ? (
          <div className="glass-leaf pointer-events-auto max-w-md px-6 py-4 text-center">
            <h2 className="font-display text-xl font-bold text-fir">
              {focused.title || t("untitled")}
            </h2>
            {focused.description && (
              <p className="mt-1.5 text-sm whitespace-pre-line text-fir-soft">
                {focused.description}
              </p>
            )}
            {author && (
              <p className="mt-1.5 text-xs text-fir-soft">— {author}</p>
            )}
            {tour ? (
              <div className="mt-3 flex flex-col items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={prevStop}
                    disabled={tour.index === 0}
                    aria-label={t("tour.previous")}
                    className="seed-pill bg-white/70 px-3 py-2 text-sm font-semibold text-fir transition-transform hover:scale-105 disabled:opacity-40"
                  >
                    ‹
                  </button>
                  <button
                    onClick={() => setTour({ ...tour, playing: !tour.playing })}
                    aria-label={tour.playing ? t("tour.pause") : t("tour.play")}
                    className="seed-pill bg-white/70 px-3 py-2 text-sm font-semibold text-fir transition-transform hover:scale-105"
                  >
                    {tour.playing ? "❚❚" : "▶"}
                  </button>
                  <span className="px-2 text-sm font-semibold text-fir tabular-nums">
                    {tour.index + 1} / {focusables.length}
                  </span>
                  <button
                    onClick={nextStop}
                    disabled={tour.index + 1 >= focusables.length}
                    aria-label={t("tour.next")}
                    className="seed-pill bg-moss px-4 py-2 text-sm font-semibold text-mist transition-transform hover:scale-105 disabled:opacity-40"
                  >
                    ›
                  </button>
                </div>
                {tour.playing && (
                  <div className="h-1 w-40 overflow-hidden rounded-full bg-fir/10" aria-hidden>
                    <div
                      key={tour.index}
                      className="h-full rounded-full bg-moss"
                      style={{ animation: `tour-progress ${TOUR_DWELL_MS}ms linear forwards` }}
                    />
                  </div>
                )}
                <button
                  onClick={leaveFocus}
                  className="text-xs font-semibold text-fir-soft underline hover:text-fir"
                >
                  {t("tour.end")}
                </button>
              </div>
            ) : (
              <button
                onClick={leaveFocus}
                className="seed-pill mt-3 bg-moss px-5 py-2 text-sm font-semibold text-mist transition-transform hover:scale-105"
              >
                {t("closeFocus")}
              </button>
            )}
          </div>
        ) : (
          !walkLocked && (
            <div className="glass-leaf px-6 py-3 text-center">
              <h1 className="font-display text-xl font-bold text-fir">
                {title}
              </h1>
              {author && <p className="text-sm text-fir-soft">— {author}</p>}
            </div>
          )
        )}
      </div>
    </div>
  );
}
