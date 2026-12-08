"use client";

import { useEffect, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useTranslations } from "next-intl";
import { motion } from "framer-motion";
import { Vector3 } from "three";
import type { SceneData } from "@/lib/scene";
import { ARTWORK_ASSETS } from "@/components/three/AssetInstances";
import IslandScene from "@/components/three/IslandScene";

const FORMATS = {
  landscape: { width: 1280, height: 720, icon: "🖥️" },
  vertical: { width: 720, height: 1280, icon: "📱" },
} as const;
type Format = keyof typeof FORMATS;

const DURATION_S = 12;
const FPS = 30;
/** Let textures and images load before the camera starts moving */
const WARMUP_MS = 1800;

/** Prefer MP4 (plays everywhere, Instagram/TikTok-ready); fall back to WebM. */
function pickMimeType(): { mime: string; ext: "mp4" | "webm" } | null {
  if (typeof MediaRecorder === "undefined") return null;
  const candidates: [string, "mp4" | "webm"][] = [
    ["video/mp4;codecs=avc1.42E01E", "mp4"],
    ["video/mp4", "mp4"],
    ["video/webm;codecs=vp9", "webm"],
    ["video/webm", "webm"],
  ];
  for (const [mime, ext] of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return { mime, ext };
  }
  return null;
}

const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

const SWEEP = Math.PI * 1.7;

/**
 * Where the flight should end: in front of the artworks (their average
 * facing direction), so the last shot looks at the pictures, not their edges.
 */
function finalAngle(scene: SceneData): number {
  let x = 0;
  let z = 0;
  for (const o of scene.objects) {
    if (!ARTWORK_ASSETS.has(o.asset)) continue;
    // A piece with rotationY r faces along (sin r, cos r) on the ground plane
    x += Math.sin(o.rotationY);
    z += Math.cos(o.rotationY);
  }
  return x === 0 && z === 0 ? 0.9 + SWEEP : Math.atan2(z, x);
}

/**
 * Cinematic path: opens wide on the whole floating island, then spirals in
 * and down to eye level while circling most of the way around.
 */
function FlightPath({
  progress,
  endAngle,
}: Readonly<{ progress: React.RefObject<number>; endAngle: number }>) {
  const look = useRef(new Vector3());
  useFrame(({ camera }) => {
    const k = ease(Math.min(1, Math.max(0, progress.current)));
    const angle = endAngle - (1 - k) * SWEEP;
    const radius = 50 - k * 36;
    const height = 32 - k * 27;
    camera.position.set(Math.cos(angle) * radius, height, Math.sin(angle) * radius);
    look.current.set(0, k * 1.4, 0);
    camera.lookAt(look.current);
  });
  return null;
}

