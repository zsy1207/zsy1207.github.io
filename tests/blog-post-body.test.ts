import assert from "node:assert/strict"
import test from "node:test"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { BlogPostBody } from "../components/blog-posts/blog-post-body"
import { getCodeBlockRegionLabel } from "../components/blog-posts/code-block"
import { getScrollableTableLabel } from "../components/blog-posts/scrollable-table"
import { LanguageProvider } from "../context/language-context"

;(globalThis as typeof globalThis & { React?: typeof React }).React = React

interface MdastNode {
  type: string
  value?: string
  children?: MdastNode[]
}

function parsePipeRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim())
}

function remarkPipeTables() {
  return (tree: MdastNode) => {
    if (!tree.children) return
    tree.children = tree.children.map((node) => {
      if (node.type !== "paragraph" || !node.children?.length) return node
      const text = node.children.map((child) => child.value ?? "").join("")
      const lines = text.split("\n").map((line) => line.trim()).filter(Boolean)
      if (lines.length < 3 || !lines[0].includes("|") || !/^\|?[\s:-]+(?:\|[\s:-]+)+\|?$/.test(lines[1])) {
        return node
      }

      const rows = [lines[0], ...lines.slice(2)].map((line) => ({
        type: "tableRow",
        children: parsePipeRow(line).map((cell) => ({
          type: "tableCell",
          children: [{ type: "text", value: cell }],
        })),
      }))

      return { type: "table", children: rows }
    })
  }
}

function renderBody(markdown: string, useTablePlugin = false) {
  return renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(BlogPostBody, {
        markdown,
        ...(useTablePlugin ? { remarkPlugins: [remarkPipeTables] } : {}),
      }),
    ),
  )
}

test("BlogPostBody renders Markdown tables inside a keyboard-focusable region with column header scope", () => {
  const markdown = [
    "| Command | Purpose |",
    "| --- | --- |",
    "| srun | Interactive job |",
    "| sbatch | Batch job |",
  ].join("\n")

  const html = renderBody(markdown, true)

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
