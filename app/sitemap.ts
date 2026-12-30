import type { MetadataRoute } from "next";
import { tools } from "@/lib/catalog";

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const routes = ["", "/explore", "/track", ...tools.map((tool) => `/tools/${tool.slug}`)];
  return routes.map((route) => ({
    url: `${siteUrl.replace(/\/$/, "")}${route}`,
    changeFrequency: route.startsWith("/tools/") ? "monthly" : "weekly",
    priority: route === "" ? 1 : route.startsWith("/tools/") ? 0.7 : 0.8,
  }));
}