/** Records the canvas while the flight path plays, then hands back a video. */
function Recorder({
  progress,
  onProgress,
  onDone,
  onError,
}: Readonly<{
  progress: React.RefObject<number>;
  onProgress: (p: number) => void;
  onDone: (blob: Blob, ext: "mp4" | "webm") => void;
  onError: () => void;
}>) {
  const gl = useThree((s) => s.gl);

  useEffect(() => {
    const format = pickMimeType();
    if (!format) {
      onError();
      return;
    }
    const stream = gl.domElement.captureStream(FPS);
    const recorder = new MediaRecorder(stream, {
      mimeType: format.mime,
      videoBitsPerSecond: 8_000_000,
    });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      onDone(new Blob(chunks, { type: format.mime.split(";")[0] }), format.ext);
    };

    let raf = 0;
    let start = 0;
    const warmup = setTimeout(() => {
      recorder.start(250);
      start = performance.now();
      const tick = () => {
        const p = (performance.now() - start) / (DURATION_S * 1000);
        progress.current = p;
        onProgress(Math.min(1, p));
        if (p >= 1) {
          recorder.stop();
          return;
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }, WARMUP_MS);

    return () => {
      clearTimeout(warmup);
      cancelAnimationFrame(raf);
      if (recorder.state !== "inactive") {
        recorder.onstop = null;
        recorder.stop();
        stream.getTracks().forEach((track) => track.stop());
      }
    };
    // Recording runs once per mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl]);

  return null;
}

type Phase =
  | { step: "choose" }
  | { step: "recording"; format: Format; progress: number }
  | { step: "done"; url: string; ext: "mp4" | "webm"; format: Format }
  | { step: "error" };

export default function FlythroughStudio({
  scene,
  title,
  onClose,
}: Readonly<{ scene: SceneData; title: string; onClose: () => void }>) {
  const t = useTranslations("viewer.video");
  const [phase, setPhase] = useState<Phase>(() =>
    pickMimeType() ? { step: "choose" } : { step: "error" },
  );
  const progress = useRef(0);

  // Free the video blob when it's replaced or the studio closes
  const doneUrl = phase.step === "done" ? phase.url : null;
  useEffect(() => {
    if (!doneUrl) return;
    return () => URL.revokeObjectURL(doneUrl);
  }, [doneUrl]);

  const slug =
    title
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "space";

  const recordingFormat = phase.step === "recording" ? FORMATS[phase.format] : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-fir/40 px-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={t("title")}
    >
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        className="glass-leaf w-full max-w-md px-6 py-6 text-center"
      >
        <h2 className="font-display text-2xl font-bold text-fir">🎬 {t("title")}</h2>

        {phase.step === "choose" && (
          <>
            <p className="mt-2 text-sm text-fir-soft">{t("intro", { seconds: DURATION_S })}</p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              {(Object.keys(FORMATS) as Format[]).map((format) => (
                <button
                  key={format}
                  onClick={() => {
                    progress.current = 0;
                    setPhase({ step: "recording", format, progress: 0 });
                  }}
                  className="flex flex-col items-center gap-1 rounded-2xl bg-white/70 px-3 py-4 text-sm font-semibold text-fir transition-transform hover:scale-[1.03]"
                >
                  <span className="text-2xl" aria-hidden>
                    {FORMATS[format].icon}
                  </span>
                  {t(`formats.${format}`)}
                  <span className="text-xs font-normal text-fir-soft">
                    {FORMATS[format].width}×{FORMATS[format].height}
                  </span>
                </button>
              ))}
            </div>
          </>
        )}

        {phase.step === "recording" && (
          <div className="mt-5 flex flex-col items-center gap-3">
            <p className="text-sm font-medium text-fir">
              {phase.progress === 0 ? t("preparing") : t("recording")}
            </p>
            <div className="h-2 w-full overflow-hidden rounded-full bg-fir/10">
              <div
                className="h-full rounded-full bg-moss transition-[width] duration-200"
                style={{ width: `${Math.round(phase.progress * 100)}%` }}
              />
            </div>
            <p className="text-xs text-fir-soft">{t("keepTabOpen")}</p>
          </div>
        )}

        {phase.step === "done" && (
          <div className="mt-4 flex flex-col items-center gap-3">
            <video
              src={phase.url}
              controls
              autoPlay
              muted
              loop
              playsInline
              className={`rounded-2xl bg-fir/10 ${
                phase.format === "vertical" ? "max-h-[50vh]" : "w-full"
              }`}
            />
            <a
              href={phase.url}
              download={`natura78-${slug}.${phase.ext}`}
              className="seed-pill bg-moss px-6 py-2.5 font-semibold text-mist transition-transform hover:scale-105"
            >
              ⬇ {t("download", { ext: phase.ext.toUpperCase() })}
            </a>
            <button
              onClick={() => setPhase({ step: "choose" })}
              className="text-xs font-semibold text-fir-soft underline hover:text-fir"
            >
              {t("again")}
            </button>
          </div>
        )}

        {phase.step === "error" && (
          <p className="mt-4 text-sm font-medium text-red-700">{t("unsupported")}</p>
        )}

        {phase.step !== "recording" && (
          <button
            onClick={onClose}
            className="mt-5 text-sm font-semibold text-fir-soft hover:text-fir"
          >
            {t("close")}
          </button>
        )}
      </motion.div>

      {/* Fixed-size offscreen render target; kept in the DOM so it keeps drawing */}
      {phase.step === "recording" && recordingFormat && (
        <div
          aria-hidden
          style={{
            position: "fixed",
            left: -10_000,
            top: 0,
            width: recordingFormat.width,
            height: recordingFormat.height,
          }}
        >
          <Canvas
            dpr={1}
            camera={{ fov: phase.format === "vertical" ? 62 : 45, position: [0, 32, 50] }}
            gl={{ antialias: true }}
            style={{ width: recordingFormat.width, height: recordingFormat.height }}
          >
            <IslandScene scene={scene} />
            <FlightPath progress={progress} endAngle={finalAngle(scene)} />
            <Recorder
              progress={progress}
              onProgress={(p) => {
                // Only re-render on whole-percent changes; the recorder needs the frames
                const pct = Math.floor(p * 100) / 100;
                setPhase((prev) =>
                  prev.step === "recording" && prev.progress !== pct
                    ? { ...prev, progress: pct }
                    : prev,
                );
              }}
              onDone={(blob, ext) =>
                setPhase((prev) =>
                  prev.step === "recording"
                    ? { step: "done", url: URL.createObjectURL(blob), ext, format: prev.format }
                    : prev,
                )
              }
              onError={() => setPhase({ step: "error" })}
            />
          </Canvas>
        </div>
      )}
    </div>
  );
}
