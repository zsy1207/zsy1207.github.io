import type { Metadata } from "next"
import { BlogsPage } from "@/components/pages/blogs-page"
import { BLOG_POSTS } from "@/content/blog-posts"
import { buildPageMetadata } from "@/lib/site-metadata"

export const metadata: Metadata = buildPageMetadata({
  title: "Blogs",
  description: "Research notes, practical guides, and ideas from Shiyang Zhou.",
  pathname: "/blogs",
})

export default function BlogsRoute() {
  const posts = BLOG_POSTS
    .map(({ id, slug, title, date, tags, excerpt, contentLanguage }) => ({
      id,
      slug,
      title,
      date,
      tags,
      excerpt,
      contentLanguage,
    }))

  return <BlogsPage posts={posts} />
}
