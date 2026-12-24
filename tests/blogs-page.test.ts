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

test("BlogsPage mounts a persistent empty sr-only status live region on initial render", () => {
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

  const emptyListMatch = html.match(/<p\b([^>]*)>No posts found\.<\/p>/)
  assert.ok(emptyListMatch, `expected EmptyList paragraph: ${html}`)
  assert.doesNotMatch(emptyListMatch[1], /\brole="status"/)
  assert.doesNotMatch(emptyListMatch[1], /\baria-live=/)
})
