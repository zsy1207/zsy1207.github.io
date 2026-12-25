import { BLOG_POST_MANIFEST } from "@/content/blog-posts/manifest"
import { NAV_ITEMS } from "@/content/navigation"
import type { Language, LocalizedText } from "@/content/types"

const SITE_NAME: LocalizedText = {
  en: "Shiyang (Zephyr) Zhou",
  zh: "周世扬",
}

const NOT_FOUND_TITLE: LocalizedText = {
  en: "Page not found",
  zh: "页面不存在",
}

const STATIC_ROUTE_TITLES = new Map<string, LocalizedText>([
  ...NAV_ITEMS.filter((item) => item.href !== "/").map(
    (item): [string, LocalizedText] => [item.href, item.title]
  ),
  ["/news", { en: "Timeline", zh: "时间线" }],
  ["/research", { en: "Research", zh: "研究" }],
])

const BLOG_POST_TITLES = new Map<string, LocalizedText>(
  BLOG_POST_MANIFEST.map((post): [string, LocalizedText] => [post.slug, post.title])
)

const BLOG_ROUTE_PREFIX = "/blogs/"

function formatDocumentTitle(pageTitle: string, language: Language): string {
  return `${pageTitle} · ${SITE_NAME[language]}`
}

function normalizePathname(pathname: string): string {
  if (pathname === "/") return "/"
  return pathname.replace(/\/+$/, "") || "/"
}

export const CHINESE_NOT_FOUND_TITLE = formatDocumentTitle(NOT_FOUND_TITLE.zh, "zh")

export function getChineseDocumentTitleMap(): Record<string, string> {
  const titles: Record<string, string> = { "/": SITE_NAME.zh }
  for (const [route, localized] of STATIC_ROUTE_TITLES) {
    titles[route] = formatDocumentTitle(localized.zh, "zh")
  }
  for (const [slug, localized] of BLOG_POST_TITLES) {
    titles[`${BLOG_ROUTE_PREFIX}${slug}`] = formatDocumentTitle(localized.zh, "zh")
  }
  return titles
}

export function resolveDocumentTitle(
  pathname: string | null | undefined,
  language: Language
): string {
  if (!pathname) {
    return formatDocumentTitle(NOT_FOUND_TITLE[language], language)
  }

  const normalized = normalizePathname(pathname)
  if (normalized === "/") {
    return SITE_NAME[language]
  }

  const staticTitle = STATIC_ROUTE_TITLES.get(normalized)
  if (staticTitle) {
    return formatDocumentTitle(staticTitle[language], language)
  }

  if (normalized.startsWith(BLOG_ROUTE_PREFIX)) {
    const rawSlug = normalized.slice(BLOG_ROUTE_PREFIX.length)
    if (rawSlug && !rawSlug.includes("/")) {
      try {
        const slug = decodeURIComponent(rawSlug)
        const postTitle = BLOG_POST_TITLES.get(slug)
        if (postTitle) {
          return formatDocumentTitle(postTitle[language], language)
        }
      } catch {
        // Malformed URI sequences fall through to the not-found title.
      }
    }
  }

  return formatDocumentTitle(NOT_FOUND_TITLE[language], language)
}
