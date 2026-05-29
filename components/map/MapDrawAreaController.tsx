"use client";

import { useEffect, useRef } from "react";
import {
  googleBoundsToMapBounds,
  mapBoundsToGoogleLiteral,
} from "@/lib/map-geometry";
import type { LatLngPoint, MapAreaShape } from "@/lib/map-area";

const SHARED_STYLE = {
  fillColor: "#E8501A",
  fillOpacity: 0.12,
  strokeColor: "#E8501A",
  strokeOpacity: 0.9,
  strokeWeight: 2,
  clickable: false,
  zIndex: 2,
};

const RECT_STYLE: google.maps.RectangleOptions = {
  ...SHARED_STYLE,
  editable: true,
  draggable: true,
};

const POLY_STYLE: google.maps.PolygonOptions = {
  ...SHARED_STYLE,
  editable: true,
  draggable: true,
};

export type DrawMode = "rect" | "poly";

interface Props {
  map: google.maps.Map | null;
  /** Active drawing tool, or null when not drawing. */
  drawMode: DrawMode | null;
  /** Committed custom area (shown + editable). */
  shape: MapAreaShape | null;
  onShapeChange: (shape: MapAreaShape | null) => void;
  onDrawComplete: () => void;
}

function polygonPath(polygon: google.maps.Polygon): LatLngPoint[] {
  return polygon
    .getPath()
    .getArray()
    .map((p) => ({ lat: p.lat(), lng: p.lng() }));
}

/**
 * Google DrawingManager for new rectangles/polygons plus an editable overlay
 * for the active committed area.
 */
export default function MapDrawAreaController({
  map,
  drawMode,
  shape,
  onShapeChange,
  onDrawComplete,
}: Props) {
  const onShapeChangeRef = useRef(onShapeChange);
  onShapeChangeRef.current = onShapeChange;
  const onDrawCompleteRef = useRef(onDrawComplete);
  onDrawCompleteRef.current = onDrawComplete;

  useEffect(() => {
    if (!map || !drawMode || typeof google.maps.drawing === "undefined") return;

    const overlayType =
      drawMode === "rect"
        ? google.maps.drawing.OverlayType.RECTANGLE
        : google.maps.drawing.OverlayType.POLYGON;

    const dm = new google.maps.drawing.DrawingManager({
      drawingMode: overlayType,
      drawingControl: false,
      rectangleOptions: { ...RECT_STYLE, editable: false, draggable: false },
      polygonOptions: { ...POLY_STYLE, editable: false, draggable: false },
    });
    dm.setMap(map);

    const completeListener = google.maps.event.addListener(
      dm,
      "overlaycomplete",
      (event: google.maps.drawing.OverlayCompleteEvent) => {
        dm.setDrawingMode(null);
        if (event.type === google.maps.drawing.OverlayType.RECTANGLE) {
          const overlay = event.overlay as google.maps.Rectangle;
          const b = overlay.getBounds();
          overlay.setMap(null);
          if (b) onShapeChangeRef.current({ type: "rect", bounds: googleBoundsToMapBounds(b) });
        } else if (event.type === google.maps.drawing.OverlayType.POLYGON) {
          const overlay = event.overlay as google.maps.Polygon;
          const path = polygonPath(overlay);
          overlay.setMap(null);
          if (path.length >= 3) onShapeChangeRef.current({ type: "poly", path });
        }
        onDrawCompleteRef.current();
      }
    );

    return () => {
      google.maps.event.removeListener(completeListener);
      dm.setMap(null);
    };
  }, [map, drawMode]);

  useEffect(() => {
    if (!map || drawMode || !shape) return;

    let debounce: ReturnType<typeof setTimeout> | null = null;
    const cleanups: Array<() => void> = [];

    if (shape.type === "rect") {
      const rect = new google.maps.Rectangle({
        ...RECT_STYLE,
        bounds: mapBoundsToGoogleLiteral(shape.bounds),
        map,
      });
      const listener = rect.addListener("bounds_changed", () => {
        if (debounce) clearTimeout(debounce);
        debounce = setTimeout(() => {
          const b = rect.getBounds();
          if (b) onShapeChangeRef.current({ type: "rect", bounds: googleBoundsToMapBounds(b) });
        }, 150);
      });
      cleanups.push(() => {
        google.maps.event.removeListener(listener);
        rect.setMap(null);
      });
    } else {
      const polygon = new google.maps.Polygon({
        ...POLY_STYLE,
        paths: shape.path,
        map,
      });
      const emit = () => {
        if (debounce) clearTimeout(debounce);
        debounce = setTimeout(() => {
          const path = polygonPath(polygon);
          if (path.length >= 3) onShapeChangeRef.current({ type: "poly", path });
        }, 150);
      };
      const path = polygon.getPath();
      const listeners = [
        path.addListener("set_at", emit),
        path.addListener("insert_at", emit),
        path.addListener("remove_at", emit),
        polygon.addListener("dragend", emit),
      ];
      cleanups.push(() => {
        listeners.forEach((l) => google.maps.event.removeListener(l));
        polygon.setMap(null);
      });
    }

    return () => {
      if (debounce) clearTimeout(debounce);
      cleanups.forEach((fn) => fn());
    };
  }, [map, shape, drawMode]);

  return null;
}
