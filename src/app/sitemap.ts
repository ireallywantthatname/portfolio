import type { MetadataRoute } from "next";

import { site } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: site.url, changeFrequency: "monthly", priority: 1 },
    { url: `${site.url}/projects`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${site.url}/resume`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${site.url}/contacts`, changeFrequency: "yearly", priority: 0.5 },
  ];
}
