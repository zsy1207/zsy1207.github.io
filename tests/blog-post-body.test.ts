import assert from "node:assert/strict"
import test from "node:test"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import BlogPostRoute from "../app/(routes)/blogs/[slug]/page"
import { BlogPostBody, renderBlogPostBody } from "../components/blog-posts/blog-post-body"
import { getCodeBlockLabel } from "../components/blog-posts/code-block"
import { getScrollableTableLabel } from "../components/blog-posts/scrollable-table"
import { computeScrollFadeState } from "../components/blog-posts/use-horizontal-scroll-fade"
import { BLOG_POSTS } from "../content/blog-posts"
import { codexRemoteHpcGuidePost } from "../content/blog-posts/codex-remote-guide"
import { LanguageProvider } from "../context/language-context"
import { createHeadingSlugger, extractBlogHeadings, slugifyHeading } from "../lib/blog-toc"
import { tokenizeCode } from "../lib/syntax-highlight"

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

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function assertHiddenLabel(html: string, id: string, expectedLang: string, expectedText: string) {
  const pattern = new RegExp(
    `<span\\b([^>]*\\bid="${escapeRegExp(id)}"[^>]*)>${escapeRegExp(expectedText)}</span>`,
  )
  const match = html.match(pattern)
  assert.ok(match, `expected hidden label span #${id} with text "${expectedText}": ${html}`)
  assert.match(match[1], new RegExp(`\\blang="${escapeRegExp(expectedLang)}"`))
  assert.match(match[1], /\bhidden(?:=""|\b)/)
}

function assertAccessibleTable(html: string) {
  const wrapperMatch = html.match(/<div([^>]*)><table([^>]*)>/)
  assert.ok(wrapperMatch, `expected scrollable wrapper div around table: ${html}`)
  const wrapperAttrs = wrapperMatch[1]
  const tableAttrs = wrapperMatch[2]
  assert.match(wrapperAttrs, /\btabindex="0"/i)
  assert.match(wrapperAttrs, /\brole="region"/)
  assert.doesNotMatch(wrapperAttrs, /\blang=/)
  assert.doesNotMatch(tableAttrs, /\blang=/)
  assert.match(wrapperAttrs, /\bclass="[^"]*\bfocus-ring\b[^"]*"/)

  const labelledByMatch = wrapperAttrs.match(/\baria-labelledby="([^"]+)"/)
  assert.ok(labelledByMatch, `expected aria-labelledby on table wrapper: ${wrapperAttrs}`)
  assertHiddenLabel(html, labelledByMatch[1], "en", "Scrollable table")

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

test("BlogPostRoute preserves article contentLanguage while marking table and code UI labels in the active UI language", () => {
  const slug = "__test-table-post__"
  BLOG_POSTS.push({
    id: slug,
    slug,
    title: { en: "Table Test", zh: "表格测试" },
    date: "2026-04-18",
    tags: ["experience"],
    excerpt: { en: "Table test excerpt", zh: "表格测试摘要" },
    contentLanguage: "zh",
    markdown: [
      "# 表格测试",
      "",
      "| Command | Purpose |",
      "| --- | --- |",
      "| `srun` | Batch job |",
      "",
      "```bash",
      "echo hello",
      "```",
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
    assert.match(html, /<article\b[^>]*>[\s\S]*?<div\b[^>]*\blang="zh-CN"[^>]*>/)
    assertAccessibleTable(html)

    const preMatch = html.match(/<pre([^>]*)><code([^>]*)>/)
    assert.ok(preMatch, `expected code block pre element: ${html}`)
    assert.match(preMatch[1], /\btabindex="0"/i)
    assert.match(preMatch[1], /\brole="group"/)
    assert.doesNotMatch(preMatch[1], /\brole="region"/)
    assert.doesNotMatch(preMatch[1], /\blang=/)
    assert.doesNotMatch(preMatch[2], /\blang=/)

    const preLabelledBy = preMatch[1].match(/\baria-labelledby="([^"]+)"/)
    assert.ok(preLabelledBy, `expected aria-labelledby on pre element: ${preMatch[1]}`)
    assertHiddenLabel(html, preLabelledBy[1], "en", "bash code block")
  } finally {
    const index = BLOG_POSTS.findIndex((post) => post.slug === slug)
    if (index !== -1) BLOG_POSTS.splice(index, 1)
  }
})

test("getScrollableTableLabel returns localized region names", () => {
  assert.equal(getScrollableTableLabel("en"), "Scrollable table")
  assert.equal(getScrollableTableLabel("zh"), "可横向滚动的表格")
})

test("BlogPostBody renders fenced code blocks as keyboard-focusable non-landmark groups with language-tagged labels", () => {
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
  assert.match(preMatches[0][1], /\brole="group"/)
  assert.doesNotMatch(preMatches[0][1], /\brole="region"/)
  assert.doesNotMatch(preMatches[0][1], /\blang=/)
  assert.match(preMatches[0][1], /\bclass="[^"]*\bfocus-ring\b[^"]*"/)
  const firstLabelId = preMatches[0][1].match(/\baria-labelledby="([^"]+)"/)?.[1]
  assert.ok(firstLabelId, `expected aria-labelledby on first code block: ${preMatches[0][1]}`)
  assertHiddenLabel(html, firstLabelId, "en", "bash code block")

  assert.match(preMatches[1][1], /\btabindex="0"/i)
  assert.match(preMatches[1][1], /\brole="group"/)
  assert.doesNotMatch(preMatches[1][1], /\brole="region"/)
  assert.doesNotMatch(preMatches[1][1], /\blang=/)
  assert.match(preMatches[1][1], /\bclass="[^"]*\bfocus-ring\b[^"]*"/)
  const secondLabelId = preMatches[1][1].match(/\baria-labelledby="([^"]+)"/)?.[1]
  assert.ok(secondLabelId, `expected aria-labelledby on second code block: ${preMatches[1][1]}`)
  assertHiddenLabel(html, secondLabelId, "en", "Code block")
})

