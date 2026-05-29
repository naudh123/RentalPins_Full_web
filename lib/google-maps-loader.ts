import { useJsApiLoader, type Libraries } from "@react-google-maps/api";
import { googleMapsApiKey } from "@/lib/config";

/** Single loader id + libraries for all map surfaces (avoids "Loader must not be called again"). */
export const GOOGLE_MAPS_LOADER_ID = "rentalpins-maps";

const libraries: Libraries = ["places", "drawing"];

export function useRentalPinsMapsLoader() {
  return useJsApiLoader({
    googleMapsApiKey,
    id: GOOGLE_MAPS_LOADER_ID,
    libraries,
  });
}
