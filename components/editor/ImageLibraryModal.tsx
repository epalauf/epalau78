"use client";

import { useCallback, useRef } from "react";
import { useTranslations } from "next-intl";
import { motion, AnimatePresence } from "framer-motion";
import { useUser } from "@/lib/supabase/useUser";
import { useUserImages } from "@/hooks/useUserImages";
import { useEditorStore } from "@/stores/editorStore";

export default function ImageLibraryModal({
  onClose,
}: Readonly<{ onClose: () => void }>) {
  const t = useTranslations("editor.images");
  const { user } = useUser();
  const { images, uploadProgress, error, uploadFailures, uploadFiles, deleteImage } =
    useUserImages();
  const startPlacingImage = useEditorStore((s) => s.startPlacingImage);
  const placingImage = useEditorStore((s) => s.placingImage);
  const fileInput = useRef<HTMLInputElement>(null);

  const handleSelect = useCallback(
    (path: string) => {
      startPlacingImage(path);
      onClose();
    },
    [startPlacingImage, onClose],
  );

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    // Snapshot to a real array before resetting .value — clearing the input's
    // value also empties the live FileList still referenced by e.target.files.
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = "";
    if (files.length === 0) return;
    await uploadFiles(files);
  }

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-fir/40 px-4 backdrop-blur-sm"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.98 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          className="glass-leaf flex max-h-[80vh] w-full max-w-3xl flex-col gap-3 px-6 py-6"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-xl font-bold text-fir">{t("title")}</h2>
            <button
              onClick={onClose}
              aria-label={t("close")}
              className="seed-pill px-3 py-1.5 text-sm font-medium text-fir-soft hover:bg-mist-deep"
            >
              ✕
            </button>
          </div>

          {!user ? (
            <p className="text-sm text-fir-soft">{t("signInPrompt")}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => fileInput.current?.click()}
                  disabled={uploadProgress !== null}
                  className="seed-pill bg-moss px-3.5 py-2 text-sm font-semibold text-mist transition-transform hover:scale-[1.02] disabled:opacity-60"
                >
                  {uploadProgress
                    ? t("uploadingProgress", uploadProgress)
                    : `+ ${t("upload")}`}
                </button>
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={handleUpload}
                />
              </div>

              {error && (
                <p className="text-xs font-medium text-red-700" role="alert">
                  {error === "load"
                    ? t("loadError")
                    : uploadFailures > 1
                      ? t("uploadPartialError", { count: uploadFailures })
                      : t("uploadError")}
                </p>
              )}

              {images.length === 0 && !uploadProgress ? (
                <p className="text-sm text-fir-soft">{t("empty")}</p>
              ) : (
                <div className="grid flex-1 grid-cols-4 gap-2 overflow-y-auto sm:grid-cols-5">
                  {images.map((img) => (
                    <div key={img.path} className="group relative">
                      <button
                        onClick={() => handleSelect(img.path)}
                        title={t("hang")}
                        className={`block w-full overflow-hidden rounded-lg border-2 transition ${
                          placingImage === img.path
                            ? "border-moss"
                            : "border-transparent hover:border-pollen"
                        }`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={img.url}
                          alt=""
                          className="aspect-square w-full object-cover"
                          loading="lazy"
                        />
                      </button>
                      <button
                        onClick={() => deleteImage(img.path)}
                        title={t("delete")}
                        className="absolute -right-1 -top-1 hidden size-5 items-center justify-center rounded-full bg-fir text-[10px] text-mist group-hover:flex"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <p className="text-xs text-fir-soft">{t("hint")}</p>
            </>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
