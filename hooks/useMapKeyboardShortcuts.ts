"use client";

import { useEffect, useRef, type RefObject } from "react";
import { trackEvent } from "@/lib/ga4";
import type { ListingCard as ListingCardData } from "@/lib/types/listing";

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return (
    el.tagName === "INPUT" ||
    el.tagName === "TEXTAREA" ||
    el.tagName === "SELECT" ||
    el.tagName === "BUTTON" ||
    el.tagName === "A" ||
    el.getAttribute("role") === "button" ||
    el.isContentEditable
  );
}

interface Options {
  listings: ListingCardData[];
  selectedId: string | null;
  mapSearchInputId: string;
  mapRegionRef: RefObject<HTMLElement | null>;
  onClearSelection: () => void;
  onNavigateListing: (listing: ListingCardData) => void;
  onOpenListing: (listingId: string) => void;
  loading: boolean;
}

export function useMapKeyboardShortcuts({
  listings,
  selectedId,
  mapSearchInputId,
  mapRegionRef,
  onClearSelection,
  onNavigateListing,
  onOpenListing,
  loading,
}: Options): void {
  const trackedRef = useRef(new Set<string>());

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (isTypingTarget(e.target)) return;

      const blockingDialog = document.querySelector(
        "[role='dialog']:not(#map-listing-preview)"
      );
      if (blockingDialog && e.key !== "Escape") return;

      if (e.key === "Escape") {
        if (document.getElementById("map-listing-preview")) return;
        if (!selectedId) return;
        e.preventDefault();
        if (!trackedRef.current.has("escape_clear_selection")) {
          trackedRef.current.add("escape_clear_selection");
          trackEvent("map_keyboard_shortcut_used", {
            key: "escape",
            action: "clear_selection",
          });
        }
        onClearSelection();
        return;
      }

      if (e.key === "Enter") {
        const targetId = selectedId ?? listings[0]?.id;
        if (!targetId) return;
        e.preventDefault();
        if (!trackedRef.current.has("enter_open")) {
          trackedRef.current.add("enter_open");
          trackEvent("map_keyboard_shortcut_used", { key: "enter", action: "open_listing" });
        }
        onOpenListing(targetId);
        return;
      }

      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (!listings.length) return;
        e.preventDefault();
        if (!trackedRef.current.has("arrow_navigate")) {
          trackedRef.current.add("arrow_navigate");
          trackEvent("map_keyboard_shortcut_used", { key: "arrows", action: "navigate_listings" });
        }
        const idx = selectedId ? listings.findIndex((l) => l.id === selectedId) : -1;
        const nextIdx =
          e.key === "ArrowDown"
            ? idx < 0
              ? 0
              : Math.min(idx + 1, listings.length - 1)
            : idx < 0
              ? 0
              : Math.max(idx - 1, 0);
        const next = listings[nextIdx];
        if (next && next.id !== selectedId) onNavigateListing(next);
        return;
      }

      if (e.key === "m" || e.key === "M") {
        if (document.querySelector("[role='dialog']")) return;
        const region = mapRegionRef.current;
        if (!region) return;
        e.preventDefault();
        if (!trackedRef.current.has("m_focus_map")) {
          trackedRef.current.add("m_focus_map");
          trackEvent("map_keyboard_shortcut_used", { key: "m", action: "focus_map" });
        }
        region.focus();
        return;
      }

      if (e.key === "/") {
        if (blockingDialog) return;
        const input = document.getElementById(mapSearchInputId) as HTMLInputElement | null;
        if (!input || input.disabled || loading) return;
        e.preventDefault();
        if (!trackedRef.current.has("slash_focus")) {
          trackedRef.current.add("slash_focus");
          trackEvent("map_keyboard_shortcut_used", { key: "/", action: "focus_search" });
        }
        input.focus();
        input.select();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    listings,
    loading,
    mapRegionRef,
    mapSearchInputId,
    onClearSelection,
    onNavigateListing,
    onOpenListing,
    selectedId,
  ]);
}
