import { notFound } from "next/navigation";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { parseSceneData } from "@/lib/scene";
import SpaceViewer from "@/components/viewer/SpaceViewer";

/**
 * Embeddable viewer: <iframe src="/embed/{id}?lang=es">. Only public spaces
 * are served, even to a signed-in owner, so an embed never leaks a private one.
 */
export default async function EmbedPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}>) {
  const { id } = await params;
  const { lang } = await searchParams;
  const locale =
    typeof lang === "string" && hasLocale(routing.locales, lang)
      ? lang
      : routing.defaultLocale;
  if (!isSupabaseConfigured) notFound();

  const supabase = await createClient();
  const { data: creation } = await supabase
    .from("creations")
    .select("id, title, scene_data, profiles!creations_user_id_fkey ( username )")
    .eq("id", id)
    .eq("is_public", true)
    .maybeSingle();
  if (!creation) notFound();

  const scene = parseSceneData(creation.scene_data);
  if (!scene) notFound();

  const profileRaw = creation.profiles as unknown;
  const profile = (
    Array.isArray(profileRaw) ? (profileRaw[0] ?? null) : profileRaw
  ) as { username: string } | null;

  const messages = (await import(`../../../messages/${locale}.json`)).default;

  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <SpaceViewer
        spaceId={creation.id}
        scene={scene}
        title={creation.title}
        author={profile?.username}
        social={
          <a
            href={`/${locale}/space/${creation.id}`}
            target="_blank"
            rel="noopener"
            className="seed-pill glass-leaf pointer-events-auto flex items-center gap-1.5 px-3.5 py-1.5 text-sm font-semibold text-fir transition-transform hover:scale-105"
          >
            <span>
              Natura<span className="text-moss">78</span>
            </span>
            <span aria-hidden>↗</span>
          </a>
        }
        embedded
      />
    </NextIntlClientProvider>
  );
}
