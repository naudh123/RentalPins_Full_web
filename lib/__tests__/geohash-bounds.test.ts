import { describe, expect, it } from "vitest";
import {
  geohashPrefixesForBounds,
  geohashPrecisionForZoom,
  gridStepsForPrecision,
  isLikelyResultCapSaturated,
  limitPerPrefixForZoom,
} from "@/lib/geohash-bounds";

describe("geohash-bounds", () => {
  const bounds = { north: 30.8, south: 30.65, east: 76.85, west: 76.7 };

  it("uses finer precision when zoomed in", () => {
    expect(geohashPrecisionForZoom(16)).toBeGreaterThan(geohashPrecisionForZoom(10));
  });

  it("generates a grid of prefixes", () => {
    const prefixes = geohashPrefixesForBounds(bounds, 5, 4);
    expect(prefixes.length).toBeGreaterThanOrEqual(9);
    expect(prefixes.length).toBeLessThanOrEqual(25);
    expect(new Set(prefixes).size).toBe(prefixes.length);
  });

  it("detects likely cap saturation", () => {
    const steps = gridStepsForPrecision(5);
    const limit = limitPerPrefixForZoom(12);
    const cap = (steps + 1) ** 2 * limit;
    expect(isLikelyResultCapSaturated(cap - 1, steps, limit)).toBe(true);
    expect(isLikelyResultCapSaturated(10, steps, limit)).toBe(false);
  });
});