test("getCodeBlockLabel localizes labels and avoids repeating 'code'", () => {
  assert.equal(getCodeBlockLabel("en", "bash"), "bash code block")
  assert.equal(getCodeBlockLabel("zh", "bash"), "bash 代码块")
  assert.equal(getCodeBlockLabel("en"), "Code block")
  assert.equal(getCodeBlockLabel("zh"), "代码块")
  assert.equal(getCodeBlockLabel("en", "   "), "Code block")
  assert.equal(getCodeBlockLabel("zh", "   "), "代码块")
  assert.equal(getCodeBlockLabel("en", "code"), "Code block")
  assert.equal(getCodeBlockLabel("zh", "CODE"), "代码块")
})

test("BlogPostBody preserves GFM footnote IDs and accessibility attributes for round-trip navigation", () => {
  const markdown = ["## 章节标题", "", "正文[^met]", "", "[^met]: 参考资料"].join("\n")
  const html = renderBody(markdown)

  // Normal h2 retains visible heading styling
  const normalH2 = html.match(/<h2\b([^>]*)>章节标题<\/h2>/)
  assert.ok(normalH2, `expected normal h2 heading: ${html}`)
  assert.match(normalH2[1], /\bmt-10\b/)
  assert.doesNotMatch(normalH2[1], /\bsr-only\b/)

  // Footnote section heading preserves id="footnote-label" and stays sr-only
  const footnoteHeading = html.match(/<h2\b([^>]*)>Footnotes<\/h2>/)
  assert.ok(footnoteHeading, `expected GFM footnotes h2 heading: ${html}`)
  assert.match(footnoteHeading[1], /\bid="footnote-label"/)
  assert.match(footnoteHeading[1], /\bclass="sr-only"/)
  assert.doesNotMatch(footnoteHeading[1], /\bmt-10\b/)

  // Forward reference link preserves id, href, aria-describedby, and data-footnote-ref
  const refLink = html.match(/<a\b([^>]*\bhref="#user-content-fn-met"[^>]*)>1<\/a>/)
  assert.ok(refLink, `expected footnote forward link: ${html}`)
  assert.match(refLink[1], /\bid="user-content-fnref-met"/)
  assert.match(refLink[1], /\baria-describedby="footnote-label"/)
  assert.match(refLink[1], /\bdata-footnote-ref="true"/)

  // Footnote list item preserves target id="user-content-fn-met"
  const fnItem = html.match(/<li\b([^>]*\bid="user-content-fn-met"[^>]*)>/)
  assert.ok(fnItem, `expected footnote list item with target id: ${html}`)

  // Back-reference link targets #user-content-fnref-met and preserves aria-label and data-footnote-backref
  const backLink = html.match(/<a\b([^>]*\bhref="#user-content-fnref-met"[^>]*)>↩<\/a>/)
  assert.ok(backLink, `expected footnote back-reference link: ${html}`)
  assert.match(backLink[1], /\baria-label="Back to reference 1"/)
  assert.match(backLink[1], /\bdata-footnote-backref=""/)
  assert.match(backLink[1], /\bclass="[^"]*\bdata-footnote-backref\b[^"]*"/)
})

