import type { MetadataRoute } from "next";
import { appBaseUrl } from "@/lib/mail";

export default function robots(): MetadataRoute.Robots {
  const base = appBaseUrl();
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/rides", "/ghats", "/explore"],
        disallow: ["/admin", "/vendor", "/api", "/account", "/*/account"],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}

