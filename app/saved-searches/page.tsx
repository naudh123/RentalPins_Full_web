"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/providers/AuthProvider";
import { Button } from "@/components/ui/Button";
import SearchAlertsFeed from "@/components/saved-searches/SearchAlertsFeed";
import {
  deleteSavedSearch,
  savedSearchToUrlState,
  setSavedSearchAlerts,
  subscribeSavedSearches,
} from "@/lib/saved-searches";
import { subscribeSearchAlerts } from "@/lib/search-alerts";
import { appPath } from "@/lib/config";
import { buildSearchUrl } from "@/lib/search-url";
import { trackEvent } from "@/lib/ga4";
import type { SavedSearch } from "@/lib/types/saved-search";
import type { SearchAlert } from "@/lib/types/search-alert";

const SAVED_SEARCH_FILTER_INPUT_ID = "saved-search-filter";

function formatWhen(ms: number): string {
  if (!ms) return "";
  return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function SavedSearchesPage() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [searches, setSearches] = useState<SavedSearch[]>([]);
  const [alerts, setAlerts] = useState<SearchAlert[]>([]);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [queryText, setQueryText] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [shortcutHintVisible, setShortcutHintVisible] = useState(true);
  const actionErrorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keyboardEventsTrackedRef = useRef<Set<string>>(new Set());
  const queryTextRef = useRef(queryText);
  queryTextRef.current = queryText;

  const clearSavedSearchFilter = useCallback((
    method: "button" | "escape_shortcut" | "empty_state_cta"
  ) => {
    setQueryText((prev) => {
      if (prev.trim().length > 0) {
        trackEvent("saved_search_filter_cleared", { method });
      }
      return "";
    });
  }, []);

  const trackSavedSearchShortcut = useCallback((key: "/" | "escape", action: "focus_filter" | "clear_filter") => {
    const id = `${key}_${action}`;
    if (keyboardEventsTrackedRef.current.has(id)) return;
    keyboardEventsTrackedRef.current.add(id);
    trackEvent("saved_search_keyboard_shortcut_used", { key, action });
  }, []);

  useEffect(() => {
    if (!user) return;
    return subscribeSavedSearches(user.uid, setSearches, (err) => setError(err.message));
  }, [user]);

  useEffect(() => {
    if (!user) return;
    return subscribeSearchAlerts(user.uid, setAlerts, (err) => setError(err.message));
  }, [user]);

  useEffect(() => {
    if (actionErrorTimerRef.current) {
      clearTimeout(actionErrorTimerRef.current);
      actionErrorTimerRef.current = null;
    }
    if (!actionError) return;
    actionErrorTimerRef.current = setTimeout(() => {
      setActionError("");
      actionErrorTimerRef.current = null;
    }, 4500);
  }, [actionError]);

  useEffect(() => {
    return () => {
      if (actionErrorTimerRef.current) clearTimeout(actionErrorTimerRef.current);
    };
  }, []);

  useEffect(() => {
    function isTypingTarget(target: HTMLElement | null): boolean {
      if (!target) return false;
      return (
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable
      );
    }

    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (document.querySelector("[role='dialog']")) return;
      if (e.key === "/" && !isTypingTarget(target)) {
        const input = document.getElementById(
          SAVED_SEARCH_FILTER_INPUT_ID
        ) as HTMLInputElement | null;
        if (!input) return;
        e.preventDefault();
        trackSavedSearchShortcut("/", "focus_filter");
        input.focus();
        input.select();
        setShortcutHintVisible(false);
        return;
      }
      if (e.key === "Escape" && queryTextRef.current.trim()) {
        e.preventDefault();
        clearSavedSearchFilter("escape_shortcut");
        trackSavedSearchShortcut("escape", "clear_filter");
        setShortcutHintVisible(false);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [clearSavedSearchFilter, trackSavedSearchShortcut]);

  const visibleSearches = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return searches;
    return searches.filter((s) => {
      const haystack = [
        s.name,
        s.placeQuery ?? "",
        s.category,
        s.sort,
        s.priceMin != null ? String(s.priceMin) : "",
        s.priceMax != null ? String(s.priceMax) : "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [queryText, searches]);

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-[var(--muted)]">
        Loading…
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="rp-card p-8">
          <p className="text-[var(--muted)]">Sign in to view saved searches.</p>
          <Link href={appPath("/auth/login?next=/saved-searches")} className="rp-btn rp-btn-primary mt-6 inline-flex">
            Sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 pb-24 md:pb-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="rp-badge">Your alerts</p>
          <h1 className="mt-2 font-serif text-2xl tracking-tight md:text-3xl">Saved searches</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">
            New listings that match your saved areas appear below. Alerts run hourly.
          </p>
        </div>
        <Link href={appPath("/search")} className="rp-btn rp-btn-secondary shrink-0 px-4 py-2 text-sm">
          Map
        </Link>
      </div>

      {error && (
        <p className="mt-6 rounded-lg border border-red-900/50 bg-red-950/30 p-3 text-sm text-red-300">
          {error.includes("index")
            ? "Deploy Firestore rules/indexes from docs/firestore-saved-searches.md and docs/firestore-search-alerts.md"
            : error}
        </p>
      )}
      {actionError && (
        <p className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {actionError}
        </p>
      )}

      <SearchAlertsFeed alerts={alerts} />

      {searches.length > 0 && (
        <div className="mt-6">
          <label htmlFor="saved-search-filter" className="sr-only">
            Filter saved searches
          </label>
          <input
            id={SAVED_SEARCH_FILTER_INPUT_ID}
            type="search"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Filter saved searches..."
            className="rp-input w-full !py-2.5 text-sm"
            aria-label="Filter saved searches"
            aria-keyshortcuts="/,Escape"
            title="Shortcuts: / focus filter, Esc clear filter"
          />
          {!!queryText.trim().length && (
            <div className="mt-2 flex justify-end">
              <Button
                type="button"
                variant="ghost"
                className="!px-3 !py-1 text-[11px]"
                onClick={() => clearSavedSearchFilter("button")}
              >
                Clear filter
              </Button>
            </div>
          )}
          {shortcutHintVisible && (
            <p className="mt-1 text-[10px] text-[var(--muted)]">
              Shortcuts: / focus filter, Esc clear filter
            </p>
          )}
          <p className="mt-1 text-xs text-[var(--muted)]" aria-live="polite">
            Showing {visibleSearches.length} of {searches.length} saved searches
          </p>
        </div>
      )}

      <ul className="mt-8 space-y-3">
        {visibleSearches.map((s) => (
          <li key={s.id} className="rp-card p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium leading-snug">{s.name}</p>
                {s.placeQuery && s.placeQuery !== s.name && (
                  <p className="mt-0.5 text-xs text-[var(--muted)]">{s.placeQuery}</p>
                )}
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {s.category !== "All" ? s.category : "All categories"}
                  {(s.priceMin != null || s.priceMax != null) &&
                    ` · ₹${s.priceMin ?? 0}${s.priceMax != null ? `–${s.priceMax}` : "+"}`}
                  {s.updatedAtMs ? ` · ${formatWhen(s.updatedAtMs)}` : ""}
                </p>
              </div>
              <label className="flex shrink-0 cursor-pointer items-center gap-2 text-xs text-[var(--muted)]">
                <input
                  type="checkbox"
                  checked={s.alertsEnabled}
                  onChange={async (e) => {
                    const next = e.target.checked;
                    setBusyId(s.id);
                    setActionError("");
                    try {
                      await setSavedSearchAlerts(s.id, next);
                      trackEvent("saved_search_alert_toggled", {
                        saved_search_id: s.id,
                        alerts_enabled: next,
                      });
                    } catch (err) {
                      const message =
                        err instanceof Error
                          ? err.message
                          : "Could not update alerts. Please try again.";
                      setActionError(message);
                    } finally {
                      setBusyId(null);
                    }
                  }}
                  className="h-4 w-4 rounded border-[var(--border)] accent-[var(--accent)]"
                  disabled={busyId === s.id}
                />
                Alerts
              </label>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                type="button"
                onClick={() =>
                  {
                    trackEvent("saved_search_opened", { saved_search_id: s.id });
                    router.push(appPath(buildSearchUrl(savedSearchToUrlState(s))));
                  }
                }
                className="!px-4 !py-2 text-xs"
              >
                Open on map
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={async () => {
                  const ok = window.confirm(`Delete saved search "${s.name}"?`);
                  if (!ok) return;
                  setBusyId(s.id);
                  setActionError("");
                  try {
                    await deleteSavedSearch(s.id);
                    trackEvent("saved_search_deleted", { saved_search_id: s.id });
                  } catch (err) {
                    const message =
                      err instanceof Error
                        ? err.message
                        : "Could not delete saved search. Please try again.";
                    setActionError(message);
                  } finally {
                    setBusyId(null);
                  }
                }}
                className="!px-4 !py-2 text-xs"
                disabled={busyId === s.id}
              >
                Delete
              </Button>
            </div>

            {s.alertsEnabled && (
              <p className="mt-3 text-[10px] leading-relaxed text-[var(--muted)]">
                In-app alerts on when new listings match this area (hourly check).
              </p>
            )}
          </li>
        ))}
      </ul>

      {!!searches.length && !visibleSearches.length && (
        <div className="rp-card mt-8 p-6 text-center">
          <p className="text-sm text-[var(--muted)]">No saved searches match your filter.</p>
          <Button
            type="button"
            variant="ghost"
            className="mt-3 !px-3 !py-1.5 text-xs"
            onClick={() => clearSavedSearchFilter("empty_state_cta")}
          >
            Clear filter
          </Button>
        </div>
      )}

      {!searches.length && !error && (
        <div className="rp-card mt-12 p-10 text-center">
          <p className="text-4xl opacity-30" aria-hidden>
            ★
          </p>
          <p className="mt-4 text-sm text-[var(--muted)]">No saved searches yet.</p>
          <Link href={appPath("/search")} className="rp-btn rp-btn-primary mt-6 inline-flex">
            Search on map
          </Link>
        </div>
      )}
    </div>
  );
}
