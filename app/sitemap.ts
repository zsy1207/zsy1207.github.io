import type { MetadataRoute } from "next"
import { BLOG_POSTS } from "@/content/blog-posts"
import { STATIC_ROUTES, resolveSiteUrl } from "@/lib/site-metadata"

export const dynamic = "force-static"

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = resolveSiteUrl()

  const staticEntries: MetadataRoute.Sitemap = STATIC_ROUTES.map((route) => ({
    url: route === "/" ? siteUrl : `${siteUrl}${route}`,
  }))

  const blogEntries: MetadataRoute.Sitemap = BLOG_POSTS.map((post) => ({
    url: `${siteUrl}/blogs/${post.slug}`,
    lastModified: post.date,
  }))

  return [...staticEntries, ...blogEntries]
}
