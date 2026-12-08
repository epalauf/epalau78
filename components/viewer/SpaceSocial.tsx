"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations, useFormatter, useNow, useLocale } from "next-intl";
import { AnimatePresence, motion } from "framer-motion";
import { Link } from "@/i18n/navigation";
import { useUser } from "@/lib/supabase/useUser";

type GuestbookEntry = {
  id: string;
  user_id: string;
  message: string;
  created_at: string;
  profiles: { username: string } | null;
};

type SpaceSocialProps = {
  creationId: string;
  ownerId: string;
  isPublic: boolean;
  initialLikes: number;
  initialVisits: number;
};

const MAX_NOTE = 280;

export default function SpaceSocial({
  creationId,
  ownerId,
  isPublic,
  initialLikes,
  initialVisits,
}: Readonly<SpaceSocialProps>) {
  const t = useTranslations("viewer.social");
  const format = useFormatter();
  // Explicit clock for relative times, refreshed every minute
  const now = useNow({ updateInterval: 60_000 });
  const { user, supabase } = useUser();
  const [likes, setLikes] = useState(initialLikes);
  const [liked, setLiked] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<GuestbookEntry[] | null>(null);
  const [note, setNote] = useState("");
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [copied, setCopied] = useState<"link" | "embed" | null>(null);
  const locale = useLocale();

  async function copy(kind: "link" | "embed") {
    const origin = window.location.origin;
    const text =
      kind === "link"
        ? `${origin}/${locale}/space/${creationId}`
        : `<iframe src="${origin}/embed/${creationId}?lang=${locale}" width="100%" height="480" style="border:0;border-radius:16px" allow="fullscreen" loading="lazy" title="Natura78 space"></iframe>`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied(null);
    }
  }

  // Count one visit per browser session per space
  useEffect(() => {
    if (!supabase || !isPublic) return;
    const key = `natura:visited:${creationId}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
    supabase.rpc("record_visit", { p_creation_id: creationId }).then(() => {});
  }, [supabase, creationId, isPublic]);

  // Whether the signed-in user already liked this space
  useEffect(() => {
    if (!supabase || !user) return;
    let cancelled = false;
    supabase
      .from("creation_likes")
      .select("creation_id")
      .eq("creation_id", creationId)
      .eq("user_id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) setLiked(Boolean(data));
      });
    return () => {
      cancelled = true;
    };
  }, [supabase, user, creationId]);

  const loadEntries = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase
      .from("guestbook_entries")
      .select("id, user_id, message, created_at, profiles ( username )")
      .eq("creation_id", creationId)
      .order("created_at", { ascending: false })
      .limit(50);
    // Without generated DB types, supabase-js types to-one joins as arrays
    setEntries(
      ((data as unknown as GuestbookEntry[] | null) ?? []).map((e) => ({
        ...e,
        profiles: Array.isArray(e.profiles)
          ? ((e.profiles[0] as GuestbookEntry["profiles"]) ?? null)
          : e.profiles,
      })),
    );
  }, [supabase, creationId]);

  async function toggleLike() {
    if (!supabase || !user || likeBusy) return;
    setLikeBusy(true);
    const next = !liked;
    // Optimistic: flip immediately, roll back on failure
    setLiked(next);
    setLikes((n) => Math.max(0, n + (next ? 1 : -1)));
    const { error: likeError } = next
      ? await supabase
          .from("creation_likes")
          .insert({ creation_id: creationId, user_id: user.id })
      : await supabase
          .from("creation_likes")
          .delete()
          .eq("creation_id", creationId)
          .eq("user_id", user.id);
    if (likeError) {
      setLiked(!next);
      setLikes((n) => Math.max(0, n + (next ? -1 : 1)));
    }
    setLikeBusy(false);
  }

  async function postNote(e: React.FormEvent) {
    e.preventDefault();
    const message = note.trim();
    if (!supabase || !user || !message || posting) return;
    setPosting(true);
    setError(null);
    const { error: postError } = await supabase
      .from("guestbook_entries")
      .insert({ creation_id: creationId, user_id: user.id, message });
    setPosting(false);
    if (postError) {
      setError(t("postError"));
      return;
    }
    setNote("");
    await loadEntries();
  }

  async function deleteNote(id: string) {
    if (!supabase) return;
    await supabase.from("guestbook_entries").delete().eq("id", id);
    setEntries((list) => list?.filter((e) => e.id !== id) ?? null);
  }

  const pill =
    "seed-pill glass-leaf flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-fir transition-transform hover:scale-105";

  return (
    <div className="pointer-events-auto flex flex-col-reverse items-start gap-2">
      <AnimatePresence>
        {open && (
          <motion.section
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            transition={{ duration: 0.25, ease: "easeOut" }}
            aria-label={t("guestbook")}
            className="glass-leaf flex max-h-[60vh] w-[min(22rem,calc(100vw-2rem))] flex-col gap-3 px-5 py-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-fir">
                📖 {t("guestbook")}
              </h2>
              <button
                onClick={() => setOpen(false)}
                aria-label={t("close")}
                className="text-fir-soft hover:text-fir"
              >
                ✕
              </button>
            </div>

            {user ? (
              <form onSubmit={postNote} className="flex flex-col gap-2">
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={MAX_NOTE}
                  rows={2}
                  placeholder={t("placeholder")}
                  className="resize-none rounded-2xl border border-mist-deep bg-white/70 px-3 py-2 text-sm text-fir outline-none focus:border-moss"
                />
                <div className="flex items-center justify-between">
                  <span className="text-xs text-fir-soft">
                    {note.length}/{MAX_NOTE}
                  </span>
                  <button
                    type="submit"
                    disabled={posting || !note.trim()}
                    className="seed-pill bg-moss px-4 py-1.5 text-sm font-semibold text-mist transition-transform hover:scale-105 disabled:opacity-50"
                  >
                    {posting ? t("posting") : t("sign")}
                  </button>
                </div>
                {error && (
                  <p role="alert" className="text-xs font-medium text-red-700">
                    {error}
                  </p>
                )}
              </form>
            ) : (
              <p className="text-sm text-fir-soft">
                <Link href="/login" className="font-semibold text-moss underline">
                  {t("signInToSign")}
                </Link>
              </p>
            )}

            <ul className="-mr-2 flex flex-col gap-2 overflow-y-auto pr-2">
              {entries === null ? (
                <li className="text-sm text-fir-soft">{t("loading")}</li>
              ) : entries.length === 0 ? (
                <li className="text-sm text-fir-soft">{t("empty")}</li>
              ) : (
                entries.map((entry) => (
                  <li
                    key={entry.id}
                    className="group rounded-2xl bg-white/55 px-3 py-2"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-semibold text-fir">
                        {entry.profiles?.username ?? t("someone")}
                      </span>
                      <span className="text-[11px] text-fir-soft">
                        {format.relativeTime(new Date(entry.created_at), now)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-sm whitespace-pre-line break-words text-fir">
                      {entry.message}
                    </p>
                    {user &&
                      (user.id === entry.user_id || user.id === ownerId) && (
                        <button
                          onClick={() => deleteNote(entry.id)}
                          className="mt-1 text-[11px] font-medium text-red-800/80 [@media(hover:hover)]:hidden [@media(hover:hover)]:group-focus-within:block [@media(hover:hover)]:group-hover:block"
                        >
                          {t("delete")}
                        </button>
                      )}
                  </li>
                ))
              )}
            </ul>
          </motion.section>
        )}
      </AnimatePresence>

      <div className="flex flex-wrap items-center gap-2">
        {user ? (
          <button
            onClick={toggleLike}
            aria-pressed={liked}
            aria-label={liked ? t("unlike") : t("like")}
            className={pill}
          >
            <motion.span
              key={liked ? "on" : "off"}
              initial={{ scale: 0.6 }}
              animate={{ scale: 1 }}
              transition={{ type: "spring", stiffness: 500, damping: 15 }}
              aria-hidden
            >
              {liked ? "❤️" : "🤍"}
            </motion.span>
            {format.number(likes)}
          </button>
        ) : (
          <Link href="/login" className={pill} aria-label={t("like")}>
            <span aria-hidden>🤍</span>
            {format.number(likes)}
          </Link>
        )}
        <span className={`${pill} hover:scale-100`} title={t("visits")}>
          <span aria-hidden>👣</span>
          {format.number(initialVisits)}
        </span>
        {isPublic && (
          <div className="relative">
            <button
              onClick={() => setShareOpen(!shareOpen)}
              aria-expanded={shareOpen}
              className={pill}
            >
              <span aria-hidden>🔗</span>
              {t("share")}
            </button>
            {shareOpen && (
              <div className="glass-leaf absolute top-full left-0 z-20 mt-2 flex w-56 flex-col gap-1.5 p-2">
                <button
                  onClick={() => copy("link")}
                  className="seed-pill px-3 py-2 text-left text-sm font-semibold text-fir hover:bg-mist-deep"
                >
                  {copied === "link" ? `✓ ${t("copied")}` : `🔗 ${t("copyLink")}`}
                </button>
                <button
                  onClick={() => copy("embed")}
                  className="seed-pill px-3 py-2 text-left text-sm font-semibold text-fir hover:bg-mist-deep"
                >
                  {copied === "embed" ? `✓ ${t("copied")}` : `</> ${t("copyEmbed")}`}
                </button>
              </div>
            )}
          </div>
        )}
        <button
          onClick={() => {
            const next = !open;
            setOpen(next);
            if (next && entries === null) loadEntries();
          }}
          aria-expanded={open}
          className={pill}
        >
          <span aria-hidden>📖</span>
          {t("guestbook")}
        </button>
      </div>
    </div>
  );
}
