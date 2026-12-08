"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { AnimatePresence, motion } from "framer-motion";
import { useRouter } from "@/i18n/navigation";
import { useEditorStore } from "@/stores/editorStore";
import { ASSET_IDS, SEASONS, WEATHERS, type AssetId } from "@/lib/scene";
import { ASSET_ICONS } from "./AssetPalette";

/** SaveControls listens for this so the palette can save without owning save logic. */
export const SAVE_EVENT = "natura:save";

type Command = {
  id: string;
  group: string;
  label: string;
  icon: string;
  /** Extra words to match, e.g. English + Spanish synonyms */
  keywords?: string;
  run: () => void;
};

const TIMES = [
  { id: "dawn", icon: "🌄", value: 0.27 },
  { id: "noon", icon: "☀️", value: 0.5 },
  { id: "sunset", icon: "🌇", value: 0.76 },
  { id: "night", icon: "🌙", value: 0.03 },
] as const;

const SEASON_ICONS = { spring: "🌸", summer: "☀️", autumn: "🍂", winter: "❄️" };
const WEATHER_ICONS = { clear: "🌤️", rain: "🌧️", snow: "🌨️" };
const EFFECT_ICONS = { butterflies: "🦋", clouds: "☁️", fireflies: "✨" };

function normalize(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

export default function CommandPalette() {
  const t = useTranslations("editor.commands");
  const tEditor = useTranslations("editor");
  const tEnv = useTranslations("editor.environment");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const selectedId = useEditorStore((s) => s.selectedId);
  const effects = useEditorStore((s) => s.environment.effects);

  // ⌘K / Ctrl+K toggles, Esc closes
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const commands = useMemo<Command[]>(() => {
    const store = useEditorStore.getState;
    const place = (asset: AssetId) => () => store().setPlacingAsset(asset);
    const out: Command[] = [];

    if (selectedId) {
      out.push(
        {
          id: "remove",
          group: t("groups.selection"),
          label: t("removeSelected"),
          icon: "🗑️",
          keywords: "delete remove borrar eliminar",
          run: () => store().removeObject(selectedId),
        },
        {
          id: "deselect",
          group: t("groups.selection"),
          label: t("deselect"),
          icon: "⭕",
          run: () => store().selectObject(null),
        },
      );
    }

    for (const asset of ASSET_IDS) {
      out.push({
        id: `place-${asset}`,
        group: t("groups.place"),
        label: t("place", { asset: tEditor(`assets.${asset}`) }),
        icon: ASSET_ICONS[asset],
        keywords: `${asset} add place poner añadir`,
        run: place(asset),
      });
    }
    for (const season of SEASONS) {
      out.push({
        id: `season-${season}`,
        group: t("groups.world"),
        label: `${tEnv("season")}: ${tEnv(`seasons.${season}`)}`,
        icon: SEASON_ICONS[season],
        keywords: season,
        run: () => store().setEnvironment({ season }),
      });
    }
    for (const weather of WEATHERS) {
      out.push({
        id: `weather-${weather}`,
        group: t("groups.world"),
        label: `${tEnv("weather")}: ${tEnv(`weathers.${weather}`)}`,
        icon: WEATHER_ICONS[weather],
        keywords: weather,
        run: () => store().setEnvironment({ weather }),
      });
    }
    for (const time of TIMES) {
      out.push({
        id: `time-${time.id}`,
        group: t("groups.world"),
        label: `${tEnv("time")}: ${t(`times.${time.id}`)}`,
        icon: time.icon,
        keywords: time.id,
        run: () => store().setEnvironment({ timeOfDay: time.value }),
      });
    }
    for (const effect of ["butterflies", "clouds", "fireflies"] as const) {
      out.push({
        id: `effect-${effect}`,
        group: t("groups.world"),
        label: t(effects[effect] ? "turnOff" : "turnOn", { effect: tEnv(effect) }),
        icon: EFFECT_ICONS[effect],
        keywords: effect,
        run: () => store().setEffect(effect, !effects[effect]),
      });
    }
    out.push(
      {
        id: "save",
        group: t("groups.space"),
        label: t("save"),
        icon: "💾",
        keywords: "save guardar",
        run: () => window.dispatchEvent(new Event(SAVE_EVENT)),
      },
      {
        id: "explore",
        group: t("groups.go"),
        label: t("goExplore"),
        icon: "🧭",
        keywords: "explore explorar",
        run: () => router.push("/explore"),
      },
      {
        id: "my-spaces",
        group: t("groups.go"),
        label: t("goMySpaces"),
        icon: "🗂️",
        keywords: "my spaces mis espacios",
        run: () => router.push("/my-spaces"),
      },
    );
    return out;
  }, [t, tEditor, tEnv, router, selectedId, effects]);

  const results = useMemo(() => {
    const q = normalize(query.trim());
    if (!q) return commands;
    return commands.filter((c) =>
      normalize(`${c.label} ${c.keywords ?? ""} ${c.group}`).includes(q),
    );
  }, [commands, query]);

  function close() {
    setOpen(false);
    setQuery("");
    setActive(0);
  }

  function run(command: Command | undefined) {
    if (!command) return;
    command.run();
    close();
  }

  function onInputKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(results[active]);
    }
  }

  // Keep the highlighted row in view
  useEffect(() => {
    list.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="glass-leaf seed-pill pointer-events-auto flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-fir-soft transition-colors hover:text-fir"
        aria-label={t("open")}
      >
        <span aria-hidden>⌘K</span>
        <span className="hidden sm:inline">{t("hint")}</span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="pointer-events-auto fixed inset-0 z-50 flex items-start justify-center bg-fir/25 px-4 pt-[14vh] backdrop-blur-[2px]"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) close();
            }}
          >
            <motion.div
              initial={{ opacity: 0, y: -12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.98 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              role="dialog"
              aria-modal="true"
              aria-label={t("title")}
              className="w-full max-w-lg overflow-hidden rounded-[1.5rem] bg-mist/95 shadow-2xl ring-1 ring-fir/10"
            >
              <div className="flex items-center gap-3 border-b border-fir/10 px-5 py-3.5">
                <span aria-hidden className="text-fir-soft">
                  🔍
                </span>
                <input
                  ref={input}
                  autoFocus
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setActive(0);
                  }}
                  onKeyDown={onInputKeyDown}
                  placeholder={t("placeholder")}
                  role="combobox"
                  aria-expanded="true"
                  aria-controls="command-results"
                  aria-activedescendant={`command-${active}`}
                  className="flex-1 bg-transparent text-base text-fir outline-none placeholder:text-fir-soft/60"
                />
                <kbd className="rounded-md bg-fir/10 px-1.5 py-0.5 text-[11px] font-semibold text-fir-soft">
                  esc
                </kbd>
              </div>

              <ul
                ref={list}
                id="command-results"
                role="listbox"
                className="max-h-[50vh] overflow-y-auto p-2"
              >
                {results.length === 0 && (
                  <li className="px-3 py-6 text-center text-sm text-fir-soft">
                    {t("empty")}
                  </li>
                )}
                {results.map((c, i) => (
                  <li key={c.id}>
                    {(i === 0 || results[i - 1].group !== c.group) && (
                      <p className="px-3 pt-2.5 pb-1 text-[11px] font-semibold tracking-wide text-fir-soft uppercase">
                        {c.group}
                      </p>
                    )}
                    <button
                      id={`command-${i}`}
                      data-index={i}
                      role="option"
                      aria-selected={i === active}
                      onMouseEnter={() => setActive(i)}
                      onClick={() => run(c)}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors ${
                        i === active ? "bg-moss text-mist" : "text-fir"
                      }`}
                    >
                      <span aria-hidden className="w-5 text-center">
                        {c.icon}
                      </span>
                      <span className="flex-1">{c.label}</span>
                      {i === active && (
                        <span aria-hidden className="text-xs opacity-80">
                          ↵
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
