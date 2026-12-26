import assert from "node:assert/strict"
import test from "node:test"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { BlogsPage, getBlogFilterStatusMessage } from "../components/pages/blogs-page"
import { BLOG_POSTS } from "../content/blog-posts"
import { LanguageProvider } from "../context/language-context"

;(globalThis as typeof globalThis & { React?: typeof React }).React = React

test("getBlogFilterStatusMessage formats localized singular and plural counts with tag labels", () => {
  assert.equal(getBlogFilterStatusMessage("en", 1, "All"), "Showing 1 post for All.")
  assert.equal(getBlogFilterStatusMessage("en", 3, "All"), "Showing 3 posts for All.")
  assert.equal(getBlogFilterStatusMessage("en", 1, "Experience"), "Showing 1 post for Experience.")
  assert.equal(getBlogFilterStatusMessage("en", 2, "Expression"), "Showing 2 posts for Expression.")

  assert.equal(getBlogFilterStatusMessage("zh", 1, "全部"), "显示 1 篇文章（全部）。")
  assert.equal(getBlogFilterStatusMessage("zh", 3, "全部"), "显示 3 篇文章（全部）。")
  assert.equal(getBlogFilterStatusMessage("zh", 1, "经验"), "显示 1 篇文章（经验）。")
  assert.equal(getBlogFilterStatusMessage("zh", 2, "表达"), "显示 2 篇文章（表达）。")
})

test("getBlogFilterStatusMessage produces distinct messages for different tags with equal counts", () => {
  const experienceStatus = getBlogFilterStatusMessage("en", 1, "Experience")
  const expressionStatus = getBlogFilterStatusMessage("en", 1, "Expression")
  assert.notEqual(experienceStatus, expressionStatus)

  const zhExperienceStatus = getBlogFilterStatusMessage("zh", 1, "经验")
  const zhExpressionStatus = getBlogFilterStatusMessage("zh", 1, "表达")
  assert.notEqual(zhExperienceStatus, zhExpressionStatus)
})

test("getBlogFilterStatusMessage returns localized empty-state text for zero results", () => {
  assert.equal(getBlogFilterStatusMessage("en", 0, "All"), "No posts found.")
  assert.equal(getBlogFilterStatusMessage("en", 0, "Experience"), "No posts found.")
  assert.equal(getBlogFilterStatusMessage("zh", 0, "全部"), "未找到文章。")
  assert.equal(getBlogFilterStatusMessage("zh", 0, "经验"), "未找到文章。")
})

test("BlogsPage mounts a persistent empty sr-only status live region on initial render for single-post dataset", () => {
  const posts = BLOG_POSTS.map(({ markdown: _markdown, ...meta }) => meta)
  const html = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(BlogsPage, { posts }),
    ),
  )

  const statusMatches = Array.from(html.matchAll(/<p\b([^>]*\brole="status"[^>]*)>([\s\S]*?)<\/p>/g))
  assert.equal(statusMatches.length, 1, `expected exactly one role="status" paragraph: ${html}`)
  const [attrs, content] = [statusMatches[0][1], statusMatches[0][2]]
  assert.match(attrs, /\bclass="[^"]*\bsr-only\b[^"]*"/)
  assert.match(attrs, /\baria-live="polite"/)
  assert.match(attrs, /\baria-atomic="true"/)
  assert.match(attrs, /\blang="en"/)
  assert.equal(content, "")
})

test("BlogsPage renders visible filter chips and an empty persistent polite live region for a multi-post distinct-tag fixture", () => {
  const multiPosts = [
    {
      id: "codex-remote-guide",
      slug: "codex-remote-guide",
      date: "2026-04-17",
      tags: ["experience"],
      contentLanguage: "zh" as const,
      title: { en: "Codex Remote Guide", zh: "Codex 远程指南" },
      excerpt: { en: "A practical HPC workflow.", zh: "高性能计算的实践工作流。" },
    },
    {
      id: "climate-notes",
      slug: "climate-notes",
      date: "2026-01-02",
      tags: ["expression"],
      contentLanguage: "en" as const,
      title: { en: "Climate Notes", zh: "气候笔记" },
      excerpt: { en: "Interpreting ocean temperature changes.", zh: "理解海洋温度变化。" },
    },
  ]

  const html = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(BlogsPage, { posts: multiPosts }),
    ),
  )

  const groupMatch = html.match(/<div\b([^>]*\brole="group"[^>]*)>/)
  assert.ok(groupMatch, `expected tag filter group: ${html}`)
  assert.doesNotMatch(groupMatch[1], /\baria-label="/, `tag filter group must not emit hardcoded English aria-label before hydration: ${groupMatch[0]}`)
  const labelledByMatch = groupMatch[1].match(/\baria-labelledby="([^"]+)"/)
  assert.ok(labelledByMatch, `expected aria-labelledby on tag filter group before hydration: ${groupMatch[0]}`)
  const labelId = labelledByMatch[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  assert.match(
    html,
    new RegExp(
      `<span id="${labelId}" class="sr-only"><span class="lang-en" lang="en">Filter posts by tag</span><span class="lang-zh" lang="zh-CN">按标签筛选文章</span></span>`,
    ),
  )
  assert.match(html, /<button\b[^>]*aria-pressed="true"[^>]*>[\s\S]*?All[\s\S]*?<\/button>/)
  assert.match(html, /<button\b[^>]*aria-pressed="false"[^>]*>[\s\S]*?Experience[\s\S]*?<\/button>/)
  assert.match(html, /<button\b[^>]*aria-pressed="false"[^>]*>[\s\S]*?Expression[\s\S]*?<\/button>/)

  const statusMatches = Array.from(html.matchAll(/<p\b([^>]*\brole="status"[^>]*)>([\s\S]*?)<\/p>/g))
  assert.equal(statusMatches.length, 1, `expected exactly one role="status" paragraph: ${html}`)
  const [attrs, content] = [statusMatches[0][1], statusMatches[0][2]]
  assert.match(attrs, /\bclass="[^"]*\bsr-only\b[^"]*"/)
  assert.match(attrs, /\baria-live="polite"/)
  assert.match(attrs, /\baria-atomic="true"/)
  assert.match(attrs, /\blang="en"/)
  assert.equal(content, "")
})

