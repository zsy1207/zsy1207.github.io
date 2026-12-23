import assert from "node:assert/strict"
import test from "node:test"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import BlogPostRoute from "../app/(routes)/blogs/[slug]/page"
import { BlogPostBody } from "../components/blog-posts/blog-post-body"
import { getCodeBlockRegionLabel } from "../components/blog-posts/code-block"
import { getScrollableTableLabel } from "../components/blog-posts/scrollable-table"
import { BLOG_POSTS } from "../content/blog-posts"
import { LanguageProvider } from "../context/language-context"

;(globalThis as typeof globalThis & { React?: typeof React }).React = React

function renderBody(markdown: string) {
  return renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(BlogPostBody, { markdown }),
    ),
  )
}

function assertAccessibleTable(html: string) {
  const wrapperMatch = html.match(/<div([^>]*)><table/)
  assert.ok(wrapperMatch, `expected scrollable wrapper div around table: ${html}`)
  const wrapperAttrs = wrapperMatch[1]
  assert.match(wrapperAttrs, /\btabindex="0"/i)
  assert.match(wrapperAttrs, /\brole="region"/)
  assert.match(wrapperAttrs, /\baria-label="Scrollable table"/)
  assert.match(wrapperAttrs, /\bclass="[^"]*\bfocus-ring\b[^"]*"/)

  const thMatches = Array.from(html.matchAll(/<th\b([^>]*)>/g))
  assert.equal(thMatches.length, 2, "expected two table header cells")
  for (const match of thMatches) {
    assert.match(match[1], /\bscope="col"/)
  }

  assert.match(html, /<td\b[^>]*>.*?<code\b[^>]*>srun<\/code>.*?<\/td>/)
  assert.match(html, /<td\b[^>]*>Batch job<\/td>/)
}

test("BlogPostBody parses pipe tables in production and wraps them in a keyboard-focusable region with column header scope", () => {
  const markdown = [
    "| Command | Purpose |",
    "| --- | --- |",
    "| `srun` | Interactive job |",
    "| `sbatch` | Batch job |",
  ].join("\n")

  const html = renderBody(markdown)
  assertAccessibleTable(html)
})

test("BlogPostRoute renders pipe tables through the real server-rendered blog entry point", () => {
  const slug = "__test-table-post__"
  BLOG_POSTS.push({
    id: slug,
    slug,
    title: { en: "Table Test", zh: "表格测试" },
    date: "2026-04-18",
    tags: ["experience"],
    excerpt: { en: "Table test excerpt", zh: "表格测试摘要" },
    contentLanguage: "en",
    markdown: [
      "# Table Test",
      "",
      "| Command | Purpose |",
      "| --- | --- |",
      "| `srun` | Interactive job |",
      "| `sbatch` | Batch job |",
    ].join("\n"),
  })

  try {
    const html = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        null,
        React.createElement(BlogPostRoute, { params: { slug } }),
      ),
    )
    assertAccessibleTable(html)
  } finally {
    const index = BLOG_POSTS.findIndex((post) => post.slug === slug)
    if (index !== -1) BLOG_POSTS.splice(index, 1)
  }
})

test("getScrollableTableLabel returns localized region names", () => {
  assert.equal(getScrollableTableLabel("en"), "Scrollable table")
  assert.equal(getScrollableTableLabel("zh"), "可横向滚动的表格")
})

test("BlogPostBody renders fenced code blocks with focusable region semantics and clean fallback labels", () => {
  const markdown = [
    "```bash",
    "echo hello",
    "```",
    "",
    "```",
    "plain output",
    "```",
  ].join("\n")

  const html = renderBody(markdown)
  const preMatches = Array.from(html.matchAll(/<pre([^>]*)>/g))
  assert.equal(preMatches.length, 2, "expected two code blocks")

  assert.match(preMatches[0][1], /\btabindex="0"/i)
  assert.match(preMatches[0][1], /\brole="region"/)
  assert.match(preMatches[0][1], /\baria-label="bash code block"/)
  assert.match(preMatches[0][1], /\bclass="[^"]*\bfocus-ring\b[^"]*"/)

  assert.match(preMatches[1][1], /\btabindex="0"/i)
  assert.match(preMatches[1][1], /\brole="region"/)
  assert.match(preMatches[1][1], /\baria-label="Code block"/)
  assert.match(preMatches[1][1], /\bclass="[^"]*\bfocus-ring\b[^"]*"/)
})

test("getCodeBlockRegionLabel localizes labels and avoids repeating 'code'", () => {
  assert.equal(getCodeBlockRegionLabel("en", "bash"), "bash code block")
  assert.equal(getCodeBlockRegionLabel("zh", "bash"), "bash 代码块")
  assert.equal(getCodeBlockRegionLabel("en"), "Code block")
  assert.equal(getCodeBlockRegionLabel("zh"), "代码块")
  assert.equal(getCodeBlockRegionLabel("en", "   "), "Code block")
  assert.equal(getCodeBlockRegionLabel("zh", "   "), "代码块")
  assert.equal(getCodeBlockRegionLabel("en", "code"), "Code block")
  assert.equal(getCodeBlockRegionLabel("zh", "CODE"), "代码块")
})