test("build-time syntax highlighter tokenizes powershell, bash, ssh-config, and md blocks in codex-remote-guide", () => {
  const psTokens = tokenizeCode('ssh-keygen -t ed25519 -C "my-pc"', "powershell").flat()
  assert.ok(psTokens.some((t) => t.type === "keyword" && t.value === "ssh-keygen"))
  assert.ok(psTokens.some((t) => t.type === "flag" && t.value === "-t"))
  assert.ok(psTokens.some((t) => t.type === "string" && t.value === '"my-pc"'))

  const bashTokens = tokenizeCode('export HTTP_PROXY="$http_proxy"\nchmod 700 ~/.ssh', "bash").flat()
  assert.ok(bashTokens.some((t) => t.type === "keyword" && t.value === "export"))
  assert.ok(bashTokens.some((t) => t.type === "variable" && t.value === "HTTP_PROXY"))
  assert.ok(bashTokens.some((t) => t.type === "number" && t.value === "700"))

  const sshTokens = tokenizeCode('Host xxx\n  Port 22\n  TCPKeepAlive yes', "ssh-config").flat()
  assert.ok(sshTokens.some((t) => t.type === "keyword" && t.value === "Host"))
  assert.ok(sshTokens.some((t) => t.type === "number" && t.value === "22"))
  assert.ok(sshTokens.some((t) => t.type === "flag" && t.value === "yes"))

  const mdTokens = tokenizeCode("## Slurm workflow\n- Use `srun`\n```bash\n#SBATCH --nodes=1\n```", "md").flat()
  assert.ok(mdTokens.some((t) => t.type === "keyword" && t.value.includes("Slurm workflow")))
  assert.ok(mdTokens.some((t) => t.type === "flag" && t.value === "`srun`"))
  assert.ok(mdTokens.some((t) => t.type === "comment" && t.value.includes("#SBATCH")))

  const html = renderBody(codexRemoteHpcGuidePost.markdown)
  const codeBlocks = Array.from(html.matchAll(/<pre\b[^>]*><code\b[^>]*>([\s\S]*?)<\/code><\/pre>/g))
  assert.ok(codeBlocks.length >= 10, "expected all fenced code blocks in codex-remote-guide")
  for (const [, inner] of codeBlocks) {
    assert.match(inner, /class="tok-/, `expected highlighted syntax tokens inside code block: ${inner.slice(0, 120)}`)
  }
})

test("computeScrollFadeState reports none, right, both, and left states accurately", () => {
  assert.equal(computeScrollFadeState(0, 500, 500), "none")
  assert.equal(computeScrollFadeState(0, 500, 501), "none")
  assert.equal(computeScrollFadeState(0, 500, 900), "right")
  assert.equal(computeScrollFadeState(120, 500, 900), "both")
  assert.equal(computeScrollFadeState(400, 500, 900), "left")
})

test("BlogPostBody generates deterministic heading IDs with anchor links, removes h5 remap, and formats codex-remote-guide headings and inline code", () => {
  assert.equal(slugifyHeading("2.1 生成密钥"), "2-1-生成密钥")
  const slugger = createHeadingSlugger()
  assert.equal(slugger("Setup"), "setup")
  assert.equal(slugger("Setup"), "setup-2")

  const collisionSlugger = createHeadingSlugger()
  assert.deepEqual(
    ["A", "A", "A-2"].map((heading) => collisionSlugger(heading)),
    ["a", "a-2", "a-2-2"],
  )

  const reverseCollisionSlugger = createHeadingSlugger()
  assert.deepEqual(
    ["A-2", "A", "A"].map((heading) => reverseCollisionSlugger(heading)),
    ["a-2", "a", "a-3"],
  )

  const collisionHtml = renderBody(["## A", "", "## A", "", "## A-2"].join("\n"))
  const collisionIds = Array.from(collisionHtml.matchAll(/<h2\b[^>]*\bid="([^"]+)"/g), (match) => match[1])
  assert.deepEqual(collisionIds, ["a", "a-2", "a-2-2"])
  assert.equal(new Set(collisionIds).size, collisionIds.length)
  for (const id of collisionIds) {
    assert.match(collisionHtml, new RegExp(`<a\\b[^>]*\\bhref="#${escapeRegExp(id)}"[^>]*>`))
  }

  const h5Html = renderBody("##### Deep Heading")
  assert.match(h5Html, /<h5>Deep Heading<\/h5>/)
  assert.doesNotMatch(h5Html, /<h2\b/)

  const guideHtml = renderBody(codexRemoteHpcGuidePost.markdown)
  assert.doesNotMatch(codexRemoteHpcGuidePost.markdown, /^#####\s+/m, "codex-remote-guide should not use ##### section headings")
  const h2Matches = Array.from(guideHtml.matchAll(/<h2\b([^>]*)>/g))
  assert.ok(h2Matches.length >= 8, "expected normalized h2 section headings")
  for (const [, attrs] of h2Matches) {
    const idMatch = attrs.match(/\bid="([^"]+)"/)
    assert.ok(idMatch, `expected deterministic id on h2: ${attrs}`)
    assert.match(guideHtml, new RegExp(`<a\\b[^>]*\\bhref="#${escapeRegExp(idMatch[1])}"[^>]*>`))
  }

  const h3Matches = Array.from(guideHtml.matchAll(/<h3\b([^>]*)>/g))
  assert.ok(h3Matches.length >= 4, "expected h3 subsection headings")
  for (const [, attrs] of h3Matches) {
    const idMatch = attrs.match(/\bid="([^"]+)"/)
    assert.ok(idMatch, `expected deterministic id on h3: ${attrs}`)
    assert.match(guideHtml, new RegExp(`<a\\b[^>]*\\bhref="#${escapeRegExp(idMatch[1])}"[^>]*>`))
  }

  for (const inlineCode of [
    "~/.codex/config.toml",
    "[features]",
    "remote_connections = true",
    "npm install -g @openai/codex@0.121.0",
    ".codex/auth.json",
    "~/.codex/auth.json",
  ]) {
    assert.match(
      guideHtml,
      new RegExp(`<code\\b[^>]*>${escapeRegExp(inlineCode)}</code>`),
      `expected ${inlineCode} to render as inline code`,
    )
  }
})

