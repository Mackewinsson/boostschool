import { es } from "@/lib/landing-content/es";
import { siteAuthor, siteName, siteUrl } from "@/lib/site-config";
import { siteLinks } from "@/lib/site-links";
import { defaultSiteDescription } from "@/lib/seo/site-description";

const baseUrl = siteUrl.replace(/\/+$/, "");

/** Machine-readable site summary for AI crawlers (AEO). */
export function buildLlmsTxt(): string {
  const { metadata } = es;

  const lines = [
    `# ${siteName}`,
    "",
    `> Online English and Spanish classes with ${siteAuthor} — personalized conversation-first lessons for learners in Latin America, Europe, and beyond.`,
    "",
    defaultSiteDescription,
    "",
    "## Main pages",
    "",
    `- Home: ${baseUrl}/`,
    `- Book a free trial class: ${baseUrl}${siteLinks.booking}`,
    `- Free guide (email signup): ${baseUrl}${siteLinks.resources}`,
    `- Blog: ${baseUrl}${siteLinks.blog}`,
    `- Spanish classes (online): ${baseUrl}${siteLinks.spanishClasses}`,
    `- English lessons Sulejówek area: ${baseUrl}${siteLinks.angielskiSulejowek}`,
    `- Language school Stara Miłosna: ${baseUrl}${siteLinks.szkolaJezykowaStaraMilosna}`,
    `- Privacy: ${baseUrl}/privacidad`,
    `- Contact: ${baseUrl}/#contacto`,
    "",
    "## About the teacher",
    "",
    `${siteAuthor} teaches English and Spanish online with an empathetic, conversation-first approach. She speaks three languages fluently and focuses on helping learners overcome fear of speaking.`,
    "",
    "## Blog topics",
    "",
    "Language learning tips, speaking confidence, conversation practice, study habits, English and Spanish for everyday life and work.",
    "",
    "## Languages",
    "",
    "The site supports Spanish (default), English, and Polish via a language toggle. Blog posts are published per locale under /blog.",
    "",
    "## Optional",
    "",
    `- Sitemap: ${baseUrl}/sitemap.xml`,
    `- Default page title: ${metadata.title}`,
  ];

  return lines.join("\n");
}