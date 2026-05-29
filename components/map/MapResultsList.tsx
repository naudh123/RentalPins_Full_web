"use client";

import { useCallback, useEffect, useState, type RefObject } from "react";
import type { ListingCard as ListingCardData } from "@/lib/types/listing";
import ListingCard from "@/components/listings/ListingCard";

const ESTIMATED_ROW_HEIGHT = 128;
const ROW_GAP = 8;
const OVERSCAN = 4;

interface Props {
  listings: ListingCardData[];
  selectedId: string | null;
  highlightedId: string | null;
  listRef: RefObject<HTMLDivElement | null>;
  onHover: (listing: ListingCardData) => void;
  onSelect: (listing: ListingCardData) => void;
}

/**
 * Windowed list — only mounts visible cards (+ overscan) for silky scroll at scale.
 */
export default function MapResultsList({
  listings,
  selectedId,
  highlightedId,
  listRef,
  onHover,
  onSelect,
}: Props) {
  const [range, setRange] = useState({ start: 0, end: 24 });
  const rowStride = ESTIMATED_ROW_HEIGHT + ROW_GAP;

  const updateRange = useCallback(() => {
    const el = listRef.current;
    if (!el || listings.length === 0) {
      setRange({ start: 0, end: 0 });
      return;
    }
    const scrollTop = el.scrollTop;
    const viewH = el.clientHeight;
    const start = Math.max(0, Math.floor(scrollTop / rowStride) - OVERSCAN);
    const visibleCount = Math.ceil(viewH / rowStride) + OVERSCAN * 2;
    const end = Math.min(listings.length, start + visibleCount);
    setRange((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
  }, [listRef, listings.length, rowStride]);

  useEffect(() => {
    updateRange();
  }, [listings.length, updateRange]);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.addEventListener("scroll", updateRange, { passive: true });
    const ro = new ResizeObserver(updateRange);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", updateRange);
      ro.disconnect();
    };
  }, [listRef, updateRange]);

  const paddingTop = range.start * rowStride;
  const paddingBottom = Math.max(0, (listings.length - range.end) * rowStride);
  const slice = listings.slice(range.start, range.end);

  return (
    <div style={{ paddingTop, paddingBottom }} className="space-y-2">
      {slice.map((l) => (
        <div
          key={l.id}
          id={`map-listing-${l.id}`}
          data-listing-id={l.id}
          role="listitem"
          onMouseEnter={() => onHover(l)}
        >
          <ListingCard
            listing={l}
            source="map"
            selected={l.id === selectedId}
            highlighted={l.id === highlightedId && l.id !== selectedId}
            onSelect={() => onSelect(l)}
          />
        </div>
      ))}
    </div>
  );
}
