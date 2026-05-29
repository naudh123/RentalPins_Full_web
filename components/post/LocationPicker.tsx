"use client";

import { useCallback, useRef, useState } from "react";
import {
  Autocomplete,
  GoogleMap,
  Marker,
} from "@react-google-maps/api";
import { useRentalPinsMapsLoader } from "@/lib/google-maps-loader";
import { googleMapsApiKey } from "@/lib/config";
import { SILVER_MAP_OPTIONS } from "@/lib/map-styles";

export interface PickedLocation {
  lat: number;
  lng: number;
  label: string;
}

interface Props {
  value: PickedLocation | null;
  onChange: (loc: PickedLocation) => void;
}

const DEFAULT = { lat: 30.7333, lng: 76.7794 };

function reverseGeocodeLabel(
  lat: number,
  lng: number,
  fallback: string
): Promise<string> {
  return new Promise((resolve) => {
    const geocoder = new google.maps.Geocoder();
    geocoder.geocode({ location: { lat, lng } }, (results, status) => {
      if (status === "OK" && results?.[0]?.formatted_address) {
        resolve(results[0].formatted_address);
      } else {
        resolve(fallback);
      }
    });
  });
}

export default function LocationPicker({ value, onChange }: Props) {
  const [map, setMap] = useState<google.maps.Map | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState("");
  const autocompleteRef = useRef<google.maps.places.Autocomplete | null>(null);
  const initialViewRef = useRef({
    center: value ?? DEFAULT,
    zoom: value ? 15 : 14,
  });
  const { isLoaded } = useRentalPinsMapsLoader();

  const applyCoords = useCallback(
    async (lat: number, lng: number, labelHint?: string) => {
      const fallback =
        labelHint || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
      const label = await reverseGeocodeLabel(lat, lng, fallback);
      onChange({ lat, lng, label });
      map?.panTo({ lat, lng });
    },
    [map, onChange]
  );

  const onMapClick = useCallback(
    (e: google.maps.MapMouseEvent) => {
      if (!e.latLng) return;
      void applyCoords(e.latLng.lat(), e.latLng.lng());
    },
    [applyCoords]
  );

  const onPlaceChanged = useCallback(() => {
    const place = autocompleteRef.current?.getPlace();
    const loc = place?.geometry?.location;
    if (!loc) return;
    const lat = loc.lat();
    const lng = loc.lng();
    const label =
      place.formatted_address ||
      place.name ||
      `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    onChange({ lat, lng, label });
    map?.panTo({ lat, lng });
    if (map) map.setZoom(15);
  }, [map, onChange]);

  const useMyLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setGeoError("Location is not supported in this browser.");
      return;
    }
    setGeoError("");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        void applyCoords(pos.coords.latitude, pos.coords.longitude);
      },
      () => {
        setLocating(false);
        setGeoError("Could not get your location. Check permissions or pick on the map.");
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60_000 }
    );
  }, [applyCoords]);

  if (!googleMapsApiKey) {
    return (
      <p className="text-sm text-[var(--muted)]">
        Add Google Maps API key to pick location on map.
      </p>
    );
  }

  if (!isLoaded) {
    return <p className="text-sm text-[var(--muted)]">Loading map…</p>;
  }

  return (
    <div className="space-y-2">
      <Autocomplete
        onLoad={(ac) => {
          autocompleteRef.current = ac;
        }}
        onPlaceChanged={onPlaceChanged}
        options={{
          fields: ["formatted_address", "geometry", "name"],
        }}
      >
        <input
          type="text"
          placeholder="Search address or place…"
          defaultValue={value?.label ?? ""}
          key={value ? `${value.lat},${value.lng}` : "empty"}
          className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm"
        />
      </Autocomplete>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={useMyLocation}
          disabled={locating}
          className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--brand-navy)] hover:border-[var(--accent)] disabled:opacity-50"
        >
          {locating ? "Locating…" : "Use my location"}
        </button>
        {value && map && (
          <button
            type="button"
            className="rounded-full border border-[var(--border)] px-3 py-1.5 text-xs text-[var(--accent)] hover:border-[var(--accent)]"
            onClick={() => map.panTo(value)}
          >
            Center on pin
          </button>
        )}
      </div>

      {geoError && (
        <p className="text-xs text-red-600">{geoError}</p>
      )}

      <div className="h-48 overflow-hidden rounded-xl border border-[var(--border)]">
        <GoogleMap
          mapContainerStyle={{ width: "100%", height: "100%" }}
          center={initialViewRef.current.center}
          zoom={initialViewRef.current.zoom}
          onClick={onMapClick}
          onLoad={(m) => {
            setMap(m);
            if (value) m.panTo(value);
          }}
          options={{
            ...SILVER_MAP_OPTIONS,
            zoomControl: true,
            fullscreenControl: false,
          }}
        >
          {value && <Marker position={value} />}
        </GoogleMap>
      </div>

      <input
        type="text"
        placeholder="Display name (shown on listing)"
        value={value?.label ?? ""}
        onChange={(e) => {
          if (!value) return;
          onChange({ ...value, label: e.target.value });
        }}
        disabled={!value}
        className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm disabled:opacity-50"
      />
      <p className="text-xs text-[var(--muted)]">
        Search, use your location, or tap the map to set the pin. Edit the display name if needed.
      </p>
    </div>
  );
}
