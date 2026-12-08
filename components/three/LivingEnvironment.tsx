"use client";

import { useMemo } from "react";
import { Sky, Stars } from "@react-three/drei";
import { Color } from "three";
import type { EnvironmentSettings } from "@/lib/scene";
import PuffClouds from "./nature/PuffClouds";
import Butterflies from "./nature/Butterflies";
import Fireflies from "./nature/Fireflies";
import Weather from "./Weather";
import { GROUND_RADIUS } from "@/lib/scene";

const DAY_FOG = new Color("#dcebd2");
const NIGHT_FOG = new Color("#141c2a");

/**
 * Sky, lights, fog, and ambient life for a scene, driven by its
 * environment settings. timeOfDay: 0 night → 0.5 noon → 1 night.
 */
const STORM_FOG = new Color("#9aa3a8");
const SNOW_FOG = new Color("#e6ecef");

export default function LivingEnvironment({
  environment,
  radius = GROUND_RADIUS,
}: Readonly<{ environment: EnvironmentSettings; radius?: number }>) {
  const { timeOfDay, effects, weather, season, windStrength } = environment;

  const computed = useMemo(() => {
    // Daylight factor: 0 at night, 1 at noon
    const daylight = Math.max(0, Math.sin(timeOfDay * Math.PI));
    const elevationDeg = Math.sin(timeOfDay * Math.PI) * 55 - 8;
    const elevation = (elevationDeg * Math.PI) / 180;
    const azimuth = Math.PI * 0.35;
    const sun: [number, number, number] = [
      Math.cos(elevation) * Math.sin(azimuth) * 100,
      Math.sin(elevation) * 100,
      -Math.cos(elevation) * Math.cos(azimuth) * 100,
    ];
    // Warm light at dawn/dusk, white at noon
    const warmth = 1 - Math.min(1, daylight * 1.6);
    const sunColor = new Color("#ffffff").lerp(new Color("#ff9a56"), warmth);
    const fogColor = NIGHT_FOG.clone().lerp(DAY_FOG, daylight);
    // Overcast skies: softer light, closer and greyer fog
    if (weather === "rain") fogColor.lerp(STORM_FOG, 0.55 * daylight);
    if (weather === "snow") fogColor.lerp(SNOW_FOG, 0.6 * daylight);
    const overcast = weather === "rain" ? 0.6 : weather === "snow" ? 0.8 : 1;
    return {
      overcast,
      fogNear: weather && weather !== "clear" ? 35 : 60,
      fogFar: weather && weather !== "clear" ? 120 : 190,
      daylight,
      sun,
      sunColor,
      fogColor: `#${fogColor.getHexString()}`,
      isNight: daylight < 0.12,
    };
  }, [timeOfDay, weather]);

  return (
    <>
      <fog attach="fog" args={[computed.fogColor, computed.fogNear, computed.fogFar]} />
      <Sky
        sunPosition={computed.sun}
        turbidity={6}
        rayleigh={computed.daylight > 0.05 ? 1.6 : 4}
      />
      {computed.isNight && (
        <Stars radius={110} depth={40} count={1500} factor={3} fade speed={0.6} />
      )}

      <ambientLight
        intensity={(0.22 + computed.daylight * 0.6) * (0.5 + computed.overcast / 2)}
        color={computed.isNight ? "#8ba3c7" : "#fff8e7"}
      />
      <directionalLight
        position={computed.sun}
        intensity={(0.15 + computed.daylight * 1.35) * computed.overcast}
        color={computed.sunColor}
      />

      {effects.clouds && !computed.isNight && <PuffClouds count={4} />}
      {weather === "rain" && (
        <Weather kind="rain" radius={radius} windStrength={windStrength} />
      )}
      {weather === "snow" && (
        <Weather kind="snow" radius={radius} windStrength={windStrength} />
      )}
      {season === "autumn" && weather !== "snow" && (
        <Weather kind="leaves" radius={radius * 0.7} windStrength={windStrength} />
      )}
      {effects.butterflies && computed.daylight > 0.25 && !weather?.match(/rain|snow/) && (
        <Butterflies count={5} areaRadius={10} />
      )}
      {effects.fireflies && (
        <Fireflies glow={1 - computed.daylight * 0.75} />
      )}
    </>
  );
}
