import assert from "node:assert/strict"
import test from "node:test"
import { filterBlogPosts } from "../lib/content-queries"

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
