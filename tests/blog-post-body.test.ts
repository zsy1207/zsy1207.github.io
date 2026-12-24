import assert from "node:assert/strict"
import test from "node:test"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import BlogPostRoute from "../app/(routes)/blogs/[slug]/page"
import { BlogPostBody } from "../components/blog-posts/blog-post-body"
import { getCodeBlockLabel } from "../components/blog-posts/code-block"
import { getScrollableTableLabel } from "../components/blog-posts/scrollable-table"
import { BLOG_POSTS } from "../content/blog-posts"
import { LanguageProvider } from "../context/language-context"
import { createHeadingSlugger, extractBlogHeadings } from "../lib/blog-toc"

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

test("extractBlogHeadings skips fenced code blocks, maps h5 to level 2, and deduplicates slugs", () => {
  const markdown = [
    "# Article Title",
    "",
    "##### Overview",
    "",
    "~~~bash",
    "# comment",
    "## Not a heading in tilde fence",
    "~~~",
    "",
    "### Setup",
    "",
    "````md",
    "```bash",
    "#SBATCH --nodes=1",
    "```",
    "## Not a heading in four-backtick fence",
    "````",
    "",
    "#### Details",
    "",
    "## Setup",
    "",
    "##### Setup",
  ].join("\n")

  assert.deepEqual(extractBlogHeadings(markdown), [
    { id: "overview", text: "Overview", level: 2 },
    { id: "setup", text: "Setup", level: 3 },
    { id: "details", text: "Details", level: 4 },
    { id: "setup-2", text: "Setup", level: 2 },
    { id: "setup-3", text: "Setup", level: 2 },
  ])
})

test("BlogPostBody assigns matching anchor IDs and scroll margins for Codex guide headings", () => {
  const guide = BLOG_POSTS.find((post) => post.slug === "codex-remote-guide")
  assert.ok(guide, "expected codex-remote-guide post")

  const headings = extractBlogHeadings(guide.markdown)
  assert.equal(headings.length, 12, "expected 8 h5 sections (summary + 7 numbered) + 4 h3 subsections")
  assert.equal(headings.filter((heading) => heading.level === 2).length, 8)
  assert.equal(headings.filter((heading) => heading.level === 3).length, 4)
  assert.ok(
    headings.every((heading) => !heading.text.includes("Slurm workflow") && !heading.text.includes("SBATCH")),
    "fenced code headings and comments must be excluded",
  )

  const html = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(BlogPostRoute, { params: { slug: guide.slug } }),
    ),
  )

  // Compact TOC nav appears with localized heading and contentLanguage on the list
  assert.match(html, /<nav\b[^>]*aria-labelledby="[^"]+"[^>]*>[\s\S]*?>On this page<\/p>/)
  assert.match(html, /<ol\b[^>]*lang="zh-CN"[^>]*>/)

  // Every extracted heading has a matching TOC link and an anchored heading element with scroll-mt-24
  for (const heading of headings) {
    assert.match(html, new RegExp(`<a\\b[^>]*href="#${escapeRegExp(heading.id)}"[^>]*>`))
    const tag = `h${heading.level}`
    assert.match(
      html,
      new RegExp(`<${tag}\\b[^>]*id="${escapeRegExp(heading.id)}"[^>]*class="[^"]*\\bscroll-mt-24\\b[^"]*"`),
    )
  }
})

test("BlogPostRoute omits the table of contents when an article has fewer than three headings", () => {
  const slug = "__test-short-post__"
  BLOG_POSTS.push({
    id: slug,
    slug,
    title: { en: "Short Post", zh: "短文" },
    date: "2026-04-19",
    tags: ["experience"],
    excerpt: { en: "Short excerpt", zh: "短文摘要" },
    contentLanguage: "en",
    markdown: ["# Short Post", "", "## First", "", "Body", "", "## Second", "", "Body"].join("\n"),
  })

  try {
    const html = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        null,
        React.createElement(BlogPostRoute, { params: { slug } }),
      ),
    )
    assert.doesNotMatch(html, /<article\b[\s\S]*?<nav\b/)
    assert.match(html, /<h2\b[^>]*id="first"/)
    assert.match(html, /<h2\b[^>]*id="second"/)
  } finally {
    const index = BLOG_POSTS.findIndex((post) => post.slug === slug)
    if (index !== -1) BLOG_POSTS.splice(index, 1)
  }
})

test("BlogPostRoute and extractBlogHeadings match TOC and rendered heading IDs for character references", () => {
  const slug = "__test-character-references__"
  const markdown = [
    "# Character Reference Headings",
    "",
    "## A &amp; B",
    "",
    "Body 1",
    "",
    "### Setup &mdash; Part 1",
    "",
    "Body 2",
    "",
    "#### Notes &#39;Alpha&#39; &amp; &#x26; Beta",
    "",
    "Body 3",
    "",
    "##### C&lt;T&gt; &copy; 2026",
    "",
    "Body 4",
  ].join("\n")

  const expectedHeadings = [
    { id: "a-b", text: "A & B", level: 2 as const },
    { id: "setup-part-1", text: "Setup \u2014 Part 1", level: 3 as const },
    { id: "notes-alpha-beta", text: "Notes 'Alpha' & & Beta", level: 4 as const },
    { id: "c-t-2026", text: "C<T> \u00a9 2026", level: 2 as const },
  ]

  assert.deepEqual(extractBlogHeadings(markdown), expectedHeadings)

  BLOG_POSTS.push({
    id: slug,
    slug,
    title: { en: "Character Reference Headings", zh: "字符引用标题" },
    date: "2026-04-19",
    tags: ["experience"],
    excerpt: { en: "Character reference test", zh: "字符引用测试" },
    contentLanguage: "en",
    markdown,
  })

  try {
    const html = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        null,
        React.createElement(BlogPostRoute, { params: { slug } }),
      ),
    )

    assert.match(html, /<nav\b[^>]*aria-labelledby="[^"]+"[^>]*>[\s\S]*?>On this page<\/p>/)
    for (const heading of expectedHeadings) {
      assert.match(
        html,
        new RegExp(`<a\\b[^>]*href="#${escapeRegExp(heading.id)}"[^>]*>`),
        `expected TOC link for #${heading.id}`,
      )
      const tag = `h${heading.level}`
      assert.match(
        html,
        new RegExp(`<${tag}\\b[^>]*id="${escapeRegExp(heading.id)}"[^>]*class="[^"]*\\bscroll-mt-24\\b[^"]*"`),
        `expected rendered <${tag} id="${heading.id}">`,
      )
    }
    assert.doesNotMatch(html, /id="a-amp-b"|href="#a-amp-b"/)
  } finally {
    const index = BLOG_POSTS.findIndex((post) => post.slug === slug)
    if (index !== -1) BLOG_POSTS.splice(index, 1)
  }
})

