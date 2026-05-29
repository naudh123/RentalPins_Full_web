import { NextResponse } from "next/server";
import { parseListingFiltersFromParams } from "@/lib/listing-filters";
import { fetchListingsInBounds } from "@/lib/listings";
import type { MapBounds } from "@/lib/types/listing";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const north = parseFloat(searchParams.get("north") || "");
  const south = parseFloat(searchParams.get("south") || "");
  const east = parseFloat(searchParams.get("east") || "");
  const west = parseFloat(searchParams.get("west") || "");

  if ([north, south, east, west].some((n) => Number.isNaN(n))) {
    return NextResponse.json(
      { error: "north, south, east, west required" },
      { status: 400 }
    );
  }

  // Coordinate-range validation: reject out-of-range or inverted-latitude
  // viewports outright (cheap defense against malformed / abusive requests).
  const inLat = (n: number) => n >= -90 && n <= 90;
  const inLng = (n: number) => n >= -180 && n <= 180;
  if (!inLat(north) || !inLat(south) || !inLng(east) || !inLng(west) || north <= south) {
    return NextResponse.json({ error: "Invalid bounds" }, { status: 400 });
  }

  // Whole-globe / oversized viewport guard. Legitimate map viewports are far
  // smaller than this; a request spanning most of the planet would fan out into
  // a large number of geohash queries, so we refuse it. (west>east is allowed
  // to support antimeridian-crossing viewports.)
  const latSpan = north - south;
  const lngSpan = west <= east ? east - west : 360 - (west - east);
  if (latSpan > 170 && lngSpan > 350) {
    return NextResponse.json({ error: "Viewport too large" }, { status: 400 });
  }

  const bounds: MapBounds = { north, south, east, west };
  const filters = parseListingFiltersFromParams(searchParams);
  const zoomRaw = searchParams.get("zoom");
  const zoom = zoomRaw != null && zoomRaw !== "" ? Number(zoomRaw) : null;
  const mapZoom = zoom != null && Number.isFinite(zoom) ? zoom : null;

  try {
    const { listings, totalInBounds, resultsMayBeIncomplete } =
      await fetchListingsInBounds(bounds, filters, { zoom: mapZoom });
    return NextResponse.json({ listings, totalInBounds, resultsMayBeIncomplete });
  } catch (err) {
    console.error("GET /api/listings error:", err);
    // Don't leak internal error details to clients. Surface a config hint only
    // in non-production to aid local setup.
    const needsAdmin =
      !process.env.FIREBASE_CLIENT_EMAIL || !process.env.FIREBASE_PRIVATE_KEY;
    return NextResponse.json(
      {
        error: "Failed to load listings",
        listings: [],
        hint:
          needsAdmin && process.env.NODE_ENV !== "production"
            ? "Set FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY in .env.local"
            : undefined,
      },
      { status: 503 }
    );
  }
}