test("BlogPostBody adds target=_blank and rel=noopener noreferrer only for external http/https links", () => {
  const markdown = [
    "[External HTTPS](https://example.com/docs)",
    "[External HTTP](http://example.com/docs)",
    "[Internal](/blogs)",
    "[Hash](#section)",
    "[Mail](mailto:test@example.com)",
  ].join("\n\n")

  const html = renderBody(markdown)
  assert.match(html, /<a\b[^>]*href="https:\/\/example\.com\/docs"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/)
  assert.match(html, /<a\b[^>]*href="http:\/\/example\.com\/docs"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/)

  const internalLink = html.match(/<a\b([^>]*href="\/blogs"[^>]*)>/)
  assert.ok(internalLink)
  assert.doesNotMatch(internalLink[1], /\btarget=/)
  assert.doesNotMatch(internalLink[1], /\brel=/)

  const hashLink = html.match(/<a\b([^>]*href="#section"[^>]*)>/)
  assert.ok(hashLink)
  assert.doesNotMatch(hashLink[1], /\btarget=/)
  assert.doesNotMatch(hashLink[1], /\brel=/)

  const mailLink = html.match(/<a\b([^>]*href="mailto:test@example\.com"[^>]*)>/)
  assert.ok(mailLink)
  assert.doesNotMatch(mailLink[1], /\btarget=/)
  assert.doesNotMatch(mailLink[1], /\brel=/)
})

test("BlogPostBody keeps inline and linked images phrasing-safe while unwrapping standalone images into the lightbox figure", () => {
  const inlineHtml = renderBody("Before ![inline example](/blog/blog1.webp) after")
  assert.match(inlineHtml, /^<p\b[^>]*>Before <img\b[^>]*alt="inline example"[^>]*\/> after<\/p>$/)
  assert.doesNotMatch(inlineHtml, /<figure\b|<button\b|<dialog\b/)

  const linkedHtml = renderBody("[![linked example](/blog/blog1.webp)](https://example.com/docs)")
  assert.match(
    linkedHtml,
    /^<p\b[^>]*><a\b[^>]*href="https:\/\/example\.com\/docs"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*><img\b[^>]*alt="linked example"[^>]*\/><\/a><\/p>$/,
  )
  assert.doesNotMatch(linkedHtml, /<figure\b|<button\b|<dialog\b/)

  const inlineLinkedHtml = renderBody("Before [![inline linked](/blog/blog1.webp)](https://example.com/docs) after")
  assert.match(
    inlineLinkedHtml,
    /^<p\b[^>]*>Before <a\b[^>]*href="https:\/\/example\.com\/docs"[^>]*><img\b[^>]*alt="inline linked"[^>]*\/><\/a> after<\/p>$/,
  )
  assert.doesNotMatch(inlineLinkedHtml, /<figure\b|<button\b|<dialog\b/)

  const standaloneHtml = renderBody("![standalone example](/blog/blog1.webp)")
  assert.doesNotMatch(standaloneHtml, /^<p\b/)
  assert.match(standaloneHtml, /^<figure\b[\s\S]*<button\b[\s\S]*<img\b[^>]*alt="standalone example"[^>]*\/>[\s\S]*<dialog\b[\s\S]*<\/figure>$/i)
  assert.match(standaloneHtml, /<img\b[^>]*fetchpriority="high"/i)

  const mixedHtml = renderBody(
    [
      "![lead image](/blog/blog1.webp)",
      "",
      "Before ![inline follow-up](/blog/blog1.webp) after",
    ].join("\n"),
  )
  const imgs = Array.from(mixedHtml.matchAll(/<img\b([^>]*)>/g), (match) => match[1])
  assert.equal(imgs.length, 2)
  assert.match(imgs[0], /\bfetchpriority="high"/i)
  assert.doesNotMatch(imgs[0], /\bloading="lazy"/i)
  assert.doesNotMatch(imgs[1], /\bfetchpriority=/i)
  assert.match(imgs[1], /\bloading="lazy"/i)
})