test("createHeadingSlugger avoids suffix collisions and respects reserved IDs", () => {
  const forward = createHeadingSlugger()
  assert.deepEqual([forward("A"), forward("A"), forward("A-2")], ["a", "a-2", "a-2-2"])

  const reverse = createHeadingSlugger()
  assert.deepEqual([reverse("A-2"), reverse("A"), reverse("A")], ["a-2", "a", "a-3"])

  const withReserved = createHeadingSlugger(["footnote-label", "user-content-fn-1"])
  assert.deepEqual(
    [withReserved("Footnote label"), withReserved("User content fn 1")],
    ["footnote-label-2", "user-content-fn-1-2"],
  )
})

test("BlogPostRoute and extractBlogHeadings reserve pre-existing GFM footnote IDs so TOC links and footnote anchors stay unique", () => {
  const slug = "__test-footnote-id-collision__"
  const markdown = [
    "# Footnote Collision Regression",
    "",
    "## Footnote label",
    "",
    "Body referencing a GFM footnote[^1].",
    "",
    "## User content fn 1",
    "",
    "Section whose raw slug collides with the GFM footnote item ID.",
    "",
    "## Summary",
    "",
    "Closing remarks.",
    "",
    "[^1]: Footnote explanation text.",
  ].join("\n")

  const expectedHeadings = [
    { id: "footnote-label-2", text: "Footnote label", level: 2 as const },
    { id: "user-content-fn-1-2", text: "User content fn 1", level: 2 as const },
    { id: "summary", text: "Summary", level: 2 as const },
  ]

  assert.deepEqual(extractBlogHeadings(markdown), expectedHeadings)

  BLOG_POSTS.push({
    id: slug,
    slug,
    title: { en: "Footnote Collision Regression", zh: "脚注冲突回归测试" },
    date: "2026-04-19",
    tags: ["experience"],
    excerpt: { en: "Footnote collision test", zh: "脚注冲突测试" },
    contentLanguage: "en",
    markdown,
  })

  try {
    const html = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        null,
        React.createElement(BlogPostRoute, { params: { slug } }),
      ),
    )

    // Every id attribute in the rendered document must be unique
    const ids = Array.from(html.matchAll(/\bid="([^"]+)"/g), (match) => match[1])
    assert.equal(new Set(ids).size, ids.length, `expected all rendered IDs to be unique, found: ${ids.join(", ")}`)

    // TOC links point to the deduplicated visible heading IDs
    assert.match(html, /<nav\b[^>]*aria-labelledby="[^"]+"[^>]*>[\s\S]*?>On this page<\/p>/)
    for (const heading of expectedHeadings) {
      assert.match(
        html,
        new RegExp(`<a\\b[^>]*href="#${escapeRegExp(heading.id)}"[^>]*>`),
        `expected TOC link for #${heading.id}`,
      )
      assert.match(
        html,
        new RegExp(`<h2\\b[^>]*id="${escapeRegExp(heading.id)}"[^>]*class="[^"]*\\bscroll-mt-24\\b[^"]*"[^>]*>${escapeRegExp(heading.text)}</h2>`),
        `expected visible heading #${heading.id}`,
      )
    }

    // GFM sr-only footnote heading keeps id="footnote-label" and is excluded from the TOC
    assert.match(html, /<h2\b[^>]*id="footnote-label"[^>]*class="sr-only"[^>]*>Footnotes<\/h2>/)
    assert.doesNotMatch(html, /<a\b[^>]*href="#footnote-label"/)

    // GFM footnote forward reference, target item, and back-reference remain intact
    const refLink = html.match(/<a\b([^>]*\bhref="#user-content-fn-1"[^>]*)>1<\/a>/)
    assert.ok(refLink, `expected footnote forward reference link: ${html}`)
    assert.match(refLink[1], /\bid="user-content-fnref-1"/)
    assert.match(refLink[1], /\baria-describedby="footnote-label"/)
    assert.match(refLink[1], /\bdata-footnote-ref="true"/)
    assert.match(html, /<li\b[^>]*id="user-content-fn-1"[^>]*>/)
    assert.match(html, /<a\b[^>]*href="#user-content-fnref-1"[^>]*data-footnote-backref=""[^>]*>↩<\/a>/)
  } finally {
    const index = BLOG_POSTS.findIndex((post) => post.slug === slug)
    if (index !== -1) BLOG_POSTS.splice(index, 1)
  }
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
