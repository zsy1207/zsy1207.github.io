import assert from "node:assert/strict"
import test from "node:test"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { BlogsPage } from "../components/pages/blogs-page"
import { LanguageProvider } from "../context/language-context"
import { filterBlogPosts, getBlogTagSummary } from "../lib/content-queries"

;(globalThis as typeof globalThis & { React?: typeof React }).React = React

const posts = [
  {
    id: "ocean",
    date: "2025-12-31",
    title: { en: "Ocean observations", zh: "海洋观测" },
    excerpt: { en: "Field notes from a winter cruise.", zh: "冬季航次的现场记录。" },
    tags: ["experience"],
  },
  {
    id: "codex",
    date: "2026-04-17",
    title: { en: "Codex Remote Guide", zh: "Codex 远程指南" },
    excerpt: { en: "A practical HPC workflow.", zh: "高性能计算的实践工作流。" },
    tags: ["experience", "expression"],
  },
  {
    id: "climate",
    date: "2026-01-02",
    title: { en: "Climate notes", zh: "气候笔记" },
    excerpt: { en: "Interpreting ocean temperature changes.", zh: "理解海洋温度变化。" },
    tags: ["expression"],
  },
]

const postIds = (entries: typeof posts) => entries.map(({ id }) => id)

test("blog results are newest first across year boundaries, with stable order for equal dates", () => {
  const entries = [...posts, { ...posts[1], id: "same-date" }]
  const result = filterBlogPosts({ selectedTag: null, posts: entries })
  assert.deepEqual(postIds(result), ["codex", "same-date", "climate", "ocean"])
})

test("blog topic filters preserve newest-first order and reject unmatched tags", () => {
  assert.deepEqual(postIds(filterBlogPosts({ posts, selectedTag: "experience" })), ["codex", "ocean"])
  assert.deepEqual(postIds(filterBlogPosts({ posts, selectedTag: "expression" })), ["codex", "climate"])
  assert.deepEqual(filterBlogPosts({ posts, selectedTag: "unknown" }), [])
})

test("blog queries never reorder or modify the source collection", () => {
  const before = structuredClone(posts)
  const immutableOrder = Object.freeze([...posts])
  const result = filterBlogPosts({ selectedTag: null, posts: immutableOrder })
  assert.deepEqual(posts, before)
  assert.deepEqual(immutableOrder.map(({ id }) => id), ["ocean", "codex", "climate"])
  assert.notEqual(result, immutableOrder)
  assert.equal(result[0], posts[1])
})

test("an empty blog collection remains empty", () => {
  assert.deepEqual(filterBlogPosts({ posts: [], selectedTag: null }), [])
})

test("getBlogTagSummary hides filters for empty, single-post, and all-shared-tag collections", () => {
  assert.deepEqual(getBlogTagSummary([]), {
    totalCount: 0,
    tags: [],
    tagCounts: {},
    showFilters: false,
  })

  assert.deepEqual(getBlogTagSummary([posts[1]]), {
    totalCount: 1,
    tags: ["experience", "expression"],
    tagCounts: { experience: 1, expression: 1 },
    showFilters: false,
  })

  const allShared = [
    { ...posts[1], id: "a", tags: ["experience", "expression"] },
    { ...posts[1], id: "b", tags: ["expression", "experience", "experience"] },
  ]
  assert.deepEqual(getBlogTagSummary(allShared), {
    totalCount: 2,
    tags: ["experience", "expression"],
    tagCounts: { experience: 2, expression: 2 },
    showFilters: false,
  })
})

test("getBlogTagSummary enables filters with accurate per-tag counts when tags partition posts", () => {
  assert.deepEqual(getBlogTagSummary(posts), {
    totalCount: 3,
    tags: ["experience", "expression"],
    tagCounts: { experience: 2, expression: 2 },
    showFilters: true,
  })
})

test("BlogsPage hides filter chips and shows post count summary for single-post collections, and renders counted chips for partitioned collections", () => {
  const fullPosts = posts.map((post) => ({
    ...post,
    slug: post.id,
    contentLanguage: "en" as const,
  }))

  const singleHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(BlogsPage, { posts: [fullPosts[1]] }),
    ),
  )
  assert.doesNotMatch(singleHtml, /\baria-pressed=/)
  assert.match(singleHtml, /<span class="lang-en" lang="en">1 post<\/span><span class="lang-zh" lang="zh-CN">1 篇文章<\/span><\/p>/)

  const multiHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(BlogsPage, { posts: fullPosts }),
    ),
  )
  const groupMatch = multiHtml.match(/<div\b([^>]*\brole="group"[^>]*)>/)
  assert.ok(groupMatch, `expected tag filter group: ${multiHtml}`)
  assert.doesNotMatch(groupMatch[1], /\baria-label="/, `tag filter group must not emit hardcoded English aria-label before hydration: ${groupMatch[0]}`)
  const labelledByMatch = groupMatch[1].match(/\baria-labelledby="([^"]+)"/)
  assert.ok(labelledByMatch, `expected aria-labelledby on tag filter group before hydration: ${groupMatch[0]}`)
  const labelId = labelledByMatch[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  assert.match(
    multiHtml,
    new RegExp(
      `<span id="${labelId}" class="sr-only"><span class="lang-en" lang="en">Filter posts by tag</span><span class="lang-zh" lang="zh-CN">按标签筛选文章</span></span>`,
    ),
  )
  assert.match(multiHtml, /<span><span class="lang-en" lang="en">All<\/span><span class="lang-zh" lang="zh-CN">全部<\/span><\/span><span[^>]*>3<\/span>/)
  assert.match(multiHtml, /<span><span class="lang-en" lang="en">Experience<\/span><span class="lang-zh" lang="zh-CN">经验<\/span><\/span><span[^>]*>2<\/span>/)
  assert.match(multiHtml, /<span><span class="lang-en" lang="en">Expression<\/span><span class="lang-zh" lang="zh-CN">表达<\/span><\/span><span[^>]*>2<\/span>/)
})