test("BlogPostBody applies dark-mode brightness and contrast filter utilities to Markdown images", () => {
  const html = renderBody("![Remote workflow diagram](/blog/blog1.webp)")
  const imgMatch = html.match(/<img\b([^>]*)>/)
  assert.ok(imgMatch, `expected img element: ${html}`)

  const classMatch = imgMatch[1].match(/\bclass="([^"]+)"/)
  assert.ok(classMatch, `expected class attribute on img element: ${imgMatch[1]}`)
  const classes = classMatch[1].split(/\s+/)
  assert.ok(classes.includes("dark:brightness-[0.9]"), `expected dark:brightness-[0.9] class: ${classMatch[1]}`)
  assert.ok(classes.includes("dark:contrast-[1.03]"), `expected dark:contrast-[1.03] class: ${classMatch[1]}`)
  assert.match(imgMatch[1], /\bsrc="\/blog\/blog1\.webp"/)
  assert.match(imgMatch[1], /\balt="Remote workflow diagram"/)
})

test("rehypeBlogHeadings reserves pre-existing GFM footnote IDs so rendered anchors and TOC extraction stay unique", () => {
  const markdown = [
    "## Footnote label",
    "",
    "## A &amp; B",
    "",
    "### User content fn 1",
    "",
    "Body text[^1]",
    "",
    "[^1]: Reference note",
  ].join("\n")

  const extracted = extractBlogHeadings(markdown)
  assert.deepEqual(extracted, [
    { id: "footnote-label-2", text: "Footnote label", level: 2 },
    { id: "a-b", text: "A & B", level: 2 },
    { id: "user-content-fn-1-2", text: "User content fn 1", level: 3 },
  ])

  const rendered = renderBlogPostBody(markdown)
  assert.deepEqual(rendered.headings, extracted)

  const html = renderToStaticMarkup(
    React.createElement(LanguageProvider, null, rendered.content),
  )

  // All id attributes across the entire rendered HTML must be unique
  const allIds = Array.from(html.matchAll(/\bid="([^"]+)"/g), (match) => match[1])
  assert.equal(
    new Set(allIds).size,
    allIds.length,
    `expected unique IDs across rendered document, got: ${allIds.join(", ")}`,
  )

  // Normal heading avoids colliding with GFM's sr-only #footnote-label
  assert.match(html, /<h2\b[^>]*\bid="footnote-label-2"[^>]*>Footnote label<\/h2>/)
  assert.match(html, /<a\b[^>]*\bhref="#footnote-label-2"[^>]*>/)

  // Character-reference heading matches TOC ID
  assert.match(html, /<h2\b[^>]*\bid="a-b"[^>]*>A &amp; B<\/h2>/)
  assert.match(html, /<a\b[^>]*\bhref="#a-b"[^>]*>/)

  // Heading matching footnote <li> ID also avoids collision
  assert.match(html, /<h3\b[^>]*\bid="user-content-fn-1-2"[^>]*>User content fn 1<\/h3>/)
  assert.match(html, /<a\b[^>]*\bhref="#user-content-fn-1-2"[^>]*>/)

  // GFM footnote sr-only heading, forward ref, and target item remain intact
  assert.match(html, /<h2\b[^>]*\bid="footnote-label"[^>]*\bclass="sr-only"[^>]*>Footnotes<\/h2>/)
  assert.match(html, /<a\b[^>]*\bhref="#user-content-fn-1"[^>]*\baria-describedby="footnote-label"[^>]*>1<\/a>/)
  assert.match(html, /<li\b[^>]*\bid="user-content-fn-1"[^>]*>/)
})
