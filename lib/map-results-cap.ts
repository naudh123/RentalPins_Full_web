import {
  geohashPrecisionForZoom,
  gridStepsForPrecision,
  isLikelyResultCapSaturated,
  limitPerPrefixForZoom,
} from "@/lib/geohash-bounds";

export function mapDensityHint(
  totalInBounds: number,
  mapZoom: number,
  resultsMayBeIncomplete?: boolean
): string | null {
  if (resultsMayBeIncomplete) {
    return "Zoom in to discover more listings in this area";
  }
  const precision = geohashPrecisionForZoom(mapZoom);
  const steps = gridStepsForPrecision(precision);
  const limit = limitPerPrefixForZoom(mapZoom);
  if (isLikelyResultCapSaturated(totalInBounds, steps, limit)) {
    return "Many listings here — zoom in for the full picture";
  }
  return null;
}
