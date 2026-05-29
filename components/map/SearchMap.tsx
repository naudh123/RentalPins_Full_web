"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { GoogleMap } from "@react-google-maps/api";
import type { ListingCard as ListingCardData } from "@/lib/types/listing";
import { googleMapsApiKey } from "@/lib/config";
import { useRentalPinsMapsLoader } from "@/lib/google-maps-loader";
import {
  applyListingFilters,
  countActiveFilters,
  DEFAULT_LISTING_FILTERS,
  type ListingFilters,
} from "@/lib/listing-filters";
import {
  boundsForMap,
  boundsFromMap,
  boundsNearlyEqual,
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  nearlyEqualCoord,
} from "@/lib/map-viewport";
import { pointInArea } from "@/lib/map-geometry";
import type { MapAreaShape } from "@/lib/map-area";
import { mapPinLabelTier } from "@/lib/map-zoom-tier";
import { mapDensityHint } from "@/lib/map-results-cap";
import { useMapKeyboardShortcuts } from "@/hooks/useMapKeyboardShortcuts";
import { useMapListingsFetch } from "@/hooks/useMapListingsFetch";
import { useMapSelection } from "@/hooks/useMapSelection";
import { useMobileMapSheetDrag } from "@/hooks/useMobileMapSheet";
import { useSearchUrlSync } from "@/hooks/useSearchUrlSync";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import { SILVER_MAP_OPTIONS } from "@/lib/map-styles";
import {
  loadPersistedMapView,
  scheduleSavePersistedMapView,
  flushPersistedMapView,
  cancelScheduledSavePersistedMapView,
  clearPersistedMapView,
  hasUrlMapViewport,
  hasUrlSearchFilters,
  type PersistedMapView,
} from "@/lib/map-last-view";
import {
  normalizeSearchQueryString,
  parseSearchUrlState,
  searchViewQueryString,
  type SearchUrlState,
} from "@/lib/search-url";
import type { MapBounds } from "@/lib/types/saved-search";
import {
  trackEvent,
  trackListingClick,
  trackListingImpression,
  trackMapViewportChanged,
} from "@/lib/ga4";
import { listingDetailHref } from "@/lib/listing-links";
import MapListingPreview from "@/components/map/MapListingPreview";
import ListingMarkerCluster from "@/components/map/ListingMarkerCluster";
import MapDensityBanner from "@/components/map/MapDensityBanner";
import MapDrawAreaController, { type DrawMode } from "@/components/map/MapDrawAreaController";
import MapDrawAreaTool from "@/components/map/MapDrawAreaTool";
import MapKeyboardHelp from "@/components/map/MapKeyboardHelp";
import MapMobileViewSwitcher, { type MapMobileView } from "@/components/map/MapMobileViewSwitcher";
import MapResultsList from "@/components/map/MapResultsList";
import MapLocationSearch from "@/components/map/MapLocationSearch";
import AiSearchBar from "@/components/map/AiSearchBar";
import SearchFilters from "@/components/map/SearchFilters";
import { parseSearchQuery } from "@/lib/ai-search";
import { geocoderResultToSearchResult } from "@/lib/map-place-search";
import CopySearchLinkButton from "@/components/map/CopySearchLinkButton";
import SaveSearchButton from "@/components/map/SaveSearchButton";
import MapListingCardSkeleton from "@/components/map/MapListingCardSkeleton";
import type { PlaceSearchResult } from "@/lib/map-place-search";

const DEFAULT_CENTER = DEFAULT_MAP_CENTER;
const DEFAULT_ZOOM = DEFAULT_MAP_ZOOM;
const MAP_SEARCH_INPUT_ID = "map-location-search-input";
const PANEL_WIDTH_MIN = 320;
const PANEL_WIDTH_MAX = 560;
const PANEL_WIDTH_DEFAULT = 400;
const PANEL_WIDTH_STORAGE_KEY = "rp_map_panel_width";

const mapContainerStyle = { width: "100%", height: "100%" };

interface Props {
  initialListings?: ListingCardData[];
  initialTotalInBounds?: number;
  initialResultsMayBeIncomplete?: boolean;
}

