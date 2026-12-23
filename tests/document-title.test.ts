import assert from "node:assert/strict"
import test from "node:test"
import { BLOG_POSTS } from "../content/blog-posts"
import { BLOG_POST_MANIFEST } from "../content/blog-posts/manifest"
import { resolveDocumentTitle } from "../lib/document-title"

test("keeps the lightweight blog title manifest in sync with BLOG_POSTS without markdown", () => {
  assert.deepEqual(
    BLOG_POST_MANIFEST.map(({ slug, title }) => ({ slug, title })),
    BLOG_POSTS.map(({ slug, title }) => ({ slug, title }))
  )
  for (const entry of BLOG_POST_MANIFEST) {
    assert.equal("markdown" in entry, false, `${entry.slug}: manifest entry must not include markdown`)
  }
})

test("resolves the localized site name for the home route", () => {
  assert.equal(resolveDocumentTitle("/", "en"), "Shiyang (Zephyr) Zhou")
  assert.equal(resolveDocumentTitle("/", "zh"), "周世扬")
})

test("resolves localized titles for all static routes", () => {
  const cases: [string, string, string][] = [
    ["/resume", "Resume · Shiyang (Zephyr) Zhou", "简历 · 周世扬"],
    ["/publications", "Publications · Shiyang (Zephyr) Zhou", "出版物 · 周世扬"],
    ["/blogs", "Blogs · Shiyang (Zephyr) Zhou", "博客 · 周世扬"],
    ["/projects", "Projects · Shiyang (Zephyr) Zhou", "项目 · 周世扬"],
    ["/news", "Timeline · Shiyang (Zephyr) Zhou", "时间线 · 周世扬"],
    ["/research", "Research · Shiyang (Zephyr) Zhou", "研究 · 周世扬"],
  ]

  for (const [pathname, expectedEn, expectedZh] of cases) {
    assert.equal(resolveDocumentTitle(pathname, "en"), expectedEn, `${pathname} (en)`)
    assert.equal(resolveDocumentTitle(pathname, "zh"), expectedZh, `${pathname} (zh)`)
  }
})

test("resolves localized titles for blog post routes", () => {
  assert.equal(
    resolveDocumentTitle("/blogs/codex-remote-guide", "en"),
    "Codex APP Remote HPC Guide · Shiyang (Zephyr) Zhou"
  )
  assert.equal(
    resolveDocumentTitle("/blogs/codex-remote-guide", "zh"),
    "Codex APP 远程连接HPC指南 · 周世扬"
  )
})

test("normalizes trailing slashes before route lookup", () => {
  assert.equal(resolveDocumentTitle("/blogs/", "en"), "Blogs · Shiyang (Zephyr) Zhou")
  assert.equal(resolveDocumentTitle("/blogs/", "zh"), "博客 · 周世扬")
  assert.equal(
    resolveDocumentTitle("/blogs/codex-remote-guide/", "en"),
    "Codex APP Remote HPC Guide · Shiyang (Zephyr) Zhou"
  )
  assert.equal(
    resolveDocumentTitle("/blogs/codex-remote-guide/", "zh"),
    "Codex APP 远程连接HPC指南 · 周世扬"
  )
  assert.equal(resolveDocumentTitle("/news///", "zh"), "时间线 · 周世扬")
})

test("falls back to the localized not-found title for unknown, missing, or empty paths", () => {
  const unknownPaths: (string | null | undefined)[] = [
    null,
    undefined,
    "",
    "/unknown",
    "/blogs/does-not-exist",
    "/blogs/codex-remote-guide/extra",
    "/blogs/%E0%A4%A",
  ]

  for (const pathname of unknownPaths) {
    assert.equal(
      resolveDocumentTitle(pathname, "en"),
      "Page not found · Shiyang (Zephyr) Zhou",
      `${String(pathname)} (en)`
    )
    assert.equal(
      resolveDocumentTitle(pathname, "zh"),
      "页面不存在 · 周世扬",
      `${String(pathname)} (zh)`
    )
  }
})
