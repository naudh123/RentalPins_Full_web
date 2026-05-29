import type { MetadataRoute } from "next";
import { getAllCities, getAllAreas } from "@/lib/cities-config";
import { getAllPosts } from "@/lib/blog";
import { siteUrl } from "@/lib/config";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = siteUrl;
  const now = new Date().toISOString();

  const corePages: MetadataRoute.Sitemap = [
    { url: baseUrl, lastModified: now, changeFrequency: "daily", priority: 1.0 },
    { url: `${baseUrl}/search`, lastModified: now, changeFrequency: "daily", priority: 0.95 },
    { url: `${baseUrl}/rentals`, lastModified: now, changeFrequency: "daily", priority: 0.85 },
    { url: `${baseUrl}/about`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
    { url: `${baseUrl}/contact`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
  ];

  const cityPages: MetadataRoute.Sitemap = getAllCities().map((city) => ({
    url: `${baseUrl}/rentals/${city.countrySlug}/${city.slug}`,
    lastModified: now,
    changeFrequency: "daily" as const,
    priority: 0.9,
  }));

  const areaPages: MetadataRoute.Sitemap = getAllAreas().map((area) => ({
    url: `${baseUrl}/rentals/${area.parentCountrySlug}/${area.parentSlug}/${area.slug}`,
    lastModified: now,
    changeFrequency: "daily" as const,
    priority: 0.8,
  }));

  const legalPages: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/privacy-policy`, lastModified: now, changeFrequency: "yearly", priority: 0.2 },
    { url: `${baseUrl}/terms`, lastModified: now, changeFrequency: "yearly", priority: 0.2 },
    { url: `${baseUrl}/refund-policy`, lastModified: now, changeFrequency: "yearly", priority: 0.2 },
  ];

  const blogPosts = getAllPosts();
  const blogPages: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/blog`, lastModified: now, changeFrequency: "weekly", priority: 0.6 },
    ...blogPosts.map((post) => ({
      url: `${baseUrl}/blog/${encodeURIComponent(post.slug)}`,
      lastModified: post.date || now,
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
  ];

  return [...corePages, ...cityPages, ...areaPages, ...legalPages, ...blogPages];
}
