import type { MetadataRoute } from "next";
import { appBaseUrl } from "@/lib/mail";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = appBaseUrl();
  const routes: Array<{ path: string; priority: number; changeFrequency: "daily" | "weekly" | "monthly" }> = [
    { path: "/", priority: 1, changeFrequency: "weekly" },
    { path: "/rides", priority: 0.9, changeFrequency: "daily" },
    { path: "/ghats", priority: 0.8, changeFrequency: "monthly" },
    { path: "/explore", priority: 0.8, changeFrequency: "monthly" },
  ];
  return routes.map((r) => ({
    url: `${base}${r.path}`,
    changeFrequency: r.changeFrequency,
    priority: r.priority,
  }));
}

