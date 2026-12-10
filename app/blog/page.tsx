import type { Metadata } from "next";
import { BlogIndexView } from "@/components/blog/blog-index-view";
import { defaultBlogMetadata } from "@/lib/blog/seo";
import { getAllPosts } from "@/lib/blog/posts";
import { getLandingContent } from "@/lib/landing-content";
import { LOCALES } from "@/lib/locale";
import { getLocaleFromCookies } from "@/lib/locale-server";
import { siteUrl } from "@/lib/site-config";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocaleFromCookies();
  const { blogPage } = getLandingContent(locale);

  return {
    metadataBase: new URL(siteUrl),
    ...defaultBlogMetadata(blogPage.metadata.title, blogPage.metadata.description),
    robots: {
      index: true,
      follow: true,
      googleBot: { index: true, follow: true },
    },
  };
}

export default async function BlogPage() {
  const locale = await getLocaleFromCookies();
  const postsByLocale = await Promise.all(
    LOCALES.map(async (loc) => ({
      locale: loc,
      posts: await getAllPosts(loc),
    })),
  );

  const posts = postsByLocale.find((entry) => entry.locale === locale)?.posts ?? [];
  const otherLocaleGroups = postsByLocale.filter(
    (entry) => entry.locale !== locale && entry.posts.length > 0,
  );

  return (
    <BlogIndexView
      locale={locale}
      posts={posts}
      otherLocaleGroups={otherLocaleGroups}
    />
  );
}
