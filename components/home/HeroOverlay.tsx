"use client";

import { motion } from "framer-motion";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useHeroStore } from "@/stores/heroStore";

const CHAPTER_META = [
  { icon: "🌿", key: "chapterNature" },
  { icon: "📷", key: "chapterPhoto" },
  { icon: "🎨", key: "chapterArt" },
] as const;

export default function HeroOverlay({
  showChapters = true,
}: Readonly<{ showChapters?: boolean }>) {
  const t = useTranslations("home");
  const chapter = useHeroStore((s) => s.chapter);
  const pinChapter = useHeroStore((s) => s.pinChapter);

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center lg:items-stretch lg:justify-end lg:px-12 lg:pb-24 lg:text-left">
      {/* Soft light veil so the type reads over any scene, dark or busy */}
      <div
        aria-hidden
        className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(236,243,231,0.75),rgba(236,243,231,0.25)_55%,transparent_80%)] lg:bg-[linear-gradient(to_top,rgba(236,243,231,0.9),rgba(236,243,231,0.45)_40%,transparent_70%)]"
      />
      {showChapters && (
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, ease: "easeOut", delay: 0.1 }}
          className="pointer-events-auto relative mb-5 flex flex-wrap items-center justify-center gap-2 lg:absolute lg:top-28 lg:left-1/2 lg:mb-0 lg:-translate-x-1/2"
        >
          {CHAPTER_META.map(({ icon, key }, i) => (
            <button
              key={key}
              onClick={() => pinChapter(i)}
              aria-pressed={chapter === i}
              className={`seed-pill px-4 py-1.5 text-sm font-medium transition-all ${
                chapter === i
                  ? "bg-moss text-mist shadow-md"
                  : "glass-leaf text-fir-soft hover:-translate-y-0.5"
              }`}
            >
              <span aria-hidden className="mr-1.5">{icon}</span>
              {t(key)}
            </button>
          ))}
        </motion.div>
      )}
      <div className="relative flex flex-col items-center lg:flex-row lg:items-end lg:justify-between lg:gap-12">
        <motion.h1
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1], delay: 0.2 }}
          className="font-display max-w-3xl text-5xl leading-[0.95] font-bold tracking-tight text-fir drop-shadow-[0_2px_12px_rgba(236,243,231,0.9)] sm:text-7xl lg:max-w-4xl lg:text-[clamp(3.5rem,min(8vw,13vh),7.5rem)]"
        >
          {t("heroTitle")}
        </motion.h1>
        <div className="flex flex-col items-center lg:max-w-sm lg:items-start lg:pb-3">
          <motion.p
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, ease: "easeOut", delay: 0.45 }}
            className="mt-6 max-w-xl text-lg font-medium text-fir-soft drop-shadow-[0_1px_8px_rgba(236,243,231,0.9)] lg:mt-0"
          >
            {t("heroSubtitle")}
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, ease: "easeOut", delay: 0.7 }}
            className="pointer-events-auto mt-8 flex flex-wrap items-center justify-center gap-3 lg:justify-start"
          >
            <Link
              href="/create"
              className="seed-pill group flex items-center gap-2 bg-moss px-6 py-3 font-semibold text-mist shadow-lg transition-transform hover:scale-105"
            >
              {t("ctaCreate")}
              <span aria-hidden className="transition-transform group-hover:translate-x-1">
                →
              </span>
            </Link>
            <Link
              href="/explore"
              className="seed-pill glass-leaf px-6 py-3 font-semibold text-fir transition-transform hover:scale-105"
            >
              {t("ctaExplore")}
            </Link>
          </motion.div>
        </div>
      </div>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.6, duration: 1 }}
        className="absolute bottom-8 left-1/2 flex -translate-x-1/2 flex-col items-center gap-1 text-sm text-fir-soft lg:bottom-6"
      >
        <span>{t("scrollHint")}</span>
        <motion.span
          animate={{ y: [0, 6, 0] }}
          transition={{ repeat: Infinity, duration: 1.8, ease: "easeInOut" }}
          aria-hidden
        >
          ↓
        </motion.span>
      </motion.div>
    </div>
  );
}
