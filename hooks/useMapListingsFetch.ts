"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ListingCard as ListingCardData } from "@/lib/types/listing";
import { apiUrl } from "@/lib/api";
import { boundsForMap, buildBoundsFetchKey, DEFAULT_MAP_ZOOM } from "@/lib/map-viewport";
import type { MapBounds } from "@/lib/types/saved-search";

interface InitialData {
  listings: ListingCardData[];
  totalInBounds?: number;
  resultsMayBeIncomplete?: boolean;
}

interface Options {
  initial: InitialData;
  onFetched?: (map: google.maps.Map) => void;
}

export function useMapListingsFetch({ initial, onFetched }: Options) {
  const [rawListings, setRawListings] = useState<ListingCardData[]>(initial.listings);
  const [totalInBounds, setTotalInBounds] = useState(
    initial.totalInBounds ?? initial.listings.length
  );
  const [resultsMayBeIncomplete, setResultsMayBeIncomplete] = useState(
    initial.resultsMayBeIncomplete ?? false
  );
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState("");

  const fetchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fetchGenerationRef = useRef(0);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const lastFetchedBoundsRef = useRef<MapBounds | null>(null);
  const lastFetchKeyRef = useRef<string | null>(null);
  const skipNextIdleFetchRef = useRef(false);
  const listingsLengthRef = useRef(initial.listings.length);

  useEffect(() => {
    listingsLengthRef.current = rawListings.length;
  }, [rawListings.length]);

  const fetchBounds = useCallback(
    async (map: google.maps.Map, force = false) => {
      const bounds = boundsForMap(map);
      const fetchKey = buildBoundsFetchKey(bounds);
      const zoom = map.getZoom() ?? DEFAULT_MAP_ZOOM;

      if (!force && fetchKey === lastFetchKeyRef.current) {
        onFetched?.(map);
        return;
      }

      fetchAbortRef.current?.abort();
      const abortController = new AbortController();
      fetchAbortRef.current = abortController;
      const generation = ++fetchGenerationRef.current;
      const isInitialLoad = listingsLengthRef.current === 0;
      if (isInitialLoad) setLoading(true);
      else setRefreshing(true);
      setFetchError("");

      try {
        const params = new URLSearchParams({
          north: String(bounds.north),
          south: String(bounds.south),
          east: String(bounds.east),
          west: String(bounds.west),
          zoom: String(zoom),
        });
        const res = await fetch(`${apiUrl("/api/listings")}?${params}`, {
          signal: abortController.signal,
        });

        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          const hint =
            typeof body.hint === "string"
              ? body.hint
              : typeof body.error === "string"
                ? body.error
                : `Server error (${res.status})`;
          throw new Error(hint);
        }

        const data = await res.json();
        if (generation !== fetchGenerationRef.current) return;
        lastFetchedBoundsRef.current = bounds;
        lastFetchKeyRef.current = fetchKey;
        const nextListings = Array.isArray(data.listings) ? data.listings : [];
        setRawListings(nextListings);
        setTotalInBounds(
          typeof data.totalInBounds === "number" ? data.totalInBounds : nextListings.length
        );
        setResultsMayBeIncomplete(Boolean(data.resultsMayBeIncomplete));
        onFetched?.(map);
      } catch (e) {
        if (abortController.signal.aborted) return;
        if (generation !== fetchGenerationRef.current) return;
        const msg =
          e instanceof Error ? e.message : "Could not load listings for this area";
        setFetchError(msg);
        console.error("Map listings fetch failed:", e);
      } finally {
        if (fetchAbortRef.current === abortController) fetchAbortRef.current = null;
        if (generation === fetchGenerationRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [onFetched]
  );

  const scheduleFetchBounds = useCallback(
    (map: google.maps.Map, force = false) => {
      if (fetchDebounceRef.current) clearTimeout(fetchDebounceRef.current);
      fetchDebounceRef.current = setTimeout(() => {
        void fetchBounds(map, force);
      }, 400);
    },
    [fetchBounds]
  );

  const invalidateFetchCache = useCallback(() => {
    lastFetchedBoundsRef.current = null;
    lastFetchKeyRef.current = null;
  }, []);

  const abortFetch = useCallback(() => {
    fetchAbortRef.current?.abort();
    fetchAbortRef.current = null;
    if (fetchDebounceRef.current) clearTimeout(fetchDebounceRef.current);
  }, []);

  return {
    rawListings,
    setRawListings,
    totalInBounds,
    resultsMayBeIncomplete,
    loading,
    refreshing,
    fetchError,
    setFetchError,
    fetchBounds,
    scheduleFetchBounds,
    invalidateFetchCache,
    abortFetch,
    lastFetchedBoundsRef,
    lastFetchKeyRef,
    skipNextIdleFetchRef,
    listingsLengthRef,
  };
}
