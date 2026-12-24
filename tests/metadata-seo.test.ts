import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import React from "react"
import robots, { dynamic as robotsDynamic } from "../app/robots"
import sitemap, { dynamic as sitemapDynamic } from "../app/sitemap"
import { BLOG_POSTS } from "../content/blog-posts"
import { getPublicImageDimensions } from "../lib/image-dimensions"
import {
  DEFAULT_SITE_URL,
  DEFAULT_SOCIAL_IMAGE,
  SITE_NAME,
  SITE_URL,
  STATIC_ROUTES,
  resolveSiteUrl,
  resolveSocialImage,
} from "../lib/site-metadata"

Object.assign(globalThis, { React })

const PUBLIC_DIR = path.join(process.cwd(), "public")

test("public/favicon.svg adapts to dark mode while navbar SVG remains unchanged", () => {
  const faviconSvg = fs.readFileSync(path.join(PUBLIC_DIR, "favicon.svg"), "utf8")
  assert.match(faviconSvg, /<svg\b/, "favicon.svg must be a valid SVG")
  assert.match(
    faviconSvg,
    /@media\s*\(prefers-color-scheme:\s*dark\)/,
    "favicon.svg must include a prefers-color-scheme: dark media query",
  )
  assert.match(faviconSvg, /path\s*\{\s*fill:\s*#0f1218;/, "favicon.svg must set dark fill for light tabs")
  assert.match(faviconSvg, /fill:\s*#f8fafc;/, "favicon.svg must switch to light fill for dark tabs")

  const navbarSvg = fs.readFileSync(path.join(PUBLIC_DIR, "weather-icons-59-svgrepo-com.svg"), "utf8")
  assert.doesNotMatch(
    navbarSvg,
    /prefers-color-scheme/,
    "navbar weather-icons-59-svgrepo-com.svg must not use prefers-color-scheme to avoid double-inversion with dark:invert",
  )
})

test("public/apple-touch-icon.png and default social image exist with expected dimensions and formats", () => {
  assert.deepEqual(getPublicImageDimensions("/apple-touch-icon.png"), { width: 180, height: 180 })
  assert.deepEqual(getPublicImageDimensions(DEFAULT_SOCIAL_IMAGE.url), {
    width: DEFAULT_SOCIAL_IMAGE.width,
    height: DEFAULT_SOCIAL_IMAGE.height,
  })
  assert.match(
    DEFAULT_SOCIAL_IMAGE.url,
    /\.(png|jpe?g)$/i,
    "default social preview image must use PNG or JPEG for crawler compatibility",
  )
})

test("resolveSocialImage resolves local dimensions and falls back to default image", () => {
  assert.deepEqual(resolveSocialImage("/blog/blog1.png", "Guide"), {
    url: "/blog/blog1.png",
    width: 1376,
    height: 768,
    alt: "Guide",
  })
  assert.deepEqual(resolveSocialImage(undefined, "Fallback"), { ...DEFAULT_SOCIAL_IMAGE })
})

test("resolveSiteUrl defaults to shiyangzhou.com and normalizes deployment env overrides", () => {
  assert.equal(DEFAULT_SITE_URL, "https://shiyangzhou.com")
  assert.equal(resolveSiteUrl({}), "https://shiyangzhou.com")
  assert.equal(resolveSiteUrl({ SITE_URL: "https://shiyangzhou.com/" }), "https://shiyangzhou.com")
  assert.equal(
    resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: "https://preview.shiyangzhou.com///" }),
    "https://preview.shiyangzhou.com",
  )
  assert.equal(
    resolveSiteUrl({
      SITE_URL: "https://shiyangzhou.com",
      NEXT_PUBLIC_SITE_URL: "https://other.example.com",
    }),
    "https://shiyangzhou.com",
  )
  assert.throws(() => resolveSiteUrl({ SITE_URL: "not-a-url" }), /Invalid SITE_URL/)
  assert.throws(() => resolveSiteUrl({ SITE_URL: "ftp://shiyangzhou.com" }), /protocol must be/)
  assert.throws(() => resolveSiteUrl({ SITE_URL: "https://shiyangzhou.com/?foo=bar" }), /query strings/)
})

test("all active static routes define canonical, OpenGraph, and Twitter metadata", async () => {
  const [
    { metadata: homeMetadata },
    { metadata: resumeMetadata },
    { metadata: publicationsMetadata },
    { metadata: blogsMetadata },
    { metadata: projectsMetadata },
    { metadata: newsMetadata },
  ] = await Promise.all([
    import("../app/page"),
    import("../app/(routes)/resume/page"),
    import("../app/(routes)/publications/page"),
    import("../app/(routes)/blogs/page"),
    import("../app/(routes)/projects/page"),
    import("../app/(routes)/news/page"),
  ])

  const routeEntries = [
    ["/", homeMetadata],
    ["/resume", resumeMetadata],
    ["/publications", publicationsMetadata],
    ["/blogs", blogsMetadata],
    ["/projects", projectsMetadata],
    ["/news", newsMetadata],
  ] as const

  for (const [pathname, meta] of routeEntries) {
    assert.equal(meta.alternates?.canonical, pathname, `${pathname}: canonical mismatch`)
    assert.ok(meta.openGraph, `${pathname}: missing openGraph`)
    assert.equal(meta.openGraph.url, pathname, `${pathname}: openGraph.url mismatch`)
    assert.equal(meta.openGraph.siteName, SITE_NAME, `${pathname}: openGraph.siteName mismatch`)
    const ogImages = Array.isArray(meta.openGraph.images)
      ? meta.openGraph.images
      : meta.openGraph.images
        ? [meta.openGraph.images]
        : []
    assert.ok(ogImages.length > 0, `${pathname}: missing openGraph.images`)

    assert.ok(meta.twitter, `${pathname}: missing twitter metadata`)
    assert.equal(
      "card" in meta.twitter ? meta.twitter.card : undefined,
      "summary_large_image",
      `${pathname}: twitter.card mismatch`,
    )
    const twitterImages = Array.isArray(meta.twitter.images)
      ? meta.twitter.images
      : meta.twitter.images
        ? [meta.twitter.images]
        : []
    assert.ok(twitterImages.length > 0, `${pathname}: missing twitter.images`)
  }
})

test("blog post generateMetadata includes article social image and Twitter card", async () => {
  const { generateMetadata: generateBlogPostMetadata } = await import("../app/(routes)/blogs/[slug]/page")
  const meta = generateBlogPostMetadata({ params: { slug: "codex-remote-guide" } })
  assert.equal(meta.alternates?.canonical, "/blogs/codex-remote-guide")
  assert.ok(meta.openGraph, "blog post missing openGraph")
  assert.equal(meta.openGraph.siteName, SITE_NAME)
  const ogImages = Array.isArray(meta.openGraph.images) ? meta.openGraph.images : []
  assert.equal(ogImages.length, 1)
  assert.equal((ogImages[0] as { url: string }).url, "/blog/blog1.png")

  assert.ok(meta.twitter, "blog post missing twitter metadata")
  assert.equal("card" in meta.twitter ? meta.twitter.card : undefined, "summary_large_image")
  const twitterImages = Array.isArray(meta.twitter.images) ? meta.twitter.images : []
  assert.equal(twitterImages.length, 1)
  assert.equal((twitterImages[0] as { url: string }).url, "/blog/blog1.png")
})

test("sitemap and robots routes are force-static, exclude /research, and derive URLs from SITE_URL", () => {
  assert.equal(sitemapDynamic, "force-static")
  assert.equal(robotsDynamic, "force-static")

  const entries = sitemap()
  const urls = entries.map((entry) => entry.url)
  for (const route of STATIC_ROUTES) {
    const expectedUrl = route === "/" ? SITE_URL : `${SITE_URL}${route}`
    assert.ok(urls.includes(expectedUrl), `sitemap missing static route ${expectedUrl}`)
  }
  assert.ok(
    !urls.some((url) => url.endsWith("/research")),
    "sitemap must not advertise retired /research route",
  )
  for (const post of BLOG_POSTS) {
    const postUrl = `${SITE_URL}/blogs/${post.slug}`
    const match = entries.find((entry) => entry.url === postUrl)
    assert.ok(match, `sitemap missing blog post ${postUrl}`)
    assert.equal(match.lastModified, post.date, `sitemap lastModified mismatch for ${post.slug}`)
  }

  const robotsConfig = robots()
  assert.equal(robotsConfig.sitemap, `${SITE_URL}/sitemap.xml`)
  assert.deepEqual(robotsConfig.rules, { userAgent: "*", allow: "/" })

  const previousSiteUrl = process.env.SITE_URL
  try {
    process.env.SITE_URL = "https://preview.shiyangzhou.com/"
    const overrideEntries = sitemap()
    assert.equal(overrideEntries[0]?.url, "https://preview.shiyangzhou.com")
    assert.ok(
      overrideEntries.every((entry) => entry.url.startsWith("https://preview.shiyangzhou.com")),
      "sitemap entries must derive from SITE_URL override",
    )
    assert.equal(robots().sitemap, "https://preview.shiyangzhou.com/sitemap.xml")
  } finally {
    if (previousSiteUrl === undefined) {
      delete process.env.SITE_URL
    } else {
      process.env.SITE_URL = previousSiteUrl
    }
  }
})
