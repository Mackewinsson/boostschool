import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site-config";

const PRIVATE_CRAWL_PATHS = [
  "/admin",
  "/admin/",
  "/alumno",
  "/alumno/",
  "/api/",
];

const AI_ANSWER_CRAWLERS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "PerplexityBot",
  "ClaudeBot",
  "Google-Extended",
];

export default function robots(): MetadataRoute.Robots {
  const publicRules = {
    allow: "/" as const,
    disallow: PRIVATE_CRAWL_PATHS,
  };

  return {
    rules: [
      { userAgent: "*", ...publicRules },
      { userAgent: AI_ANSWER_CRAWLERS, ...publicRules },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}