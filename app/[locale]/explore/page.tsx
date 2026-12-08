import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import ExploreCard, { type ExploreCardData } from "@/components/explore/ExploreCard";

const SORTS = {
  recent: "updated_at",
  loved: "like_count",
  visited: "visit_count",
} as const;

type Sort = keyof typeof SORTS;

type ExploreRow = {
  id: string;
  title: string;
  thumbnail_url: string | null;
  like_count?: number;
  visit_count?: number;
  profiles: { username: string } | { username: string }[] | null;
};

const BASE_COLUMNS =
  "id, title, thumbnail_url, profiles!creations_user_id_fkey ( username )";

export default async function ExplorePage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("explore");
  const rawSort = (await searchParams).sort;
  const sort: Sort =
    typeof rawSort === "string" && rawSort in SORTS ? (rawSort as Sort) : "recent";

  let cards: ExploreCardData[] = [];
  let socialEnabled = false;
  if (isSupabaseConfigured) {
    const supabase = await createClient();
    const query = (columns: string, orderBy: string) =>
      supabase
        .from("creations")
        // The !creations_user_id_fkey hint disambiguates from profiles.hero_creation_id
        .select(columns)
        .eq("is_public", true)
        .order(orderBy, { ascending: false })
        .order("updated_at", { ascending: false })
        .limit(60);

    let { data, error } = await query(
      `${BASE_COLUMNS}, like_count, visit_count`,
      SORTS[sort],
    );
    socialEnabled = !error;
    if (error) {
      // Social migration (0007) not applied yet: fall back to the basic feed
      ({ data, error } = await query(BASE_COLUMNS, "updated_at"));
    }

    cards = ((data as unknown as ExploreRow[] | null) ?? []).map((row) => {
      // Without generated DB types, supabase-js types to-one joins as arrays
      const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
      return {
        id: row.id,
        title: row.title,
        thumbnailUrl: row.thumbnail_url,
        author: profile?.username ?? null,
        likes: row.like_count ?? null,
        visits: row.visit_count ?? null,
      };
    });
  }

  return (
    <div className="mx-auto w-full max-w-6xl flex-1 px-4 pt-28 pb-16">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold text-fir sm:text-5xl">
            {t("title")}
          </h1>
          <p className="mt-2 text-fir-soft">{t("subtitle")}</p>
        </div>

        {socialEnabled && (
          <nav
            aria-label={t("sortLabel")}
            className="glass-leaf flex gap-1 p-1"
          >
            {(Object.keys(SORTS) as Sort[]).map((key) => (
              <Link
                key={key}
                href={key === "recent" ? "/explore" : `/explore?sort=${key}`}
                aria-current={sort === key ? "page" : undefined}
                className={`seed-pill px-4 py-1.5 text-sm font-semibold transition-colors ${
                  sort === key
                    ? "bg-moss text-mist"
                    : "text-fir-soft hover:bg-mist-deep"
                }`}
              >
                {t(`sort.${key}`)}
              </Link>
            ))}
          </nav>
        )}
      </div>

      {cards.length === 0 ? (
        <div className="glass-leaf mt-10 px-8 py-12 text-center">
          <p className="font-display text-xl text-fir">{t("emptyTitle")}</p>
          <p className="mt-2 text-fir-soft">{t("emptyBody")}</p>
          <Link
            href="/create"
            className="seed-pill mt-6 inline-block bg-moss px-6 py-3 font-semibold text-mist transition-transform hover:scale-105"
          >
            {t("emptyCta")}
          </Link>
        </div>
      ) : (
        <div className="mt-8 columns-1 gap-5 sm:columns-2 lg:columns-3">
          {cards.map((card, i) => (
            <ExploreCard key={card.id} card={card} index={i} />
          ))}
        </div>
      )}
    </div>
  );
}
