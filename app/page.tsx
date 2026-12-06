import type { Metadata } from "next";
import { BlogSection } from "@/components/blog/blog-section";
import { LandingPage } from "@/components/landing/landing-page";
import { JsonLd } from "@/components/seo/json-ld";
import { getLandingContent } from "@/lib/landing-content";
import { getLocaleFromCookies } from "@/lib/locale-server";
import { linkedLineToPlain } from "@/lib/seo/faq-plain";
import { homeJsonLd } from "@/lib/seo/json-ld";
import { siteName, siteUrl } from "@/lib/site-config";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocaleFromCookies();
  const { metadata } = getLandingContent(locale);

  return {
    metadataBase: new URL(siteUrl),
    // Absolute avoids double brand from root title template (`%s | Bilingual Boost`).
    title: { absolute: `${metadata.title} | ${siteName}` },
    description: metadata.description,
    alternates: {
      canonical: "/",
    },
    robots: {
      index: true,
      follow: true,
      googleBot: { index: true, follow: true },
    },
    openGraph: {
      title: `${metadata.title} | ${siteName}`,
      description: metadata.description,
      url: "/",
      siteName,
      locale,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: `${metadata.title} | ${siteName}`,
      description: metadata.description,
    },
  };
}

export default async function Home() {
  const locale = await getLocaleFromCookies();
  const { faqs } = getLandingContent(locale);
  const faqJsonLd = faqs.map((faq) => ({
    question: faq.question,
    answer: linkedLineToPlain(faq.answer),
  }));

  return (
    <>
      <JsonLd data={homeJsonLd(faqJsonLd)} />
      <LandingPage locale={locale} blogSection={<BlogSection locale={locale} />} />
    </>
  );
}
