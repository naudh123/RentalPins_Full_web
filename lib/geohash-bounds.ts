import ngeohash from "ngeohash";
import type { MapBounds } from "@/lib/types/saved-search";

/** Geohash precision by map zoom — finer cells when zoomed in. */
export function geohashPrecisionForZoom(zoom: number | null | undefined): number {
  const z = zoom ?? 11;
  if (z >= 16) return 7;
  if (z >= 14) return 6;
  if (z >= 12) return 5;
  if (z >= 10) return 4;
  return 3;
}

/** Grid divisions per axis (inclusive steps → (steps+1)² prefixes). */
export function gridStepsForPrecision(precision: number): number {
  if (precision >= 7) return 7;
  if (precision >= 6) return 6;
  if (precision >= 5) return 5;
  return 4;
}

export function limitPerPrefixForZoom(zoom: number | null | undefined): number {
  const z = zoom ?? 11;
  if (z >= 15) return 60;
  if (z >= 13) return 45;
  return 35;
}

/** Geohash prefixes covering map bounds. */
export function geohashPrefixesForBounds(
  bounds: MapBounds,
  precision = 5,
  gridSteps = 4
): string[] {
  const latStep = (bounds.north - bounds.south) / gridSteps;
  const lngStep = (bounds.east - bounds.west) / gridSteps;
  const prefixes = new Set<string>();
  for (let i = 0; i <= gridSteps; i++) {
    for (let j = 0; j <= gridSteps; j++) {
      const lat = bounds.south + latStep * i;
      const lng = bounds.west + lngStep * j;
      prefixes.add(ngeohash.encode(lat, lng, precision));
    }
  }
  return [...prefixes];
}

export function estimateGeohashResultCap(gridSteps: number, limitPerPrefix: number): number {
  const cells = (gridSteps + 1) ** 2;
  return cells * limitPerPrefix;
}

/** True when raw result count is near the theoretical query cap (dense area). */
export function isLikelyResultCapSaturated(
  rawCount: number,
  gridSteps: number,
  limitPerPrefix: number,
  threshold = 0.82
): boolean {
  const cap = estimateGeohashResultCap(gridSteps, limitPerPrefix);
  return rawCount >= cap * threshold;
}
