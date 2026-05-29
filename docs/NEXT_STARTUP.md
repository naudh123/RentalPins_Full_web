# Next startup handoff — RentalPins map / search

**Saved:** 2026-05-28 (user shutdown)  
**Branch context:** Map-first / Phase C work in `apps/RentalPins_Full_web`

---

## Quick verify on resume

```bash
cd apps/RentalPins_Full_web
npm run build
npm test
npm run dev
```

Manual smoke on `/search`:

- Pan/zoom — no zoom loop, URL updates once per viewport change
- Pin click — highlights, no forced re-zoom on every fetch
- Mobile — Map / Both / List toggle + sheet drag
- Desktop — panel resize drag
- Draw rectangle — filters list; **not** in URL (expected gap)

If dev shows stale errors (duplicate `map`, `useEffect` deps size), **restart dev server + hard refresh** — fixes are on disk; build passes.

---

## Recently fixed (don’t redo)

- **URL ↔ map feedback loop** — `skipMapSyncRef`, viewport-only URL apply, `urlViewMatchesMap`, normalized query strings, no `scheduleUrlSync` on fetch complete
- **`useMapSelection.ts`** — merged duplicate `map`; use `googleMap` variable; URL deep-link selection moved into hook (`onInitialSelectedFromUrl`)
- **`SearchMap.tsx`** — `skipMapSyncRef` + `lastUrlViewportKeyRef` declared; removed duplicate URL-selection `useEffect`
- **Build** — `npm run build` and `npm test` (7 tests) passing at shutdown

---

## Phase C — Premium map-first: what’s DONE

| Item | Where |
|------|--------|
| SSR listings on `/search` when bounds in URL | `app/search/page.tsx` → `SearchMap` `initialListings` |
| Mobile swipe sheet | `hooks/useMobileMapSheet.ts` |
| Full-screen map / peek / list | `MapMobileViewSwitcher.tsx` |
| Resizable desktop split | `SearchMap` panel drag + `--map-panel-width` in `globals.css` |
| Rectangle draw filter (client) | `MapDrawAreaController.tsx`, `MapDrawAreaTool.tsx` |
| Deep links with bounds | `lib/search-url.ts`, `lib/map-search-url.ts` |
| Extracted hooks | `useMapListingsFetch`, `useSearchUrlSync`, `useMapSelection`, `useMapKeyboardShortcuts` |
| Zoom-tier pins, geohash fetch, virtualized list, density banner, keyboard help | various `lib/` + map components |

---

## Phase C — 2026-05-29 (session 2): items 1–5 implemented

All remaining Phase C items done; build + 20 tests green.

1. **Drawn area in saved searches** — `area` string field on `saved_searches`; `SavedSearch`/`SaveSearchInput` carry `drawnArea`; save/dedupe/restore wired; alerts cron filters by shape (`pointInArea`, enclosing bounds via `shapeToBounds`).
2. **Hub → map links** — `AreaClient` CTAs wrapped in `appPath`; category cards pass `cat.name`; zoom 13 for sub-areas. `mapSearchUrl` already synthesizes bounds → `/search` SSRs.
3. **SSR center-only deep links** — `app/search/page.tsx` derives bounds from `lat/lng/zoom` via `boundsAroundCenter` when `bounds` absent.
4. **Markers perf (instead of WebGL)** — `ListingMarkerCluster` now diffs per-marker visual state (`iconKey`/title/z/pos) and only rebuilds the SVG when it actually changes. Decision: no WebGL/AdvancedMarker rewrite — clustering + `optimized` raster markers already scale; AdvancedMarkers are heavier per-pin. Revisit only if profiling shows cost at 1k+ uncluttered pins.
5. **Polish** — desktop panel width persists in `localStorage` (`rp_map_panel_width`); `lib/__tests__/map-search-url.test.ts` added.

### Older notes (superseded where overlapping):

## Phase C — what’s LEFT (priority order)

### 1. Polygon draw + shareable draw state — DONE (2026-05-29)

- [x] Polygon overlay (click-to-place vertices) **and** rectangle, both editable/draggable
- [x] `pointInPolygon` + `pointInArea` in `lib/map-geometry.ts`
- [x] `MapAreaShape` type + `encodeMapArea`/`decodeMapArea`/`shapeToBounds` in `lib/map-area.ts`
- [x] `area=` param in `search-url.ts` (`r:n,s,e,w` | `p:lat,lng_...`), `drawnArea` on `SearchUrlState`
- [x] URL sync via `drawnShapeRef` in `useSearchUrlSync`; restore on load + external URL change
- [x] Unit tests: `lib/__tests__/map-area.test.ts` (+ area round-trip in `search-url.test.ts`)
- [ ] **Still open:** persist drawn area in Firestore saved-search schema (`SavedSearch`/`SaveSearchInput` + `savedSearchToUrlState`)
- [ ] **Still open (UX):** editing a polygon recreates the overlay on each commit (150ms debounce) — fine for v1, could smooth later

### 2. Hub → map SSR path

- [ ] Hubs already SSR **grid** via `fetchAreaListings` on city/area pages — not map pins
- [ ] Ensure all hub CTAs use `mapSearchUrl(lat, lng, zoom, …, category?, bounds?)` with bounds + category where relevant (`app/rentals-shared/AreaClient.tsx`)
- [ ] Optional: dedicated “map hub” route or embed map with `initialListings` for default city viewport

### 3. SSR when URL has only lat/lng/zoom (no bounds)

- [ ] `app/search/page.tsx` only fetches when `urlState.bounds` — derive bounds server-side (`boundsAroundCenter`) for SSR first paint

### 4. Advanced markers / WebGL (~500+ visible pins)

- [ ] Profile `ListingMarkerCluster.tsx` at scale
- [ ] Evaluate `AdvancedMarkerElement` / WebGL overlay / stronger clustering
- [ ] Keep incremental marker updates (already in cluster component)

### 5. Polish (optional)

- [ ] Persist desktop panel width (`localStorage`)
- [ ] Edge swipe map ↔ list (tabs + sheet drag exist)
- [ ] Unit tests for `map-search-url.ts`
- [ ] Further split `SearchMap.tsx` into smaller hooks/components

---

## Key files

| Area | Path |
|------|------|
| Main map UI | `components/map/SearchMap.tsx` |
| Pins | `components/map/ListingMarkerCluster.tsx` |
| URL state | `lib/search-url.ts`, `hooks/useSearchUrlSync.ts` |
| Deep links | `lib/map-search-url.ts` |
| Selection | `hooks/useMapSelection.ts` |
| Fetch | `hooks/useMapListingsFetch.ts`, `lib/listings.ts`, `app/api/listings/route.ts` |
| SSR entry | `app/search/page.tsx` |
| Draw | `components/map/MapDrawAreaController.tsx` |

---

## Known constraints

- Do **not** pass `mapZoom` / `mapCenter` as controlled props to `GoogleMap` — use `initialMapViewRef` + imperative pan/zoom to avoid remount blink
- `drawnArea` is **client-only state** today — refresh loses it
- User rule: **no git commit** unless explicitly asked

---

## Broader roadmap (beyond Phase C, if continuing “luxury” batch)

- Draw area in saved-search alerts
- WebGL/cluster at 1k+ pins
- Further a11y / motion polish
- `SearchMap` decomposition

See also `docs/AUTONOMOUS_PROGRESS_LOG.md` for historical session notes.
