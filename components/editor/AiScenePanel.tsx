"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { AnimatePresence, motion } from "framer-motion";
import { useEditorStore } from "@/stores/editorStore";
import type { SceneData } from "@/lib/scene";

const EXAMPLE_KEYS = ["example1", "example2", "example3"] as const;
const MAX_CHARS = 400;

/** Why the free recipe grew the world instead of the AI (shown after success). */
type Notice = "sign_in_for_ai" | "ai_limit" | "ai_unavailable";

/**
 * "Create with AI": describe a world in a sentence and it grows. Uses the
 * configured AI (Gemini free tier / Claude) for signed-in users, and the
 * free recipe generator otherwise or as a fallback. The result loads as a
 * new, unsaved space (never overwrites a saved one).
 */
export default function AiScenePanel() {
  const t = useTranslations("editor.ai");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const hasObjects = useEditorStore((s) => s.objects.length > 0);

  // The two-step "replace your scene?" confirmation times out
  useEffect(() => {
    if (!confirmReplace) return;
    const timer = setTimeout(() => setConfirmReplace(false), 4000);
    return () => clearTimeout(timer);
  }, [confirmReplace]);

  async function generate() {
    const text = prompt.trim();
    if (!text || busy) return;
    if (hasObjects && !confirmReplace) {
      setConfirmReplace(true);
      return;
    }
    setConfirmReplace(false);
    setBusy(true);
    setError(false);
    setNotice(null);
    try {
      const res = await fetch("/api/generate-scene", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt: text, locale }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        scene?: SceneData;
        title?: string;
        notice?: Notice | null;
      };
      if (!res.ok || !body.scene) {
        setError(true);
        return;
      }
      useEditorStore.getState().loadScene(body.scene, null, body.title ?? "");
      setPrompt("");
      // Keep the panel open only to explain a recipe fallback
      if (body.notice) setNotice(body.notice);
      else setOpen(false);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pointer-events-auto flex flex-col items-end gap-2">
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="seed-pill flex items-center gap-1.5 bg-gradient-to-r from-pollen to-[#f2c66d] px-4 py-2 text-sm font-semibold text-fir shadow-md transition-transform hover:scale-105"
      >
        <span aria-hidden>✨</span>
        {t("open")}
      </button>

      <AnimatePresence>
        {open && (
          <motion.section
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            aria-label={t("title")}
            className="glass-leaf flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-3 px-5 py-4"
          >
            <div>
              <h2 className="font-display text-lg font-bold text-fir">✨ {t("title")}</h2>
              <p className="text-xs text-fir-soft">{t("subtitle")}</p>
            </div>

            <>
                <textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value.slice(0, MAX_CHARS))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) generate();
                  }}
                  rows={3}
                  disabled={busy}
                  placeholder={t("placeholder")}
                  className="resize-none rounded-2xl border border-mist-deep bg-white/70 px-3 py-2 text-sm text-fir outline-none focus:border-moss disabled:opacity-60"
                />
                <div className="flex flex-wrap gap-1.5">
                  {EXAMPLE_KEYS.map((key) => (
                    <button
                      key={key}
                      onClick={() => setPrompt(t(key))}
                      disabled={busy}
                      className="seed-pill bg-white/60 px-2.5 py-1 text-[11px] font-medium text-fir-soft hover:bg-white hover:text-fir disabled:opacity-50"
                    >
                      {t(key)}
                    </button>
                  ))}
                </div>

                <button
                  onClick={generate}
                  disabled={busy || !prompt.trim()}
                  className={`seed-pill px-4 py-2.5 text-sm font-semibold transition-transform hover:scale-[1.02] disabled:opacity-50 ${
                    confirmReplace ? "bg-red-700 text-white" : "bg-moss text-mist"
                  }`}
                >
                  {busy ? (
                    <span className="flex items-center justify-center gap-2">
                      <span className="animate-bounce" aria-hidden>
                        🌱
                      </span>
                      {t("working")}
                    </span>
                  ) : confirmReplace ? (
                    t("confirmReplace")
                  ) : (
                    t("generate")
                  )}
                </button>
                {busy && <p className="text-center text-xs text-fir-soft">{t("patience")}</p>}
                {error && (
                  <p role="alert" className="text-xs font-medium text-red-700">
                    {t("error")}
                  </p>
                )}
                {notice && (
                  <p role="status" className="rounded-xl bg-white/60 px-3 py-2 text-xs text-fir-soft">
                    🌱 {t(`notices.${notice}`)}
                  </p>
                )}
              </>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
