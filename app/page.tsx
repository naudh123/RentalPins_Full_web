import Image from "next/image";
import Link from "next/link";
import HomeRecentlyViewed from "@/components/listings/HomeRecentlyViewed";
import { appPath } from "@/lib/config";
import { getAllCities, rentalCityPath } from "@/lib/cities-config";

export default function HomePage() {
  const cities = getAllCities().filter((c) => c.status === "live").slice(0, 8);

  return (
    <div className="rp-gradient-hero">
      <section className="relative mx-auto max-w-5xl px-4 pb-12 pt-10 text-center md:pb-20 md:pt-16">
        <div
          className="pointer-events-none absolute left-1/2 top-0 h-72 w-72 -translate-x-1/2 rounded-full bg-[var(--brand-orange)] opacity-[0.06] blur-3xl"
          aria-hidden
        />

        <div className="relative mx-auto flex flex-col items-center">
          <Image
            src="/logo/logo.png"
            alt="RentalPins"
            width={120}
            height={120}
            className="h-24 w-24 object-contain sm:h-28 sm:w-28"
            priority
          />
          <p className="mt-4 font-serif text-sm font-medium tracking-wide text-[var(--brand-navy)]">
            Rent Anything, Anywhere
          </p>
        </div>

        <h1 className="mt-8 font-serif text-4xl leading-[1.08] tracking-tight text-[var(--brand-navy)] md:text-5xl lg:text-6xl">
          Find rentals on the map.
          <br />
          <span className="rp-wordmark-orange">Contact owners directly.</span>
        </h1>
        <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-[var(--muted)] md:text-lg">
          Rooms, PG, flats, vehicles and more across Chandigarh, Delhi, Mumbai,
          London, Nairobi, Lagos — same listings as our Android app.
        </p>

        <div className="mt-10 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
          <Link href={appPath("/search")} className="rp-btn rp-btn-primary px-8 py-3.5 text-base">
            Explore on map
          </Link>
          <Link href={appPath("/post")} className="rp-btn rp-btn-secondary px-8 py-3.5 text-base">
            Post a listing
          </Link>
        </div>

        <dl className="mx-auto mt-14 grid max-w-xl grid-cols-3 gap-3 text-center">
          {[
            { label: "Categories", value: "9+" },
            { label: "Live cities", value: String(cities.length) },
            { label: "Leads", value: "WhatsApp" },
          ].map((s) => (
            <div key={s.label} className="rp-card px-2 py-4">
              <dt className="text-[10px] font-medium uppercase tracking-wide text-[var(--muted)] sm:text-xs">
                {s.label}
              </dt>
              <dd className="mt-1 font-serif text-lg text-[var(--brand-orange)] sm:text-xl">
                {s.value}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <HomeRecentlyViewed />

      <section className="border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-4 py-14">
        <div className="mx-auto max-w-5xl">
          <h2 className="rp-section-title text-center text-xl">Popular city hubs</h2>
          <p className="mt-2 text-center text-sm text-[var(--muted)]">
            Area guides with live listings on the map
          </p>
          <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {cities.map((city) => (
              <Link
                key={city.slug}
                href={appPath(rentalCityPath(city.countrySlug, city.slug))}
                className="rp-card-interactive group p-4 no-underline"
              >
                <p className="font-semibold text-[var(--brand-navy)] group-hover:text-[var(--brand-orange)]">
                  {city.name}
                </p>
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--muted)]">
                  {city.tagline}
                </p>
                <span className="mt-3 inline-block text-xs font-semibold text-[var(--brand-orange)]">
                  View areas →
                </span>
              </Link>
            ))}
          </div>
          <p className="mt-8 text-center">
            <Link href={appPath("/rentals")} className="text-sm font-semibold text-[var(--brand-orange)] hover:underline">
              All cities →
            </Link>
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-4 py-16">
        <div className="grid gap-4 md:grid-cols-3">
          {[
            {
              title: "Map search",
              desc: "Silver map, price pins, filters, and saved searches.",
              href: "/search",
              emoji: "🗺️",
            },
            {
              title: "WhatsApp & chat",
              desc: "Message owners in-app or on WhatsApp — no broker.",
              href: "/search",
              emoji: "💬",
            },
            {
              title: "List & go live",
              desc: "Draft on web, pay to activate — synced with the app.",
              href: "/post",
              emoji: "📍",
            },
          ].map((f) => (
            <Link key={f.title} href={appPath(f.href)} className="rp-card-interactive block p-5 no-underline">
              <span className="text-2xl" aria-hidden>
                {f.emoji}
              </span>
              <h3 className="mt-3 font-serif text-lg text-[var(--brand-navy)]">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{f.desc}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="border-t border-[var(--border)] bg-[var(--brand-navy)] px-4 py-14 text-center text-white">
        <h2 className="font-serif text-2xl md:text-3xl">Ready to list or browse?</h2>
        <p className="mx-auto mt-3 max-w-md text-sm text-white/75">
          Free to browse. Owners verify by phone. Listings appear on the same map as millions of app users.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            href={appPath("/search")}
            className="rp-btn bg-white px-8 py-3.5 font-semibold text-[var(--brand-navy)] hover:brightness-95"
          >
            Open map
          </Link>
          <Link
            href={appPath("/auth/login")}
            className="rp-btn border border-white/40 px-8 py-3.5 text-white hover:bg-white/10"
          >
            Sign in
          </Link>
        </div>
      </section>
    </div>
  );
}
