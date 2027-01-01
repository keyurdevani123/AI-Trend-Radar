import type { MetadataRoute } from "next";
import { getDirectory } from "@/lib/server/directory";

export const revalidate = 1800;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const directory = await getDirectory();
  if (directory.status === "error") return [];
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const routes = [
    "", "/explore", "/track", "/compare", "/how-it-works", "/privacy",
    ...directory.categories.map((category) => `/categories/${category.slug}`),
    ...directory.tools.map((tool) => `/tools/${tool.slug}`),
  ];
  return routes.map((route) => ({
    url: `${siteUrl.replace(/\/$/, "")}${route}`,
    changeFrequency: route.startsWith("/tools/") ? "monthly" : "weekly",
    priority: route === "" ? 1 : route.startsWith("/tools/") ? 0.7 : 0.8,
  }));
}
