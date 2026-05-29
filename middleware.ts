import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getCityBySlug, RENTAL_COUNTRY_SLUGS } from "@/lib/cities-config";

/**
 * Legacy URLs /rentals/{city} and /rentals/{city}/{area} → /rentals/{country}/{city}(/...)
 */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const segments = pathname.split("/").filter(Boolean);
  if (segments[0] !== "rentals" || segments.length < 2) {
    return NextResponse.next();
  }

  const first = segments[1].toLowerCase();
  if (RENTAL_COUNTRY_SLUGS.includes(first as (typeof RENTAL_COUNTRY_SLUGS)[number])) {
    return NextResponse.next();
  }

  const legacyCity = getCityBySlug(segments[1]);
  if (!legacyCity) {
    return NextResponse.next();
  }

  const url = request.nextUrl.clone();
  if (segments.length === 2) {
    url.pathname = `/rentals/${legacyCity.countrySlug}/${legacyCity.slug}`;
  } else if (segments.length >= 3) {
    url.pathname = `/rentals/${legacyCity.countrySlug}/${legacyCity.slug}/${segments[2]}`;
  }
  return NextResponse.redirect(url, 308);
}

export const config = {
  matcher: ["/rentals/:path*"],
};