export default function SearchMap({
  initialListings = [],
  initialTotalInBounds,
  initialResultsMayBeIncomplete = false,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const urlState = useMemo(
    () => parseSearchUrlState(searchParams),
    [searchParams]
  );
  const urlHasViewport = useMemo(
    () => hasUrlMapViewport(searchParams),
    [searchParams]
  );

  const [filters, setFilters] = useState<ListingFilters>(urlState.filters);
  const [mobileView, setMobileView] = useState<MapMobileView>("peek");
  const [panelWidth, setPanelWidth] = useState(PANEL_WIDTH_DEFAULT);
  const panelResizeRef = useRef<{ startX: number; startW: number } | null>(null);
  const panelWidthRef = useRef(panelWidth);
  panelWidthRef.current = panelWidth;
  const [drawnShape, setDrawnShape] = useState<MapAreaShape | null>(urlState.drawnArea);
  const [drawMode, setDrawMode] = useState<DrawMode | null>(null);
  /** Sidebar / save-search only — do not pass to GoogleMap (avoids pan lock). */
  const [mapZoom, setMapZoom] = useState(urlState.zoom ?? DEFAULT_ZOOM);
  const pinLabelTier = useMemo(() => mapPinLabelTier(mapZoom), [mapZoom]);
  const [mapCenter, setMapCenter] = useState<{ lat: number; lng: number }>(() => ({
    lat: urlState.centerLat ?? DEFAULT_CENTER.lat,
    lng: urlState.centerLng ?? DEFAULT_CENTER.lng,
  }));
  const [mapBounds, setMapBounds] = useState<MapBounds | null>(urlState.bounds);
  const [placeQuery, setPlaceQuery] = useState(urlState.placeQuery ?? "");
  const mapRef = useRef<google.maps.Map | null>(null);
  const mapRegionRef = useRef<HTMLDivElement | null>(null);
  const [mapInstance, setMapInstance] = useState<google.maps.Map | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const sheetHandleRef = useRef<HTMLButtonElement | null>(null);
  const resultsPanelRef = useRef<HTMLElement | null>(null);
  const sheetLastTriggerRef = useRef<HTMLElement | null>(null);
  const wasMobileSheetOpenRef = useRef(false);
  const lastExternalViewKeyRef = useRef<string | null>(null);
  const restoredViewTrackedRef = useRef(false);
  const lastViewportEventKeyRef = useRef<string | null>(null);
  const impressedIdsRef = useRef<Set<string>>(new Set());
  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  const placeQueryRef = useRef(placeQuery);
  placeQueryRef.current = placeQuery;
  const selectedIdRef = useRef<string | null>(urlState.selectedId);
  const drawnShapeRef = useRef<MapAreaShape | null>(urlState.drawnArea);
  drawnShapeRef.current = drawnShape;
  const skipMapSyncRef = useRef(false);
  const lastUrlViewportKeyRef = useRef<string | null>(null);

  const syncViewFromMap = useCallback((map: google.maps.Map) => {
    const c = map.getCenter();
    const zoom = map.getZoom() ?? DEFAULT_ZOOM;
    const coordEps = 1e-5;
    if (c) {
      const lat = c.lat();
      const lng = c.lng();
      setMapCenter((prev) =>
        Math.abs(prev.lat - lat) < coordEps && Math.abs(prev.lng - lng) < coordEps
          ? prev
          : { lat, lng }
      );
    }
    setMapZoom((prev) => (Math.abs(prev - zoom) < 0.01 ? prev : zoom));
    const bounds = boundsFromMap(map);
    if (bounds) {
      setMapBounds((prev) =>
        prev &&
        Math.abs(prev.north - bounds.north) < coordEps &&
        Math.abs(prev.south - bounds.south) < coordEps &&
        Math.abs(prev.east - bounds.east) < coordEps &&
        Math.abs(prev.west - bounds.west) < coordEps
          ? prev
          : bounds
      );
    }
    if (c) {
      scheduleSavePersistedMapView({
        centerLat: c.lat(),
        centerLng: c.lng(),
        zoom,
        bounds: bounds ?? undefined,
        selectedId: selectedIdRef.current,
        placeQuery: placeQueryRef.current.trim() || null,
        category: filtersRef.current.category,
        sort: filtersRef.current.sort,
        priceMin: filtersRef.current.priceMin,
        priceMax: filtersRef.current.priceMax,
      });
    }
  }, []);

  const { scheduleUrlSync, syncUrlNow, cancelUrlSync, lastSyncedQueryRef, setLastSyncedQuery } =
    useSearchUrlSync({
      mapRef,
      view: { mapCenter, mapZoom, mapBounds },
      refs: { filtersRef, placeQueryRef, selectedIdRef, drawnShapeRef },
    });

  const onFetchedRef = useRef<(map: google.maps.Map) => void>(() => {});
  onFetchedRef.current = (map) => {
    syncViewFromMap(map);
  };

  const {
    rawListings,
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
  } = useMapListingsFetch({
    initial: {
      listings: initialListings,
      totalInBounds: initialTotalInBounds,
      resultsMayBeIncomplete: initialResultsMayBeIncomplete,
    },
    onFetched: (map) => onFetchedRef.current(map),
  });

  const filteredListings = useMemo(
    () => applyListingFilters(rawListings, filters),
    [rawListings, filters]
  );

  const listings = useMemo(() => {
    if (!drawnShape) return filteredListings;
    return filteredListings.filter((l) => pointInArea(l.lat, l.lng, drawnShape));
  }, [drawnShape, filteredListings]);

  const setMobileViewTracked = useCallback((view: MapMobileView, method?: string) => {
    setMobileView(view);
    trackEvent("map_mobile_view_changed", { view, method: method ?? "control" });
  }, []);

  const openMobileSheet = useCallback(
    (method: "cta_button" | "drag_handle" | "selected_from_url" | "pin_selected") => {
      setMobileViewTracked("list", method);
    },
    [setMobileViewTracked]
  );

  const buildPersistedView = useCallback((map: google.maps.Map): PersistedMapView | null => {
    const c = map.getCenter();
    if (!c) return null;
    const bounds = boundsFromMap(map);
    return {
      centerLat: c.lat(),
      centerLng: c.lng(),
      zoom: map.getZoom() ?? DEFAULT_ZOOM,
      bounds: bounds ?? undefined,
      selectedId: selectedIdRef.current,
      placeQuery: placeQueryRef.current.trim() || null,
      category: filtersRef.current.category,
      sort: filtersRef.current.sort,
      priceMin: filtersRef.current.priceMin,
      priceMax: filtersRef.current.priceMax,
    };
  }, []);

  const {
    selectedId,
    setSelectedId,
    highlightedId,
    selected,
    highlightListing,
    focusListing,
    clearSelection,
  } = useMapSelection({
    mapRef,
    listRef,
    listings,
    loading,
    initialSelectedId: urlState.selectedId,
    selectedIdRef,
    buildPersistedView,
    scheduleUrlSync,
    onPinSelectedMobile: () => openMobileSheet("pin_selected"),
    onInitialSelectedFromUrl: () => openMobileSheet("selected_from_url"),
    skipMapSyncRef,
  });

  const initialMapViewRef = useRef({
    center: {
      lat: urlState.centerLat ?? DEFAULT_CENTER.lat,
      lng: urlState.centerLng ?? DEFAULT_CENTER.lng,
    },
    zoom: urlState.zoom ?? DEFAULT_ZOOM,
  });
  const restoredFromStorageRef = useRef(false);

  const { isLoaded } = useRentalPinsMapsLoader();

  const hiddenByFiltersCount = Math.max(
    0,
    (drawnShape ? filteredListings.length : totalInBounds) - listings.length
  );
  const activeFilterCount = countActiveFilters(filters);
  const showListSkeletons = loading && listings.length === 0;
  const mapPinStatusText = useMemo(() => {
    if (loading) return "Loading map pins.";
    if (!listings.length) return "No listing pins in the current map area.";
    if (selected) return `Map pin selected: ${selected.title}.`;
    return `${listings.length} listing pins on map. Use arrow keys to browse.`;
  }, [listings.length, loading, selected]);
  const liveStatusText = useMemo(() => {
    if (loading) return "Loading map results.";
    if (fetchError) return `Could not load listings. ${fetchError}. Use retry to try again.`;
    const base =
      listings.length === 1
        ? "1 listing shown on map."
        : `${listings.length} listings shown on map.`;
    if (selected) {
      return `${base} Selected listing: ${selected.title}.`;
    }
    return base;
  }, [fetchError, listings.length, loading, selected]);
  const canResetView = useMemo(() => {
    const filtersChanged =
      filters.category !== DEFAULT_LISTING_FILTERS.category ||
      filters.sort !== DEFAULT_LISTING_FILTERS.sort ||
      filters.priceMin != null ||
      filters.priceMax != null;
    const queryChanged = placeQuery.trim().length > 0;
    const viewportChanged =
      !nearlyEqualCoord(mapCenter.lat, DEFAULT_CENTER.lat) ||
      !nearlyEqualCoord(mapCenter.lng, DEFAULT_CENTER.lng) ||
      mapZoom !== DEFAULT_ZOOM;
    return filtersChanged || queryChanged || viewportChanged || drawnShape != null;
  }, [filters, mapCenter.lat, mapCenter.lng, mapZoom, placeQuery, drawnShape]);

  const closeMobileSheet = useCallback(
    (method: "cta_button" | "drag_handle" | "escape_key") => {
      setMobileViewTracked("map", method);
    },
    [setMobileViewTracked]
  );

  const urlViewMatchesMap = useCallback((map: google.maps.Map, state: SearchUrlState) => {
    const bounds = boundsFromMap(map);
    if (state.bounds && bounds && boundsNearlyEqual(bounds, state.bounds, 0.002)) {
      return true;
    }
    const c = map.getCenter();
    const zoom = map.getZoom();
    if (
      c &&
      state.centerLat != null &&
      state.centerLng != null &&
      nearlyEqualCoord(c.lat(), state.centerLat, 0.002) &&
      nearlyEqualCoord(c.lng(), state.centerLng, 0.002) &&
      (state.zoom == null || zoom == null || Math.abs(zoom - state.zoom) < 1)
    ) {
      return true;
    }
    return false;
  }, []);

  const applyMapFromUrlState = useCallback(
    (state: SearchUrlState) => {
      const map = mapRef.current;
      if (!map || urlViewMatchesMap(map, state)) return;

      skipMapSyncRef.current = true;
      skipNextIdleFetchRef.current = true;
      if (state.bounds) {
        const b = new google.maps.LatLngBounds(
          { lat: state.bounds.south, lng: state.bounds.west },
          { lat: state.bounds.north, lng: state.bounds.east }
        );
        map.fitBounds(b);
      } else if (state.centerLat != null && state.centerLng != null) {
        map.panTo({ lat: state.centerLat, lng: state.centerLng });
        if (state.zoom != null) map.setZoom(state.zoom);
      }
      invalidateFetchCache();
    },
    [invalidateFetchCache, urlViewMatchesMap]
  );

  const fitAllListings = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const coords = listings.filter(
      (l) => Number.isFinite(l.lat) && Number.isFinite(l.lng)
    );
    if (coords.length < 2) return;
    const bounds = new google.maps.LatLngBounds();
    for (const l of coords) bounds.extend({ lat: l.lat, lng: l.lng });
    // Let idle sync the URL so the fitted viewport is shareable. (Skip flags are
    // intentionally not set here.)
    map.fitBounds(bounds, { top: 100, bottom: 160, left: 56, right: 56 });
    trackEvent("map_fit_all_results_clicked", { count: coords.length });
  }, [listings]);

  const densityHint = useMemo(
    () => mapDensityHint(totalInBounds, mapZoom, resultsMayBeIncomplete),
    [totalInBounds, mapZoom, resultsMayBeIncomplete]
  );

  const zoomInForMore = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const z = map.getZoom() ?? DEFAULT_ZOOM;
    // Let the idle handler run normally so the finer geohash tier is refetched
    // and the URL/zoom is synced — the whole point of "zoom in for more".
    map.setZoom(Math.min(z + 1, 20));
    trackEvent("map_density_zoom_in_clicked");
  }, []);

  const handleFiltersChange = useCallback(
    (next: ListingFilters) => {
      const hadSelection = Boolean(selectedIdRef.current);
      if (hadSelection) {
        setSelectedId(null);
        selectedIdRef.current = null;
        trackEvent("map_selection_cleared", { reason: "filters_changed" });
      }
      setFilters(next);
      filtersRef.current = next;
      if (hadSelection) syncUrlNow(next);
      else scheduleUrlSync(next);
    },
    [scheduleUrlSync, syncUrlNow]
  );

  const clearFiltersOnly = useCallback(() => {
    if (activeFilterCount === 0) return;
    handleFiltersChange(DEFAULT_LISTING_FILTERS);
    trackEvent("map_filters_cleared", { source: "empty_state" });
  }, [activeFilterCount, handleFiltersChange]);

  const handleDrawnShapeChange = useCallback(
    (shape: MapAreaShape | null) => {
      setDrawnShape(shape);
      drawnShapeRef.current = shape;
      scheduleUrlSync();
    },
    [scheduleUrlSync]
  );

  const handleClusterZoom = useCallback(() => {
    skipNextIdleFetchRef.current = true;
  }, [skipNextIdleFetchRef]);

  const flyToPlace = useCallback(
    (result: PlaceSearchResult) => {
      const map = mapRef.current;
      if (!map) return;

      setPlaceQuery(result.label);
      placeQueryRef.current = result.label;
      setSelectedId(null);
      selectedIdRef.current = null;
      invalidateFetchCache();
      skipMapSyncRef.current = true;
      skipNextIdleFetchRef.current = true;

      if (result.bounds) {
        const b = new google.maps.LatLngBounds(
          { lat: result.bounds.south, lng: result.bounds.west },
          { lat: result.bounds.north, lng: result.bounds.east }
        );
        map.fitBounds(b, 56);
      } else {
        map.panTo({ lat: result.lat, lng: result.lng });
        if (result.zoom != null) map.setZoom(result.zoom);
      }

      syncViewFromMap(map);
      scheduleFetchBounds(map, true);
      scheduleUrlSync();
    },
    [invalidateFetchCache, scheduleFetchBounds, syncViewFromMap, scheduleUrlSync]
  );

  const clearLocationSearch = useCallback(() => {
    const map = mapRef.current;
    setPlaceQuery("");
    placeQueryRef.current = "";
    setSelectedId(null);
    selectedIdRef.current = null;
    trackEvent("map_location_search_cleared");
    if (!map) {
      syncUrlNow();
      return;
    }
    syncViewFromMap(map);
    const nextView = buildPersistedView(map);
    if (nextView) flushPersistedMapView(nextView);
    scheduleFetchBounds(map, true);
    syncUrlNow();
  }, [buildPersistedView, scheduleFetchBounds, syncUrlNow, syncViewFromMap]);

  const useCurrentLocation = useCallback(
    (result: PlaceSearchResult) => {
      flyToPlace(result);
      trackEvent("map_use_current_location_applied", {
        has_bounds: Boolean(result.bounds),
      });
    },
    [flyToPlace]
  );

  const handleAiSearch = useCallback(
    async (query: string) => {
      try {
        const parsed = await parseSearchQuery(query);
        handleFiltersChange(parsed.filters);
        trackEvent("ai_search_applied", {
          category: parsed.filters.category,
          has_place: Boolean(parsed.placeText),
        });
        if (
          parsed.placeText &&
          typeof google !== "undefined" &&
          google.maps?.Geocoder
        ) {
          const geocoder = new google.maps.Geocoder();
          geocoder.geocode({ address: parsed.placeText }, (results, status) => {
            if (status === "OK" && results && results[0]) {
              const r = geocoderResultToSearchResult(results[0]);
              if (r) flyToPlace(r);
            }
          });
        }
      } catch (err) {
        trackEvent("ai_search_failed", {});
        console.error("AI search failed", err);
      }
    },
    [handleFiltersChange, flyToPlace]
  );

  const resetMapView = useCallback(() => {
    clearPersistedMapView();
    const map = mapRef.current;
    if (!map) return;
    restoredFromStorageRef.current = true;
    setFilters(DEFAULT_LISTING_FILTERS);
    filtersRef.current = DEFAULT_LISTING_FILTERS;
    setPlaceQuery("");
    placeQueryRef.current = "";
    setSelectedId(null);
    selectedIdRef.current = null;
    setDrawnShape(null);
    drawnShapeRef.current = null;
    setDrawMode(null);
    setMapBounds(null);
    skipMapSyncRef.current = true;
    skipNextIdleFetchRef.current = true;
    map.panTo(DEFAULT_CENTER);
    map.setZoom(DEFAULT_ZOOM);
    invalidateFetchCache();
    trackEvent("map_view_reset_clicked");
    scheduleFetchBounds(map, true);
    syncUrlNow(DEFAULT_LISTING_FILTERS);
  }, [invalidateFetchCache, scheduleFetchBounds, syncUrlNow]);

  const handleMapIdle = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    syncViewFromMap(map);

    const bounds = boundsForMap(map);
    const viewportKey = [
      bounds.north.toFixed(3),
      bounds.south.toFixed(3),
      bounds.east.toFixed(3),
      bounds.west.toFixed(3),
      (map.getZoom() ?? DEFAULT_ZOOM).toFixed(0),
    ].join("|");

    if (skipMapSyncRef.current) {
      skipMapSyncRef.current = false;
      lastUrlViewportKeyRef.current = viewportKey;
      if (skipNextIdleFetchRef.current) skipNextIdleFetchRef.current = false;
      return;
    }

    if (viewportKey !== lastUrlViewportKeyRef.current) {
      lastUrlViewportKeyRef.current = viewportKey;
      scheduleUrlSync();
      if (viewportKey !== lastViewportEventKeyRef.current) {
        lastViewportEventKeyRef.current = viewportKey;
        trackMapViewportChanged({
          ...bounds,
          zoom: map.getZoom() ?? DEFAULT_ZOOM,
        });
      }
    }

    const skipFetch =
      skipNextIdleFetchRef.current &&
      lastFetchedBoundsRef.current &&
      boundsNearlyEqual(bounds, lastFetchedBoundsRef.current);
    if (skipNextIdleFetchRef.current) skipNextIdleFetchRef.current = false;
    if (
      skipFetch ||
      (lastFetchedBoundsRef.current &&
        boundsNearlyEqual(bounds, lastFetchedBoundsRef.current))
    ) {
      return;
    }
    scheduleFetchBounds(map);
  }, [scheduleFetchBounds, syncViewFromMap, scheduleUrlSync]);

  useEffect(() => {
    const current = normalizeSearchQueryString(searchParams.toString());

    if (lastSyncedQueryRef.current === null) {
      setLastSyncedQuery(current);
      lastExternalViewKeyRef.current = searchViewQueryString(urlState);
      return;
    }

    if (current === lastSyncedQueryRef.current) return;

    // External URL change (browser back/forward, router.push from a saved
    // search, etc.). Drop any pending debounced viewport sync so it can't fire
    // afterward and replaceState back to the stale map viewport.
    cancelUrlSync();

    const viewKey = searchViewQueryString(urlState);
    const viewportChanged = viewKey !== lastExternalViewKeyRef.current;

    setLastSyncedQuery(current);
    setFilters(urlState.filters);
    filtersRef.current = urlState.filters;
    setPlaceQuery(urlState.placeQuery ?? "");
    placeQueryRef.current = urlState.placeQuery ?? "";
    setSelectedId(urlState.selectedId);
    selectedIdRef.current = urlState.selectedId;
    setDrawnShape(urlState.drawnArea);
    drawnShapeRef.current = urlState.drawnArea;

    if (!viewportChanged) return;

    lastExternalViewKeyRef.current = viewKey;
    setFetchError("");
    if (urlState.centerLat != null && urlState.centerLng != null) {
      setMapCenter({ lat: urlState.centerLat, lng: urlState.centerLng });
    }
    if (urlState.zoom != null) setMapZoom(urlState.zoom);
    if (urlState.bounds) setMapBounds(urlState.bounds);

    if (mapRef.current) {
      applyMapFromUrlState(urlState);
      scheduleFetchBounds(mapRef.current, true);
    }
  }, [
    searchParams,
    urlState,
    applyMapFromUrlState,
    scheduleFetchBounds,
    setLastSyncedQuery,
    lastSyncedQueryRef,
    cancelUrlSync,
  ]);

  useEffect(() => {
    if (restoredViewTrackedRef.current) return;
    if (!urlHasViewport && !urlState.placeQuery?.trim()) return;
    restoredViewTrackedRef.current = true;
    trackEvent("map_search_view_restored", {
      has_place: urlState.placeQuery?.trim() ? "yes" : "no",
      has_bounds: urlState.bounds ? "yes" : "no",
    });
  }, [urlHasViewport, urlState.bounds, urlState.placeQuery]);

  useEffect(() => {
    if (
      restoredFromStorageRef.current ||
      urlHasViewport ||
      hasUrlSearchFilters(searchParams)
    ) {
      return;
    }
    const persisted = loadPersistedMapView();
    if (!persisted) return;

    restoredFromStorageRef.current = true;
    const nextFilters = { ...filtersRef.current };
    let filtersChanged = false;
    if (persisted.category && persisted.category !== nextFilters.category) {
      nextFilters.category = persisted.category;
      filtersChanged = true;
    }
    if (persisted.sort && persisted.sort !== nextFilters.sort) {
      nextFilters.sort = persisted.sort as ListingFilters["sort"];
      filtersChanged = true;
    }
    if (persisted.priceMin != null && persisted.priceMin !== nextFilters.priceMin) {
      nextFilters.priceMin = persisted.priceMin;
      filtersChanged = true;
    }
    if (persisted.priceMax != null && persisted.priceMax !== nextFilters.priceMax) {
      nextFilters.priceMax = persisted.priceMax;
      filtersChanged = true;
    }
    if (filtersChanged) {
      setFilters(nextFilters);
      filtersRef.current = nextFilters;
    }
    if (persisted.placeQuery) {
      setPlaceQuery(persisted.placeQuery);
      placeQueryRef.current = persisted.placeQuery;
    }
    if (!urlState.selectedId && persisted.selectedId) {
      setSelectedId(persisted.selectedId);
      selectedIdRef.current = persisted.selectedId;
    }
  }, [urlHasViewport, searchParams, urlState.selectedId]);

  useEffect(() => {
    return () => {
      abortFetch();
      cancelUrlSync();
      const map = mapRef.current;
      const view = map ? buildPersistedView(map) : null;
      if (view) flushPersistedMapView(view);
      else cancelScheduledSavePersistedMapView();
    };
  }, [abortFetch, buildPersistedView, cancelUrlSync]);

  useEffect(() => {
    const wasOpen = wasMobileSheetOpenRef.current;
    wasMobileSheetOpenRef.current = mobileView === "list";
    if (mobileView === "list" || !wasOpen) return;
    const isDesktop = window.matchMedia("(min-width: 768px)").matches;
    if (isDesktop) return;
    const target = sheetLastTriggerRef.current;
    target?.focus();
  }, [mobileView]);

  useEffect(() => {
    // Fire impressions for top visible list items once per session.
    for (const listing of listings.slice(0, 20)) {
      if (impressedIdsRef.current.has(listing.id)) continue;
      impressedIdsRef.current.add(listing.id);
      trackListingImpression(listing.id, "map");
    }
  }, [listings]);

  const openListingFromKeyboard = useCallback(
    (listingId: string) => {
      const p = new URLSearchParams(searchParams.toString());
      p.set("selected", listingId);
      const qs = p.toString();
      const returnPath = `${pathname}${qs ? `?${qs}` : ""}`;
      trackListingClick(listingId, "map");
      router.push(listingDetailHref(listingId, returnPath));
    },
    [pathname, router, searchParams]
  );

  useMapKeyboardShortcuts({
    listings,
    selectedId,
    mapSearchInputId: MAP_SEARCH_INPUT_ID,
    mapRegionRef,
    onClearSelection: clearSelection,
    onNavigateListing: (l) => focusListing(l, "keyboard"),
    onOpenListing: openListingFromKeyboard,
    loading,
  });

  useMobileMapSheetDrag({
    panelRef: resultsPanelRef,
    handleRef: sheetHandleRef,
    open: mobileView === "list",
    onOpen: (method) => openMobileSheet(method),
    onClose: () => setMobileViewTracked("peek", "drag_handle"),
  });

  useFocusTrap({
    active: mobileView === "list",
    containerRef: resultsPanelRef,
    initialFocusRef: sheetHandleRef,
    onEscape: () => setMobileViewTracked("map", "escape_key"),
  });

  useEffect(() => {
    try {
      const stored = Number(window.localStorage.getItem(PANEL_WIDTH_STORAGE_KEY));
      if (Number.isFinite(stored) && stored > 0) {
        setPanelWidth(Math.min(PANEL_WIDTH_MAX, Math.max(PANEL_WIDTH_MIN, stored)));
      }
    } catch {
      // Ignore storage errors (private mode, etc.).
    }
  }, []);

  useEffect(() => {
    function onMouseMove(e: MouseEvent) {
      const drag = panelResizeRef.current;
      if (!drag) return;
      const delta = drag.startX - e.clientX;
      const next = Math.min(PANEL_WIDTH_MAX, Math.max(PANEL_WIDTH_MIN, drag.startW + delta));
      setPanelWidth(next);
    }
    function onMouseUp() {
      if (!panelResizeRef.current) return;
      panelResizeRef.current = null;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      try {
        window.localStorage.setItem(
          PANEL_WIDTH_STORAGE_KEY,
          String(Math.round(panelWidthRef.current))
        );
      } catch {
        // Ignore storage errors.
      }
    }
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, []);

  const startPanelResize = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    panelResizeRef.current = { startX: e.clientX, startW: panelWidth };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }, [panelWidth]);

  if (!googleMapsApiKey) {
    return (
      <div className="flex h-[60vh] items-center justify-center rounded-xl border border-[var(--border)] p-6 text-center text-[var(--muted)]">
        Set <code className="text-[var(--accent)]">NEXT_PUBLIC_GOOGLE_MAPS_API_KEY</code> in
        .env.local to enable the map.
      </div>
    );
  }

  if (!isLoaded) {
    return (
      <div className="flex h-[60vh] items-center justify-center text-[var(--muted)]">
        Loading map…
      </div>
    );
  }

  return (
    <div className="relative flex rp-map-layout flex-col md:flex-row">
      <div
        ref={mapRegionRef}
        tabIndex={0}
        role="application"
        aria-label="Interactive rental map"
        aria-describedby="map-keyboard-help"
        className={`relative min-h-[60vh] flex-1 overflow-hidden border-[var(--border)] bg-[#f5f5f5] outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-orange)] focus-visible:ring-offset-2 md:min-h-0 md:border-r ${
          mobileView === "list" ? "max-md:hidden" : ""
        }`}
      >
        <p id="map-keyboard-help" className="sr-only">
          Press M to focus the map. Use arrow keys to browse listing pins, Enter to open the
          selected listing, and Escape to clear selection.
        </p>
        <span className="sr-only" aria-live="polite" aria-atomic="true">
          {mapPinStatusText}
        </span>
        <GoogleMap
          mapContainerStyle={mapContainerStyle}
          center={initialMapViewRef.current.center}
          zoom={initialMapViewRef.current.zoom}
          options={SILVER_MAP_OPTIONS}
          onLoad={(map) => {
            mapRef.current = map;
            setMapInstance(map);
            invalidateFetchCache();
            if (urlState.bounds) {
              const b = new google.maps.LatLngBounds(
                { lat: urlState.bounds.south, lng: urlState.bounds.west },
                { lat: urlState.bounds.north, lng: urlState.bounds.east }
              );
              map.fitBounds(b);
            } else if (urlState.centerLat != null && urlState.centerLng != null) {
              map.panTo({ lat: urlState.centerLat, lng: urlState.centerLng });
              if (urlState.zoom != null) map.setZoom(urlState.zoom);
            } else if (!urlHasViewport) {
              const persisted = loadPersistedMapView();
              if (persisted) {
                restoredFromStorageRef.current = true;
                if (persisted.bounds) {
                  const b = new google.maps.LatLngBounds(
                    { lat: persisted.bounds.south, lng: persisted.bounds.west },
                    { lat: persisted.bounds.north, lng: persisted.bounds.east }
                  );
                  map.fitBounds(b);
                } else {
                  map.panTo({ lat: persisted.centerLat, lng: persisted.centerLng });
                  map.setZoom(persisted.zoom);
                }
              }
            }
            syncViewFromMap(map);
            scheduleFetchBounds(map, true);
          }}
          onIdle={handleMapIdle}
          onClick={() => {
            if (!drawMode) clearSelection();
          }}
        />

        <MapDrawAreaController
          map={mapInstance}
          drawMode={drawMode}
          shape={drawnShape}
          onShapeChange={handleDrawnShapeChange}
          onDrawComplete={() => setDrawMode(null)}
        />

        <MapDrawAreaTool
          drawMode={drawMode}
          hasArea={Boolean(drawnShape)}
          filteredCount={listings.length}
          onStartDraw={(mode) => setDrawMode(mode)}
          onClearArea={() => {
            handleDrawnShapeChange(null);
            setDrawMode(null);
          }}
        />

        <ListingMarkerCluster
          map={mapInstance}
          listings={listings}
          selectedId={selectedId}
          highlightedId={highlightedId}
          labelTier={pinLabelTier}
          onClusterZoom={handleClusterZoom}
          onSelect={(listing) => focusListing(listing, "pin")}
        />

        {densityHint && (
          <MapDensityBanner message={densityHint} onZoomIn={zoomInForMore} />
        )}

        {listings.length > 0 && (
          <div
            className="pointer-events-none absolute bottom-20 left-3 z-10 rounded-full border border-[var(--border)] bg-[var(--surface)]/95 px-3 py-1.5 text-xs font-medium text-[var(--brand-navy)] shadow-sm md:bottom-4"
            aria-live="polite"
          >
            {hiddenByFiltersCount > 0
              ? `${listings.length} shown · ${totalInBounds} in area`
              : listings.length === 1
                ? "1 listing"
                : `${listings.length} listings`}
          </div>
        )}

        <MapKeyboardHelp />

        <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex flex-col items-center gap-2 px-3 md:px-4">
          <MapLocationSearch
            inputId={MAP_SEARCH_INPUT_ID}
            initialQuery={placeQuery}
            onPlaceResult={flyToPlace}
            onClear={clearLocationSearch}
            onUseCurrentLocation={useCurrentLocation}
            disabled={loading}
          />
          <AiSearchBar onSearch={handleAiSearch} disabled={loading} />
        </div>

        {loading && !fetchError && (
          <div className="pointer-events-none absolute left-3 top-[4.25rem] rp-glass rounded-full px-3 py-1.5 text-xs text-[var(--muted)] md:top-[4.5rem]">
            <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--brand-orange)]" />{" "}
            Updating…
          </div>
        )}

        {fetchError && (
          <div className="absolute left-3 right-3 top-[4.25rem] z-20 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 shadow-sm md:left-3 md:right-auto md:max-w-md md:top-[4.5rem]">
            <p className="font-medium">Could not load listings</p>
            <p className="mt-0.5 opacity-90">{fetchError}</p>
            <button
              type="button"
              className="mt-2 font-semibold text-[var(--brand-navy)] underline"
              onClick={() => {
                if (loading) return;
                trackEvent("map_fetch_retry_clicked");
                if (mapRef.current) void fetchBounds(mapRef.current, true);
              }}
              disabled={loading}
              aria-busy={loading}
            >
              {loading ? "Retrying..." : "Retry"}
            </button>
          </div>
        )}

        {selected && (
          <MapListingPreview
            listing={selected}
            onClose={() => {
              trackEvent("map_listing_preview_closed", { listing_id: selected.id });
              clearSelection();
            }}
          />
        )}

        <MapMobileViewSwitcher
          view={mobileView}
          listingCount={listings.length}
          onChange={setMobileViewTracked}
        />
      </div>

      <aside
        id="map-results-panel"
        ref={resultsPanelRef}
        tabIndex={-1}
        className={`rp-map-results-panel fixed inset-x-0 bottom-0 z-30 flex flex-col border-t border-[var(--border)] bg-[var(--bg)] pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_rgba(0,0,0,0.08)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none md:static md:max-h-none md:shrink-0 md:translate-y-0 md:border-l md:border-t-0 md:pb-0 md:shadow-none ${
          mobileView === "map"
            ? "pointer-events-none translate-y-full"
            : mobileView === "list"
              ? "max-h-[min(92dvh,100%)] translate-y-0"
              : "max-h-[82vh] translate-y-[calc(100%-4.25rem)]"
        }`}
        style={{ ["--map-panel-width" as string]: `${panelWidth}px` }}
        role={mobileView === "list" ? "dialog" : undefined}
        aria-modal={mobileView === "list" ? true : undefined}
        aria-label="Map results"
      >
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize results panel"
          className="absolute left-0 top-0 z-40 hidden h-full w-1.5 cursor-col-resize touch-none bg-transparent hover:bg-[var(--brand-orange)]/30 md:block"
          onMouseDown={startPanelResize}
        />
        <button
          type="button"
          ref={sheetHandleRef}
          className="mx-auto mt-2 min-h-8 w-16 rounded-full bg-[var(--border)] md:hidden"
          aria-label={mobileView === "list" ? "Collapse listings panel" : "Expand listings panel"}
          onClick={(e) => {
            sheetLastTriggerRef.current = e.currentTarget;
            if (mobileView === "list") setMobileViewTracked("peek", "drag_handle");
            else setMobileViewTracked("list", "drag_handle");
          }}
          aria-expanded={mobileView === "list"}
          aria-controls="map-results-list"
        />
        <div className="h-1 shrink-0 bg-gradient-to-r from-[var(--brand-navy)] via-[var(--brand-orange)] to-[var(--brand-navy)] md:rounded-tl-none" />
        <SearchFilters
          filters={filters}
          onChange={handleFiltersChange}
          resultCount={listings.length}
          totalCount={totalInBounds}
          loading={loading}
          saveSearchSlot={
            <div className="flex items-center gap-1">
              <button
                type="button"
                className="rp-btn rp-btn-ghost !px-2.5 text-xs"
                onClick={fitAllListings}
                title="Zoom map to show all current results"
                disabled={loading || listings.length < 2}
              >
                Fit all
              </button>
              <button
                type="button"
                className="rp-btn rp-btn-ghost !px-2.5 text-xs"
                onClick={resetMapView}
                title="Reset map to default view"
                disabled={!canResetView}
              >
                Reset view
              </button>
              <CopySearchLinkButton disabled={loading} />
              <SaveSearchButton
                filters={filters}
                bounds={mapBounds}
                centerLat={mapCenter.lat}
                centerLng={mapCenter.lng}
                zoom={mapZoom}
                placeQuery={placeQuery}
                drawnArea={drawnShape}
                disabled={loading}
              />
            </div>
          }
        />
        <div className="border-b border-[var(--border-subtle)] px-3 py-1.5 text-[10px] text-[var(--muted)]">
          <span className="hidden md:inline">
            Tip: press / for search, M to focus map, Arrow Up/Down to browse pins, Enter to open
            selected, Esc to clear selection.
          </span>
          <span className="md:hidden">
            Tip: tap a card to preview on the map, tap again to open details.
          </span>
        </div>
        <span className="sr-only" aria-live="polite">
          {liveStatusText}
        </span>
        {refreshing && (
          <div
            className="h-0.5 shrink-0 overflow-hidden bg-[var(--border-subtle)]"
            role="progressbar"
            aria-label="Refreshing listings"
          >
            <div className="h-full w-1/3 animate-pulse bg-[var(--brand-orange)]" />
          </div>
        )}
        <div
          id="map-results-list"
          ref={listRef}
          className="relative flex-1 space-y-2 overflow-y-auto p-3"
          role="listbox"
          aria-label="Listings in current map area"
          aria-busy={loading || refreshing}
          aria-activedescendant={
            selectedId
              ? `map-listing-${selectedId}`
              : highlightedId
                ? `map-listing-${highlightedId}`
                : undefined
          }
        >
          {showListSkeletons &&
            Array.from({ length: 4 }, (_, i) => <MapListingCardSkeleton key={`sk-${i}`} />)}
          {!showListSkeletons && listings.length > 0 && (
            <MapResultsList
              listings={listings}
              selectedId={selectedId}
              highlightedId={highlightedId}
              listRef={listRef}
              onHover={(l) => highlightListing(l)}
              onSelect={(l) => focusListing(l, "list")}
            />
          )}
          {fetchError && listings.length > 0 && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Could not refresh listings. Showing previous results. {fetchError}
            </p>
          )}
          {!listings.length && !loading && (
            <div className="py-8 text-center">
              <p className="text-sm text-[var(--muted)]">
                {totalInBounds > 0
                  ? `No listings match your filters (${totalInBounds} in this area). Try adjusting filters.`
                  : "Search a city or area above, or pan the map."}
              </p>
              {totalInBounds > 0 && activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={clearFiltersOnly}
                  className="mt-3 text-xs font-semibold text-[var(--accent)] underline underline-offset-2"
                >
                  Clear filters only
                </button>
              )}
              {canResetView && (
                <button
                  type="button"
                  onClick={() => {
                    trackEvent("map_empty_state_reset_clicked");
                    resetMapView();
                  }}
                  className="mt-3 block w-full text-xs font-semibold text-[var(--muted)] underline underline-offset-2"
                >
                  Reset map and filters
                </button>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
