import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BlogPostView } from "@/components/blog/blog-post-view";
import { buildPostMetadata } from "@/lib/blog/seo";
import { getAllPostParams, getPostBySlugAnyLocale } from "@/lib/blog/posts";
import { siteUrl } from "@/lib/site-config";

type BlogPostPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateStaticParams() {
  const allParams = await getAllPostParams();
  return allParams.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({
  params,
}: BlogPostPageProps): Promise<Metadata> {
  const { slug } = await params;
  const found = await getPostBySlugAnyLocale(slug);

  if (!found) {
    return {
      metadataBase: new URL(siteUrl),
      title: "Post not found",
      robots: { index: false, follow: false },
    };
  }

  return {
    metadataBase: new URL(siteUrl),
    ...buildPostMetadata(found.post),
    robots: {
      index: true,
      follow: true,
      googleBot: { index: true, follow: true },
    },
  };
}

export default async function BlogPostPage({ params }: BlogPostPageProps) {
  const { slug } = await params;
  const found = await getPostBySlugAnyLocale(slug);

  if (!found) {
    notFound();
  }

  return <BlogPostView locale={found.locale} post={found.post} />;
}
