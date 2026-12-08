"use client"; // Error boundaries must be Client Components

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

export default function Error({
  error,
  retry,
}: Readonly<{ error: unknown; retry: () => void }>) {
  const t = useTranslations("common");

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex flex-1 items-center justify-center px-4 pt-28 pb-16">
      <div className="glass-leaf w-full max-w-md px-8 py-10 text-center">
        <p className="text-3xl" aria-hidden>
          🍂
        </p>
        <h1 className="mt-3 font-display text-2xl font-bold text-fir">
          {t("errorTitle")}
        </h1>
        <p className="mt-2 text-fir-soft">{t("errorBody")}</p>
        <div className="mt-6 flex justify-center gap-3">
          <button
            onClick={() => retry()}
            className="seed-pill bg-moss px-5 py-2.5 font-semibold text-mist transition-transform hover:scale-105"
          >
            {t("errorRetry")}
          </button>
          <Link
            href="/"
            className="seed-pill bg-mist-deep px-5 py-2.5 font-semibold text-fir transition-transform hover:scale-105"
          >
            {t("errorHome")}
          </Link>
        </div>
      </div>
    </div>
  );
}
