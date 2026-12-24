import type { MetadataRoute } from "next"
import { BLOG_POSTS } from "@/content/blog-posts"
import { SITE_URL, STATIC_ROUTES } from "@/lib/site-metadata"

export const dynamic = "force-static"

export default function sitemap(): MetadataRoute.Sitemap {
  const staticEntries: MetadataRoute.Sitemap = STATIC_ROUTES.map((route) => ({
    url: route === "/" ? SITE_URL : `${SITE_URL}${route}`,
  }))

  const blogEntries: MetadataRoute.Sitemap = BLOG_POSTS.map((post) => ({
    url: `${SITE_URL}/blogs/${post.slug}`,
    lastModified: post.date,
  }))

  return [...staticEntries, ...blogEntries]
}
