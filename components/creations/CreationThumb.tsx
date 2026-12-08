/* eslint-disable @next/next/no-img-element */
import { supabaseUrl } from "@/lib/supabase/config";

/** thumbnail_url is user-writable, so only render images from our own bucket. */
const THUMBNAIL_PREFIX = `${supabaseUrl}/storage/v1/object/public/thumbnails/`;

/** Card image for a creation; falls back to a generated gradient. */
export default function CreationThumb({
  thumbnailUrl,
  title,
  seed,
}: Readonly<{ thumbnailUrl: string | null; title: string; seed: string }>) {
  if (supabaseUrl && thumbnailUrl?.startsWith(THUMBNAIL_PREFIX)) {
    return (
      <img
        src={thumbnailUrl}
        alt={title}
        className="h-40 w-full rounded-t-[1.25rem] object-cover"
        loading="lazy"
      />
    );
  }
  // Stable hue from the id so each card gets its own shade of nature
  const hue = 70 + (Array.from(seed).reduce((a, c) => a + c.charCodeAt(0), 0) % 120);
  return (
    <div
      aria-hidden
      className="h-40 w-full rounded-t-[1.25rem]"
      style={{
        background: `linear-gradient(160deg, hsl(${hue} 45% 78%), hsl(${hue + 30} 40% 55%))`,
      }}
    />
  );
}
