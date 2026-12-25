// Pure offline sunrise / sunset / golden-hour calculation (NOAA simplified approximation).

export const DEFAULT_COORDS = { lat: 44.4268, lon: 26.1025 }; // Bucharest fallback

export interface SolarTimes {
  sunriseMin: number; // local minutes since midnight
  sunsetMin: number; // local minutes since midnight
  goldenHourStartMin: number; // ~50 min before sunset
}

function dayOfYear(date: Date): number {
  const start = new Date(date.getFullYear(), 0, 0);
  const diff = date.getTime() - start.getTime();
  return Math.floor(diff / 86400000);
}

/**
 * Computes approximate local sunrise, sunset, and golden-hour start (minutes since midnight).
 * Returns null at polar latitudes during midnight sun / polar night.
 */
export function solarTimes(date: Date, lat: number, lon: number): SolarTimes | null {
  const n = dayOfYear(date);
  const rad = Math.PI / 180;
  const deg = 180 / Math.PI;

  // Fractional year (radians)
  const gamma = ((2 * Math.PI) / 365) * (n - 1);

  // Equation of time (minutes)
  const eqtime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  // Solar declination (radians)
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const latRad = lat * rad;
  const zenith = 90.833 * rad;
  const cosHa = Math.cos(zenith) / (Math.cos(latRad) * Math.cos(decl)) - Math.tan(latRad) * Math.tan(decl);
  if (cosHa < -1 || cosHa > 1) return null;

  const haDeg = Math.acos(cosHa) * deg;
  const tzOffsetMin = -date.getTimezoneOffset(); // east of UTC is positive

  const sunriseMin = Math.round(720 - 4 * (lon + haDeg) - eqtime + tzOffsetMin);
  const sunsetMin = Math.round(720 - 4 * (lon - haDeg) - eqtime + tzOffsetMin);

  const wrap = (m: number) => ((m % 1440) + 1440) % 1440;
  const sr = wrap(sunriseMin);
  const ss = wrap(sunsetMin);
  return {
    sunriseMin: sr,
    sunsetMin: ss,
    goldenHourStartMin: Math.max(0, ss - 50),
  };
}

export function formatHHMM(mins: number): string {
  const m = ((Math.round(mins) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