test("BlogsPage keeps EmptyList free of live-region attributes when there are no posts", () => {
  const html = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(BlogsPage, { posts: [] }),
    ),
  )

  const statusMatches = Array.from(html.matchAll(/\brole="status"/g))
  assert.equal(statusMatches.length, 1, `expected only the persistent status live region: ${html}`)

  const emptyListMatch = html.match(/<p\b([^>]*)><span class="lang-en" lang="en">No posts found\.<\/span><span class="lang-zh" lang="zh-CN">未找到文章。<\/span><\/p>/)
  assert.ok(emptyListMatch, `expected EmptyList paragraph: ${html}`)
  assert.doesNotMatch(emptyListMatch[1], /\brole="status"/)
  assert.doesNotMatch(emptyListMatch[1], /\baria-live=/)
})

test("BlogsPage renders flush language mismatch badges and hover-gated ListEntry rows", () => {
  const multiPosts = [
    {
      id: "codex-remote-guide",
      slug: "codex-remote-guide",
      date: "2026-04-17",
      tags: ["experience"],
      contentLanguage: "zh" as const,
      title: { en: "Codex Remote Guide", zh: "Codex 远程指南" },
      excerpt: { en: "A practical HPC workflow.", zh: "高性能计算的实践工作流。" },
    },
    {
      id: "climate-notes",
      slug: "climate-notes",
      date: "2026-01-02",
      tags: ["expression"],
      contentLanguage: "en" as const,
      title: { en: "Climate Notes", zh: "气候笔记" },
      excerpt: { en: "Interpreting ocean temperature changes.", zh: "理解海洋温度变化。" },
    },
  ]

  const html = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(BlogsPage, { posts: multiPosts }),
    ),
  )

  for (const label of ["Chinese only", "仅英文"]) {
    const badgeMatch = html.match(new RegExp(`<span\\b([^>]*)>${label}</span>`))
    assert.ok(badgeMatch, `expected language badge "${label}": ${html}`)
    const classMatch = badgeMatch[1].match(/\bclass="([^"]+)"/)
    assert.ok(classMatch, `expected class attribute on "${label}" badge: ${badgeMatch[1]}`)
    const classes = classMatch[1].split(/\s+/)
    assert.ok(!classes.includes("ml-1"), `badge "${label}" must not include ml-1: ${classMatch[1]}`)
    assert.ok(classes.includes("py-1"), `badge "${label}" must include py-1: ${classMatch[1]}`)
    assert.ok(classes.includes("leading-tight"), `badge "${label}" must include leading-tight: ${classMatch[1]}`)
    assert.ok(!classes.includes("py-0.5"), `badge "${label}" must not include py-0.5: ${classMatch[1]}`)
    assert.ok(!classes.includes("leading-none"), `badge "${label}" must not include leading-none: ${classMatch[1]}`)
  }

  const entryLinks = Array.from(html.matchAll(/<a\b([^>]*href="\/blogs\/[^"]+"[^>]*)>/g))
  assert.equal(entryLinks.length, 2, `expected 2 ListEntry links: ${html}`)
  for (const match of entryLinks) {
    const classMatch = match[1].match(/\bclass="([^"]+)"/)
    assert.ok(classMatch, `expected class attribute on ListEntry link: ${match[1]}`)
    const classes = classMatch[1].split(/\s+/)
    assert.ok(classes.includes("rounded-lg"), `ListEntry link must use rounded-lg: ${classMatch[1]}`)
    assert.ok(classes.includes("duration-150"), `ListEntry link must use duration-150: ${classMatch[1]}`)
    assert.ok(
      classes.includes("[@media(hover:hover)]:hover:bg-secondary/50"),
      `ListEntry link must gate hover background with [@media(hover:hover)]: ${classMatch[1]}`,
    )
    assert.ok(!classes.includes("rounded-xl"), `ListEntry link must not use rounded-xl: ${classMatch[1]}`)
    assert.ok(!classes.includes("duration-200"), `ListEntry link must not use duration-200: ${classMatch[1]}`)
    assert.ok(!classes.includes("hover:bg-secondary/50"), `ListEntry link must not use ungated hover:bg-secondary/50: ${classMatch[1]}`)
  }
})
