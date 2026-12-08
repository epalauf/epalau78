import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { parseSceneData } from "@/lib/scene";
import { isOwnThumbnailUrl } from "@/lib/images";
import SpaceViewer from "@/components/viewer/SpaceViewer";
import SpaceSocial from "@/components/viewer/SpaceSocial";

type Params = Promise<{ id: string; locale: string }>;

/** One query per request, shared by the page and its metadata. */
const loadCreation = cache(async (id: string) => {
  if (!isSupabaseConfigured) return null;
  const supabase = await createClient();
  const { data: creation } = await supabase
    .from("creations")
    // The !creations_user_id_fkey hint disambiguates from profiles.hero_creation_id
    .select(
      "id, user_id, title, scene_data, thumbnail_url, is_public, profiles!creations_user_id_fkey ( username )",
    )
    .eq("id", id)
    .maybeSingle();
  if (!creation) return null;

  // Without generated DB types, supabase-js types to-one joins as arrays
  const profileRaw = creation.profiles as unknown;
  const profile = (
    Array.isArray(profileRaw) ? (profileRaw[0] ?? null) : profileRaw
  ) as { username: string } | null;

  // Counters live in a separate query so the page still works before the
  // social migration (0007) has been applied.
  const { data: counts } = await supabase
    .from("creations")
    .select("like_count, visit_count")
    .eq("id", id)
    .maybeSingle();

  return {
    ...creation,
    author: profile?.username,
    likeCount: (counts?.like_count as number | undefined) ?? 0,
    visitCount: (counts?.visit_count as number | undefined) ?? 0,
    socialEnabled: Boolean(counts),
  };
});

export async function generateMetadata({
  params,
}: Readonly<{ params: Params }>): Promise<Metadata> {
  const { id } = await params;
  const creation = await loadCreation(id);
  if (!creation) return {};
  const t = await getTranslations("viewer.share");
  const description = creation.author
    ? t("descriptionBy", { author: creation.author })
    : t("description");
  const image = isOwnThumbnailUrl(creation.thumbnail_url)
    ? creation.thumbnail_url
    : undefined;
  return {
    title: `${creation.title} · Natura78`,
    description,
    openGraph: {
      title: creation.title,
      description,
      type: "website",
      ...(image && { images: [{ url: image, width: 480, alt: creation.title }] }),
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title: creation.title,
      description,
      ...(image && { images: [image] }),
    },
  };
}

export default async function SpacePage({
  params,
}: Readonly<{ params: Params }>) {
  const { id } = await params;
  const creation = await loadCreation(id);
  if (!creation) notFound();

  const scene = parseSceneData(creation.scene_data);
  if (!scene) notFound();

  return (
    <SpaceViewer
      spaceId={creation.id}
      scene={scene}
      title={creation.title}
      author={creation.author}
      social={
        creation.socialEnabled ? (
          <SpaceSocial
            creationId={creation.id}
            ownerId={creation.user_id}
            isPublic={creation.is_public}
            initialLikes={creation.likeCount}
            initialVisits={creation.visitCount}
          />
        ) : undefined
      }
    />
  );
}
