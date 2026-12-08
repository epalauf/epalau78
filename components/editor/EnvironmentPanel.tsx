"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useEditorStore } from "@/stores/editorStore";
import { useMediaQuery } from "@/lib/useIsTouch";
import ColorPicker from "./ColorPicker";
import { SEASONS, WEATHERS, type Season, type Weather } from "@/lib/scene";

const GROUND_SWATCHES = [
  "#7cb56b",
  "#8ec07a",
  "#a9b665",
  "#8a9a5b",
  "#c9b458",
  "#d4c39a",
  "#e8e4da",
  "#4a4a52",
  "#1c1c20",
] as const;

const SEASON_ICONS: Record<Season, string> = {
  spring: "🌸",
  summer: "☀️",
  autumn: "🍂",
  winter: "❄️",
};
const WEATHER_ICONS: Record<Weather, string> = {
  clear: "🌤️",
  rain: "🌧️",
  snow: "🌨️",
};

const EFFECTS = ["butterflies", "clouds", "fireflies"] as const;
const EFFECT_ICONS: Record<(typeof EFFECTS)[number], string> = {
  butterflies: "🦋",
  clouds: "☁️",
  fireflies: "✨",
};

export default function EnvironmentPanel() {
  const t = useTranslations("editor.environment");
  const tEditor = useTranslations("editor");
  // Collapsed by default on small screens, where the panel would cover the scene
  const isSmall = useMediaQuery("(max-width: 639px)");
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const open = userOpen ?? !isSmall;
  const environment = useEditorStore((s) => s.environment);
  const setEnvironment = useEditorStore((s) => s.setEnvironment);
  const setEffect = useEditorStore((s) => s.setEffect);
  const groundColor = useEditorStore((s) => s.groundColor);
  const setGroundColor = useEditorStore((s) => s.setGroundColor);

  return (
    <div className="glass-leaf pointer-events-auto w-56 px-5 py-4">
      <button
        onClick={() => setUserOpen(!open)}
        className="flex w-full items-center justify-between font-display text-base font-bold text-fir"
        aria-expanded={open}
      >
        {t("title")}
        <span aria-hidden className="text-fir-soft">
          {open ? "−" : "+"}
        </span>
      </button>

      {open && (
        <div className="mt-3 flex flex-col gap-3.5">
          <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wide text-fir-soft">
            <span>
              🌅 {t("time")}
            </span>
            <input
              type="range"
              min={0.02}
              max={0.98}
              step={0.01}
              value={environment.timeOfDay}
              onChange={(e) =>
                setEnvironment({ timeOfDay: Number(e.target.value) })
              }
              className="accent-moss"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wide text-fir-soft">
            <span>🍃 {t("wind")}</span>
            <input
              type="range"
              min={0}
              max={1.6}
              step={0.05}
              value={environment.windStrength}
              onChange={(e) =>
                setEnvironment({ windStrength: Number(e.target.value) })
              }
              className="accent-moss"
            />
          </label>

          <ChoiceRow
            label={t("season")}
            options={SEASONS}
            value={environment.season ?? "summer"}
            icons={SEASON_ICONS}
            names={(s) => t(`seasons.${s}`)}
            onChange={(season) => setEnvironment({ season })}
          />
          <ChoiceRow
            label={t("weather")}
            options={WEATHERS}
            value={environment.weather ?? "clear"}
            icons={WEATHER_ICONS}
            names={(w) => t(`weathers.${w}`)}
            onChange={(weather) => setEnvironment({ weather })}
          />

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-fir-soft">
              {t("effects")}
            </span>
            <div className="flex gap-1.5">
              {EFFECTS.map((effect) => (
                <button
                  key={effect}
                  onClick={() =>
                    setEffect(effect, !environment.effects[effect])
                  }
                  title={t(effect)}
                  aria-pressed={environment.effects[effect]}
                  className={`seed-pill flex-1 px-2 py-1.5 text-base transition-all ${
                    environment.effects[effect]
                      ? "bg-moss/20 ring-1 ring-moss"
                      : "opacity-40 grayscale hover:opacity-70"
                  }`}
                >
                  {EFFECT_ICONS[effect]}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-fir-soft">
              {t("ground")}
            </span>
            <ColorPicker
              swatches={GROUND_SWATCHES}
              value={groundColor}
              onChange={setGroundColor}
              customLabel={tEditor("customColor")}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function ChoiceRow<T extends string>({
  label,
  options,
  value,
  icons,
  names,
  onChange,
}: Readonly<{
  label: string;
  options: readonly T[];
  value: T;
  icons: Record<T, string>;
  names: (option: T) => string;
  onChange: (option: T) => void;
}>) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold uppercase tracking-wide text-fir-soft">
        {label}
      </span>
      <div className="flex gap-1.5" role="radiogroup" aria-label={label}>
        {options.map((option) => (
          <button
            key={option}
            role="radio"
            aria-checked={value === option}
            onClick={() => onChange(option)}
            title={names(option)}
            aria-label={names(option)}
            className={`seed-pill flex-1 px-1.5 py-1.5 text-base transition-all ${
              value === option
                ? "bg-moss/20 ring-1 ring-moss"
                : "opacity-45 grayscale hover:opacity-75"
            }`}
          >
            {icons[option]}
          </button>
        ))}
      </div>
    </div>
  );
}
