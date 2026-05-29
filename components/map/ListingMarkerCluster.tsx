"use client";

import { useEffect, useRef } from "react";
import { MarkerClusterer } from "@googlemaps/markerclusterer";
import type { ListingCard as ListingCardData } from "@/lib/types/listing";
import { trackEvent } from "@/lib/ga4";
import { rentalPinsClusterRenderer } from "@/lib/map-cluster";
import { buildPriceMarkerIcon, formatPinPrice } from "@/lib/map-pins";
import { mapPinLabelTier, type MapPinLabelTier } from "@/lib/map-zoom-tier";

interface Props {
  map: google.maps.Map | null;
  listings: ListingCardData[];
  selectedId: string | null;
  highlightedId: string | null;
  labelTier: MapPinLabelTier;
  onClusterZoom?: () => void;
  onSelect: (listing: ListingCardData) => void;
}

function markerIcon(
  listing: ListingCardData,
  selectedId: string | null,
  highlightedId: string | null,
  labelTier: MapPinLabelTier
): google.maps.Icon | undefined {
  if (typeof google === "undefined") return undefined;
  const detailed = labelTier === "detailed";
  const label = detailed
    ? listing.price > 0
      ? listing.price.toLocaleString(
          listing.homeIso === "IN" ? "en-IN" : undefined,
          { maximumFractionDigits: 0 }
        )
      : "Ask"
    : formatPinPrice(listing.price, listing.homeIso);
  return buildPriceMarkerIcon(
    label,
    {
      selected: listing.id === selectedId,
      highlighted: listing.id === highlightedId && listing.id !== selectedId,
      promoted: listing.isPromoted,
    },
    google.maps
  );
}

function markerZIndex(
  listing: ListingCardData,
  selectedId: string | null,
  highlightedId: string | null
): number {
  if (listing.id === selectedId) return 1000;
  if (listing.id === highlightedId) return 750;
  if (listing.isPromoted) return 500;
  return 1;
}

function markerTitle(listing: ListingCardData, labelTier: MapPinLabelTier): string {
  const detailed = labelTier === "detailed";
  const priceLabel = detailed
    ? listing.price > 0
      ? listing.price.toLocaleString(
          listing.homeIso === "IN" ? "en-IN" : undefined,
          { maximumFractionDigits: 0 }
        )
      : "Ask"
    : formatPinPrice(listing.price, listing.homeIso);
  const location = listing.locationName ? `, ${listing.locationName}` : "";
  return `${listing.title}${location}, ${priceLabel}`;
}

/**
 * Imperative price pins + clustering (keeps map performant with many listings).
 * Updates markers incrementally by listing id to avoid pin flash on viewport refresh.
 */
export default function ListingMarkerCluster({
  map,
  listings,
  selectedId,
  highlightedId,
  labelTier,
  onClusterZoom,
  onSelect,
}: Props) {
  const clustererRef = useRef<MarkerClusterer | null>(null);
  const markersByIdRef = useRef<Map<string, google.maps.Marker>>(new Map());
  /** Last applied visual state per marker — skip redundant SVG/title rebuilds. */
  const markerStateRef = useRef<
    Map<string, { iconKey: string; title: string; z: number; lat: number; lng: number }>
  >(new Map());
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const listingsRef = useRef(listings);
  listingsRef.current = listings;

  useEffect(() => {
    if (!map) return;

    const validListings = listings.filter(
      (l) => Number.isFinite(l.lat) && Number.isFinite(l.lng)
    );
    const nextIds = new Set(validListings.map((l) => l.id));

    for (const [id, marker] of [...markersByIdRef.current.entries()]) {
      if (nextIds.has(id)) continue;
      clustererRef.current?.removeMarker(marker);
      google.maps.event.clearInstanceListeners(marker);
      marker.setMap(null);
      markersByIdRef.current.delete(id);
      markerStateRef.current.delete(id);
    }

    const toAdd: google.maps.Marker[] = [];
    for (const listing of validListings) {
      const isSelected = listing.id === selectedId;
      const isHighlighted = listing.id === highlightedId && !isSelected;
      // Captures everything the icon visual depends on.
      const iconKey = `${labelTier}|${isSelected}|${isHighlighted}|${listing.price}|${listing.isPromoted ? 1 : 0}|${listing.homeIso}`;
      const title = markerTitle(listing, labelTier);
      const z = markerZIndex(listing, selectedId, highlightedId);
      const position = { lat: listing.lat, lng: listing.lng };

      let marker = markersByIdRef.current.get(listing.id);
      if (!marker) {
        marker = new google.maps.Marker({
          position,
          title,
          icon: markerIcon(listing, selectedId, highlightedId, labelTier),
          zIndex: z,
          optimized: true,
          clickable: true,
        });
        const listingId = listing.id;
        marker.addListener("click", (e: google.maps.MapMouseEvent) => {
          e.domEvent?.stopPropagation();
          const current = listingsRef.current.find((l) => l.id === listingId);
          if (current) onSelectRef.current(current);
        });
        markersByIdRef.current.set(listing.id, marker);
        markerStateRef.current.set(listing.id, {
          iconKey,
          title,
          z,
          lat: position.lat,
          lng: position.lng,
        });
        toAdd.push(marker);
      } else {
        const prev = markerStateRef.current.get(listing.id);
        if (!prev || prev.lat !== position.lat || prev.lng !== position.lng) {
          marker.setPosition(position);
        }
        if (!prev || prev.iconKey !== iconKey) {
          marker.setIcon(markerIcon(listing, selectedId, highlightedId, labelTier));
        }
        if (!prev || prev.title !== title) marker.setTitle(title);
        if (!prev || prev.z !== z) marker.setZIndex(z);
        markerStateRef.current.set(listing.id, {
          iconKey,
          title,
          z,
          lat: position.lat,
          lng: position.lng,
        });
      }
    }

    if (!clustererRef.current) {
      clustererRef.current = new MarkerClusterer({
        map,
        markers: Array.from(markersByIdRef.current.values()),
        renderer: rentalPinsClusterRenderer,
        onClusterClick: (_event, cluster, m) => {
          trackEvent("map_cluster_clicked", { count: cluster.count });
          onClusterZoom?.();
          const bounds = cluster.bounds;
          if (bounds) m.fitBounds(bounds, 48);
        },
      });
    } else if (toAdd.length > 0) {
      clustererRef.current.addMarkers(toAdd);
    }
  }, [map, listings, selectedId, highlightedId, labelTier, onClusterZoom]);

  useEffect(() => {
    return () => {
      clustererRef.current?.clearMarkers();
      clustererRef.current?.setMap(null);
      markersByIdRef.current.forEach((m) => {
        google.maps.event.clearInstanceListeners(m);
        m.setMap(null);
      });
      markersByIdRef.current.clear();
      markerStateRef.current.clear();
      clustererRef.current = null;
    };
  }, []);

  return null;
}
