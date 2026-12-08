"use client";

/* eslint-disable @next/next/no-img-element */
import { motion } from "framer-motion";
import { useFormatter } from "next-intl";
import { Link } from "@/i18n/navigation";
import { isOwnThumbnailUrl } from "@/lib/images";

export type ExploreCardData = {
  id: string;
  title: string;
  thumbnailUrl: string | null;
  author: string | null;
  likes: number | null;
  visits: number | null;
};

/** Masonry heights vary per card (stable per id) so the wall feels organic. */
const HEIGHTS = ["h-52", "h-64", "h-72", "h-60", "h-80"];

function seedOf(id: string) {
  return Array.from(id).reduce((a, c) => a + c.charCodeAt(0), 0);
}

export default function ExploreCard({
  card,
  index,
}: Readonly<{ card: ExploreCardData; index: number }>) {
  const format = useFormatter();
  const seed = seedOf(card.id);
  const height = HEIGHTS[seed % HEIGHTS.length];
  const hue = 70 + (seed % 120);

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.5, delay: Math.min(index, 8) * 0.05, ease: "easeOut" }}
      className="mb-5 break-inside-avoid"
    >
      <Link
        href={`/space/${card.id}`}
        className={`group relative block ${height} overflow-hidden rounded-[1.5rem] shadow-[0_8px_30px_-12px_rgba(28,46,31,0.35)] ring-1 ring-fir/5`}
      >
        {isOwnThumbnailUrl(card.thumbnailUrl) ? (
          <img
            src={card.thumbnailUrl}
            alt=""
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1.6s] ease-out group-hover:scale-110"
          />
        ) : (
          <div
            aria-hidden
            className="absolute inset-0 transition-transform duration-[1.6s] ease-out group-hover:scale-110"
            style={{
              background: `linear-gradient(160deg, hsl(${hue} 45% 78%), hsl(${hue + 30} 40% 55%))`,
            }}
          />
        )}

        {/* Legibility veil for the caption */}
        <div
          aria-hidden
          className="absolute inset-0 bg-gradient-to-t from-fir/80 via-fir/10 to-transparent"
        />

        {(card.likes !== null || card.visits !== null) && (
          <div className="absolute top-3 right-3 flex gap-1.5 text-xs font-semibold text-fir">
            {card.likes !== null && (
              <span className="seed-pill bg-white/80 px-2.5 py-1 backdrop-blur">
                ❤️ {format.number(card.likes, { notation: "compact" })}
              </span>
            )}
            {card.visits !== null && (
              <span className="seed-pill bg-white/80 px-2.5 py-1 backdrop-blur">
                👣 {format.number(card.visits, { notation: "compact" })}
              </span>
            )}
          </div>
        )}

        <div className="absolute inset-x-0 bottom-0 px-5 pb-4">
          <h2 className="font-display text-xl leading-tight font-bold text-white drop-shadow">
            {card.title}
          </h2>
          {card.author && (
            <p className="mt-0.5 text-sm text-white/80">{card.author}</p>
          )}
        </div>

        <span
          aria-hidden
          className="seed-pill absolute bottom-4 right-4 translate-y-2 bg-pollen px-3 py-1 text-xs font-bold text-fir opacity-0 transition-all duration-300 group-hover:translate-y-0 group-hover:opacity-100"
        >
          →
        </span>
      </Link>
    </motion.div>
  );
}
