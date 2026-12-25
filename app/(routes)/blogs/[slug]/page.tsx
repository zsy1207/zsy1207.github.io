import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { BlogPostPage } from "@/components/blog-posts/blog-post-page"
import { renderBlogPostBody } from "@/components/blog-posts/blog-post-body"
import { BLOG_POSTS } from "@/content/blog-posts"
import { SITE_NAME, resolveSocialImage } from "@/lib/site-metadata"

interface BlogPostRouteProps {
  params: { slug: string }
}

export const dynamicParams = false

export function generateStaticParams() {
  return BLOG_POSTS.map(({ slug }) => ({ slug }))
}

function getPost(slug: string) {
  const post = BLOG_POSTS.find((entry) => entry.slug === slug)
  if (!post) notFound()
  return post
}

export function generateMetadata({ params }: BlogPostRouteProps): Metadata {
  const post = getPost(params.slug)
  const socialImage = resolveSocialImage(post.socialImage, post.title.en)
  return {
    title: post.title.en,
    description: post.excerpt.en,
    alternates: { canonical: `/blogs/${post.slug}` },
    openGraph: {
      type: "article",
      siteName: SITE_NAME,
      title: post.title.en,
      description: post.excerpt.en,
      url: `/blogs/${post.slug}`,
      publishedTime: post.date,
      tags: post.tags,
      images: [socialImage],
    },
    twitter: {
      card: "summary_large_image",
      title: post.title.en,
      description: post.excerpt.en,
      images: [socialImage],
    },
  }
}

export default function BlogPostRoute({ params }: BlogPostRouteProps) {
  const post = getPost(params.slug)
  const { headings, content } = renderBlogPostBody(post.markdown, {
    prioritizeLeadImage: post.prioritizeLeadImage,
  })
  return (
    <BlogPostPage
      date={post.date}
      tags={post.tags}
      contentLanguage={post.contentLanguage}
      headings={headings}
    >
      {content}
    </BlogPostPage>
  )
}
