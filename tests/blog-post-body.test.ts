import assert from "node:assert/strict"
import test from "node:test"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import BlogPostRoute from "../app/(routes)/blogs/[slug]/page"
import { getZoomedImageViewportLabel } from "../components/blog-posts/blog-image-lightbox"
import { BlogPostBody, renderBlogPostBody } from "../components/blog-posts/blog-post-body"
import { getCodeBlockLabel } from "../components/blog-posts/code-block"
import { getScrollableTableLabel } from "../components/blog-posts/scrollable-table"
import {
  attachHorizontalScrollFade,
  computeScrollFadeState,
  type ScrollFadeState,
} from "../components/blog-posts/use-horizontal-scroll-fade"
import { BLOG_POSTS } from "../content/blog-posts"
import { codexRemoteHpcGuidePost } from "../content/blog-posts/codex-remote-guide"
import type { BlogLeadImageLoading } from "../content/blog-posts/types"
import { LanguageProvider } from "../context/language-context"
import { createHeadingSlugger, extractBlogHeadings, slugifyHeading } from "../lib/blog-toc"
import { renderHighlightedCode, tokenizeCode } from "../lib/syntax-highlight"

;(globalThis as typeof globalThis & { React?: typeof React }).React = React

function renderBody(markdown: string, leadImageLoading?: BlogLeadImageLoading) {
  return renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(BlogPostBody, { markdown, leadImageLoading }),
    ),
  )
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function assertHiddenLabel(html: string, id: string, expectedEn: string, expectedZh: string) {
  const pattern = new RegExp(
    `<span\\b([^>]*\\bid="${escapeRegExp(id)}"[^>]*)><span class="lang-en" lang="en">${escapeRegExp(expectedEn)}</span><span class="lang-zh" lang="zh-CN">${escapeRegExp(expectedZh)}</span></span>`,
  )
  const match = html.match(pattern)
  assert.ok(match, `expected bilingual hidden label span #${id} with "${expectedEn}" / "${expectedZh}": ${html}`)
  assert.doesNotMatch(match[1], /\blang=/)
  assert.match(match[1], /\bclass="sr-only"/)
  assert.doesNotMatch(match[1], /\bhidden\b/)
  assert.doesNotMatch(match[1], /\baria-hidden=/)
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
  assertHiddenLabel(html, labelledByMatch[1], "Scrollable table", "可横向滚动的表格")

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
    assertHiddenLabel(html, preLabelledBy[1], "bash code block", "bash 代码块")
  } finally {
    const index = BLOG_POSTS.findIndex((post) => post.slug === slug)
    if (index !== -1) BLOG_POSTS.splice(index, 1)
  }
})

test("getScrollableTableLabel returns localized region names", () => {
  assert.equal(getScrollableTableLabel("en"), "Scrollable table")
  assert.equal(getScrollableTableLabel("zh"), "可横向滚动的表格")
})

test("getZoomedImageViewportLabel returns localized zoomed image viewport names", () => {
  assert.equal(getZoomedImageViewportLabel("en", "Architecture diagram"), "Scrollable zoomed image: Architecture diagram")
  assert.equal(getZoomedImageViewportLabel("zh", "架构图"), "可滚动的放大图片：架构图")
  assert.equal(getZoomedImageViewportLabel("en"), "Scrollable zoomed image")
  assert.equal(getZoomedImageViewportLabel("zh"), "可滚动的放大图片")
  assert.equal(getZoomedImageViewportLabel("en", "   "), "Scrollable zoomed image")
  assert.equal(getZoomedImageViewportLabel("zh", "   "), "可滚动的放大图片")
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
  assertHiddenLabel(html, firstLabelId, "bash code block", "bash 代码块")

  assert.match(preMatches[1][1], /\btabindex="0"/i)
  assert.match(preMatches[1][1], /\brole="group"/)
  assert.doesNotMatch(preMatches[1][1], /\brole="region"/)
  assert.doesNotMatch(preMatches[1][1], /\blang=/)
  assert.match(preMatches[1][1], /\bclass="[^"]*\bfocus-ring\b[^"]*"/)
  const secondLabelId = preMatches[1][1].match(/\baria-labelledby="([^"]+)"/)?.[1]
  assert.ok(secondLabelId, `expected aria-labelledby on second code block: ${preMatches[1][1]}`)
  assertHiddenLabel(html, secondLabelId, "Code block", "代码块")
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

test("renderHighlightedCode emits flat strings and spans without Fragment wrappers and preserves exact text", () => {
  function collectTextAndAssertNoFragments(node: React.ReactNode): string {
    if (typeof node === "string" || typeof node === "number") return String(node)
    if (node == null || typeof node === "boolean") return ""
    if (Array.isArray(node)) {
      return node.map(collectTextAndAssertNoFragments).join("")
    }
    if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
      assert.notEqual(node.type, React.Fragment, "renderHighlightedCode must not emit React.Fragment nodes")
      assert.equal(node.type, "span", "renderHighlightedCode elements must be <span> token wrappers")
      assert.notEqual(node.key, null, "highlighted <span> elements must have an explicit key")
      return collectTextAndAssertNoFragments(node.props.children)
    }
    return ""
  }

  const samples: Array<{ language: string; code: string }> = [
    {
      language: "powershell",
      code: [
        'ssh-keygen -t ed25519 -C "my-pc"',
        "",
        "Get-Service ssh-agent | Set-Service -StartupType Automatic",
        "ssh-add $env:USERPROFILE\\.ssh\\id_ed25519",
      ].join("\n"),
    },
    {
      language: "bash",
      code: [
        "# proxy setup",
        "export http_proxy=http://127.0.0.1:1080",
        'export HTTP_PROXY="$http_proxy"',
        "",
        "chmod 700 ~/.ssh",
      ].join("\n"),
    },
    {
      language: "ssh-config",
      code: [
        "Host xxx",
        "  HostName 10.1.2.3",
        "  Port 22",
        "  TCPKeepAlive yes",
        '  IdentityFile "C:\\Users\\me\\.ssh\\id_ed25519"',
      ].join("\n"),
    },
    {
      language: "md",
      code: [
        "## Slurm workflow",
        "",
        "- Use `srun` with **GPU** nodes",
        "```bash",
        "#SBATCH --nodes=1",
        "srun hostname",
        "```",
        "",
        "<note>",
      ].join("\n"),
    },
  ]

  for (const { language, code } of samples) {
    const rendered = renderHighlightedCode(code, language)
    assert.ok(Array.isArray(rendered), `expected flat ReactNode[] for ${language}`)
    const spanKeys = new Set<string>()
    for (const item of rendered) {
      assert.ok(
        typeof item === "string" || (React.isValidElement(item) && item.type === "span"),
        `expected top-level string or <span> in ${language} output`,
      )
      if (React.isValidElement(item) && item.key !== null) {
        assert.ok(!spanKeys.has(item.key), `duplicate span key ${item.key} in ${language}`)
        spanKeys.add(item.key)
      }
    }
    assert.equal(
      collectTextAndAssertNoFragments(rendered),
      code,
      `concatenated text mismatch for ${language}`,
    )
  }

  // Plain or unknown languages return the raw string directly
  assert.equal(renderHighlightedCode("plain\ntext"), "plain\ntext")
  assert.equal(renderHighlightedCode("plain\ntext", "unknown-lang"), "plain\ntext")
  assert.equal(renderHighlightedCode("", "bash"), "")
})

test("markdown tokenizer and BlogPostBody preserve nested fence trailing whitespace for lossless clipboard textContent", () => {
  function collectText(node: React.ReactNode): string {
    if (typeof node === "string" || typeof node === "number") return String(node)
    if (node == null || typeof node === "boolean") return ""
    if (Array.isArray(node)) return node.map(collectText).join("")
    if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
      assert.notEqual(node.type, React.Fragment, "must not emit React.Fragment nodes")
      return collectText(node.props.children)
    }
    return ""
  }

  function htmlToTextContent(fragment: string): string {
    return fragment
      .replace(/<[^>]+>/g, "")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#x27;|&#39;/g, "'")
      .replace(/&amp;/g, "&")
  }

  const backtickFence = "```bash  \t\necho hello\n```  \t"
  const backtickTokens = tokenizeCode(backtickFence, "md")
  assert.deepEqual(backtickTokens[0], [
    { type: "comment", value: "```" },
    { type: "variable", value: "bash" },
    { type: "plain", value: "  \t" },
  ])
  assert.deepEqual(backtickTokens[2], [
    { type: "comment", value: "```" },
    { type: "plain", value: "  \t" },
  ])
  assert.equal(collectText(renderHighlightedCode(backtickFence, "md")), backtickFence)

  const tildeFence = "~~~bash   \nprintf ok\n~~~   "
  const tildeTokens = tokenizeCode(tildeFence, "md")
  assert.deepEqual(tildeTokens[0], [
    { type: "comment", value: "~~~" },
    { type: "variable", value: "bash" },
    { type: "plain", value: "   " },
  ])
  assert.deepEqual(tildeTokens[2], [
    { type: "comment", value: "~~~" },
    { type: "plain", value: "   " },
  ])
  assert.equal(collectText(renderHighlightedCode(tildeFence, "md")), tildeFence)

  const markdown = [
    "````md",
    "",
    "```bash  \t",
    "echo hello",
    "```  \t",
    "",
    "",
    "~~~bash   ",
    "printf ok",
    "~~~   ",
    "",
    "````",
  ].join("\n")

  const expectedNormalizedText = [
    "```bash  \t",
    "echo hello",
    "```  \t",
    "",
    "~~~bash   ",
    "printf ok",
    "~~~   ",
  ].join("\n")

  const html = renderBody(markdown)
  const preMatch = html.match(/<pre\b[^>]*>([\s\S]*?)<\/pre>/)
  assert.ok(preMatch, `expected rendered <pre> block: ${html}`)
  assert.match(preMatch[1], /class="tok-comment"/)
  assert.match(preMatch[1], /class="tok-variable"/)
  assert.equal(
    htmlToTextContent(preMatch[1]),
    expectedNormalizedText,
    "rendered <pre> textContent (clipboard copy source) must match exact normalized code including nested fence trailing whitespace",
  )
})

test("computeScrollFadeState reports none, right, both, and left states accurately", () => {
  assert.equal(computeScrollFadeState(0, 500, 500), "none")
  assert.equal(computeScrollFadeState(0, 500, 501), "none")
  assert.equal(computeScrollFadeState(0, 500, 900), "right")
  assert.equal(computeScrollFadeState(120, 500, 900), "both")
  assert.equal(computeScrollFadeState(400, 500, 900), "left")
})

test("attachHorizontalScrollFade shares one ResizeObserver, avoids window.resize, coalesces scroll frames, and unobserves cleanly", () => {
  const globals = globalThis as unknown as {
    ResizeObserver?: typeof ResizeObserver
    window?: typeof window
    requestAnimationFrame?: typeof requestAnimationFrame
    cancelAnimationFrame?: typeof cancelAnimationFrame
  }
  const origResizeObserver = globals.ResizeObserver
  const origWindow = globals.window
  const origRAF = globals.requestAnimationFrame
  const origCAF = globals.cancelAnimationFrame

  interface MockResizeObserverInstance {
    callback: ResizeObserverCallback
    observed: Element[]
    unobserved: Element[]
    trigger: (targets: Element[]) => void
  }

  const observerInstances: MockResizeObserverInstance[] = []
  class MockResizeObserver {
    callback: ResizeObserverCallback
    observed: Element[] = []
    unobserved: Element[] = []
    constructor(callback: ResizeObserverCallback) {
      this.callback = callback
      observerInstances.push(this)
    }
    observe(target: Element) {
      this.observed.push(target)
    }
    unobserve(target: Element) {
      this.unobserved.push(target)
    }
    disconnect() {}
    trigger(targets: Element[]) {
      const entries = targets.map((target) => ({ target }) as ResizeObserverEntry)
      this.callback(entries, this as unknown as ResizeObserver)
    }
  }

  const windowResizeListeners: EventListener[] = []
  const fakeWindow = {
    addEventListener(type: string, listener: EventListener) {
      if (type === "resize") windowResizeListeners.push(listener)
    },
    removeEventListener(type: string, listener: EventListener) {
      if (type === "resize") {
        const idx = windowResizeListeners.indexOf(listener)
        if (idx !== -1) windowResizeListeners.splice(idx, 1)
      }
    },
  }

  let nextRafId = 1
  const pendingRafs = new Map<number, FrameRequestCallback>()
  const cancelledRafIds: number[] = []
  const fakeRAF = (cb: FrameRequestCallback) => {
    const id = nextRafId++
    pendingRafs.set(id, cb)
    return id
  }
  const fakeCAF = (id: number) => {
    cancelledRafIds.push(id)
    pendingRafs.delete(id)
  }
  const flushRafs = () => {
    const entries = Array.from(pendingRafs.entries())
    pendingRafs.clear()
    for (const [, cb] of entries) {
      cb(16)
    }
  }

  function createFakeElement(initial: { scrollLeft: number; clientWidth: number; scrollWidth: number }) {
    let geometryReads = 0
    const child = {} as Element
    const scrollListeners: Array<{ listener: EventListener; options?: AddEventListenerOptions | boolean }> = []
    const state = { ...initial, firstElementChild: child as Element | null }
    const el = {
      get scrollLeft() {
        geometryReads += 1
        return state.scrollLeft
      },
      set scrollLeft(v: number) {
        state.scrollLeft = v
      },
      get clientWidth() {
        geometryReads += 1
        return state.clientWidth
      },
      set clientWidth(v: number) {
        state.clientWidth = v
      },
      get scrollWidth() {
        geometryReads += 1
        return state.scrollWidth
      },
      set scrollWidth(v: number) {
        state.scrollWidth = v
      },
      get firstElementChild() {
        return state.firstElementChild
      },
      set firstElementChild(v: Element | null) {
        state.firstElementChild = v
      },
      addEventListener(type: string, listener: EventListener, options?: AddEventListenerOptions | boolean) {
        if (type === "scroll") scrollListeners.push({ listener, options })
      },
      removeEventListener(type: string, listener: EventListener) {
        if (type === "scroll") {
          const idx = scrollListeners.findIndex((entry) => entry.listener === listener)
          if (idx !== -1) scrollListeners.splice(idx, 1)
        }
      },
      dispatchScroll() {
        for (const entry of [...scrollListeners]) {
          entry.listener({} as Event)
        }
      },
      get geometryReads() {
        return geometryReads
      },
      get scrollListeners() {
        return scrollListeners
      },
      initialChild: child,
    }
    return el
  }

  try {
    globals.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver
    globals.window = fakeWindow as unknown as Window & typeof globalThis
    globals.requestAnimationFrame = fakeRAF
    globals.cancelAnimationFrame = fakeCAF

    const el1 = createFakeElement({ scrollLeft: 0, clientWidth: 300, scrollWidth: 700 })
    const el2 = createFakeElement({ scrollLeft: 0, clientWidth: 300, scrollWidth: 300 })
    const states1: ScrollFadeState[] = []
    const states2: ScrollFadeState[] = []

    const cleanup1 = attachHorizontalScrollFade(el1 as unknown as HTMLElement, (next) => states1.push(next))
    const cleanup2 = attachHorizontalScrollFade(el2 as unknown as HTMLElement, (next) => states2.push(next))

    // Single shared ResizeObserver observing both elements and their firstElementChild
    assert.equal(observerInstances.length, 1, "expected exactly one shared ResizeObserver instance")
    assert.equal(windowResizeListeners.length, 0, "expected zero window.resize listeners when ResizeObserver exists")
    assert.equal(el1.geometryReads, 0, "expected zero synchronous mount geometry reads on el1")
    assert.equal(el2.geometryReads, 0, "expected zero synchronous mount geometry reads on el2")
    assert.equal(el1.scrollListeners.length, 1)
    assert.deepEqual(el1.scrollListeners[0].options, { passive: true })

    const sharedObserver = observerInstances[0]
    assert.deepEqual(sharedObserver.observed, [
      el1 as unknown as Element,
      el1.initialChild,
      el2 as unknown as Element,
      el2.initialChild,
    ])

    // Initial ResizeObserver batch with both el1 and el1.firstElementChild deduplicates to one read per instance
    sharedObserver.trigger([
      el1 as unknown as Element,
      el1.initialChild,
      el2 as unknown as Element,
      el2.initialChild,
    ])
    assert.deepEqual(states1, ["right"])
    assert.deepEqual(states2, ["none"])
    assert.equal(el1.geometryReads, 3, "expected exactly one geometry read set (3 properties) for deduplicated batch")
    assert.equal(el2.geometryReads, 3)

    // Multiple scroll events within one frame coalesce into a single requestAnimationFrame update
    el1.scrollLeft = 50
    el1.dispatchScroll()
    el1.scrollLeft = 150
    el1.dispatchScroll()
    el1.scrollLeft = 200
    el1.dispatchScroll()
    assert.equal(pendingRafs.size, 1, "expected burst scroll events to coalesce into one pending animation frame")
    assert.equal(el1.geometryReads, 3, "expected no synchronous reads before animation frame flushes")

    flushRafs()
    assert.deepEqual(states1, ["right", "both"])
    assert.equal(el1.geometryReads, 6, "expected exactly one geometry read set when animation frame flushes")

    // Cleanup cancels pending rAF, removes scroll listener, and unobserves captured firstElementChild even if DOM changes
    el1.scrollLeft = 400
    el1.dispatchScroll()
    assert.equal(pendingRafs.size, 1)
    el1.firstElementChild = {} as Element
    cleanup1()

    assert.equal(pendingRafs.size, 0, "expected cleanup to cancel pending animation frame")
    assert.equal(cancelledRafIds.length, 1)
    assert.equal(el1.scrollListeners.length, 0, "expected cleanup to remove scroll listener")
    assert.deepEqual(sharedObserver.unobserved, [el1 as unknown as Element, el1.initialChild])

    // Stale observer notifications for cleaned-up element do not trigger updates
    sharedObserver.trigger([el1 as unknown as Element, el1.initialChild])
    assert.deepEqual(states1, ["right", "both"])
    assert.equal(el1.geometryReads, 6)

    cleanup2()
    assert.deepEqual(sharedObserver.unobserved, [
      el1 as unknown as Element,
      el1.initialChild,
      el2 as unknown as Element,
      el2.initialChild,
    ])
  } finally {
    globals.ResizeObserver = origResizeObserver
    globals.window = origWindow
    globals.requestAnimationFrame = origRAF
    globals.cancelAnimationFrame = origCAF
  }
})

test("attachHorizontalScrollFade retains all subscribers on shared targets and unobserves only when the last subscriber is removed", () => {
  const globals = globalThis as unknown as {
    ResizeObserver?: typeof ResizeObserver
    window?: typeof window
    requestAnimationFrame?: typeof requestAnimationFrame
    cancelAnimationFrame?: typeof cancelAnimationFrame
  }
  const origResizeObserver = globals.ResizeObserver
  const origWindow = globals.window
  const origRAF = globals.requestAnimationFrame
  const origCAF = globals.cancelAnimationFrame

  interface MockResizeObserverInstance {
    callback: ResizeObserverCallback
    observed: Element[]
    unobserved: Element[]
    trigger: (targets: Element[]) => void
  }

  const observerInstances: MockResizeObserverInstance[] = []
  class MockResizeObserver {
    callback: ResizeObserverCallback
    observed: Element[] = []
    unobserved: Element[] = []
    constructor(callback: ResizeObserverCallback) {
      this.callback = callback
      observerInstances.push(this)
    }
    observe(target: Element) {
      this.observed.push(target)
    }
    unobserve(target: Element) {
      this.unobserved.push(target)
    }
    disconnect() {}
    trigger(targets: Element[]) {
      const entries = targets.map((target) => ({ target }) as ResizeObserverEntry)
      this.callback(entries, this as unknown as ResizeObserver)
    }
  }

  let nextRafId = 1
  const pendingRafs = new Map<number, FrameRequestCallback>()
  const fakeRAF = (cb: FrameRequestCallback) => {
    const id = nextRafId++
    pendingRafs.set(id, cb)
    return id
  }
  const fakeCAF = (id: number) => {
    pendingRafs.delete(id)
  }

  function createFakeContainer(
    initial: { scrollLeft: number; clientWidth: number; scrollWidth: number },
    firstElementChild: Element | null,
  ) {
    let geometryReads = 0
    const state = { ...initial, firstElementChild }
    return {
      get scrollLeft() {
        geometryReads += 1
        return state.scrollLeft
      },
      set scrollLeft(v: number) {
        state.scrollLeft = v
      },
      get clientWidth() {
        geometryReads += 1
        return state.clientWidth
      },
      set clientWidth(v: number) {
        state.clientWidth = v
      },
      get scrollWidth() {
        geometryReads += 1
        return state.scrollWidth
      },
      set scrollWidth(v: number) {
        state.scrollWidth = v
      },
      get firstElementChild() {
        return state.firstElementChild
      },
      set firstElementChild(v: Element | null) {
        state.firstElementChild = v
      },
      addEventListener() {},
      removeEventListener() {},
      get geometryReads() {
        return geometryReads
      },
    }
  }

  try {
    globals.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver
    globals.requestAnimationFrame = fakeRAF
    globals.cancelAnimationFrame = fakeCAF

    const innerChild = {} as Element
    const inner = createFakeContainer({ scrollLeft: 0, clientWidth: 300, scrollWidth: 300 }, innerChild)
    const outer = createFakeContainer(
      { scrollLeft: 0, clientWidth: 300, scrollWidth: 300 },
      inner as unknown as Element,
    )

    const outerStates: ScrollFadeState[] = []
    const innerStates: ScrollFadeState[] = []

    const cleanupOuter = attachHorizontalScrollFade(outer as unknown as HTMLElement, (next) =>
      outerStates.push(next),
    )
    const cleanupInner = attachHorizontalScrollFade(inner as unknown as HTMLElement, (next) =>
      innerStates.push(next),
    )

    assert.equal(observerInstances.length, 1, "expected a single shared ResizeObserver")
    const sharedObserver = observerInstances[0]
    // Shared target `inner` should only be observed once even with two subscribers
    assert.deepEqual(sharedObserver.observed, [
      outer as unknown as Element,
      inner as unknown as Element,
      innerChild,
    ])

    // Initial delivery for all targets deduplicates callbacks per subscriber
    sharedObserver.trigger([outer as unknown as Element, inner as unknown as Element, innerChild])
    assert.deepEqual(outerStates, ["none"])
    assert.deepEqual(innerStates, ["none"])
    assert.equal(outer.geometryReads, 3, "expected outer callback to run once in deduplicated batch")
    assert.equal(inner.geometryReads, 3, "expected inner callback to run once in deduplicated batch")

    // Inner widens to 600px while outer stays 300px; outer scrollWidth becomes 600px
    inner.clientWidth = 600
    inner.scrollWidth = 600
    outer.scrollWidth = 600
    sharedObserver.trigger([inner as unknown as Element, innerChild])
    assert.deepEqual(outerStates, ["none", "right"], "expected outer fade to update when shared inner target resizes")
    assert.deepEqual(innerStates, ["none", "none"])
    assert.equal(outer.geometryReads, 6)
    assert.equal(inner.geometryReads, 6, "expected inner callback to stay deduplicated across inner + innerChild")

    // Cleaning up inner must not unobserve shared `inner` target while outer still subscribes
    cleanupInner()
    assert.deepEqual(sharedObserver.unobserved, [innerChild])

    // Outer continues receiving updates when `inner` resizes back to 300px
    outer.scrollWidth = 300
    sharedObserver.trigger([inner as unknown as Element])
    assert.deepEqual(outerStates, ["none", "right", "none"])
    assert.deepEqual(innerStates, ["none", "none"], "expected cleaned-up inner callback not to run")
    assert.equal(outer.geometryReads, 9)
    assert.equal(inner.geometryReads, 6)

    // Cleaning up outer removes the last subscriber and unobserves both outer and inner
    cleanupOuter()
    assert.deepEqual(sharedObserver.unobserved, [
      innerChild,
      outer as unknown as Element,
      inner as unknown as Element,
    ])
  } finally {
    globals.ResizeObserver = origResizeObserver
    globals.window = origWindow
    globals.requestAnimationFrame = origRAF
    globals.cancelAnimationFrame = origCAF
  }
})

test("attachHorizontalScrollFade schedules initial rAF when primary target is already observed even if a non-replaced inline child is newly observed", () => {
  const globals = globalThis as unknown as {
    ResizeObserver?: typeof ResizeObserver
    window?: typeof window
    requestAnimationFrame?: typeof requestAnimationFrame
    cancelAnimationFrame?: typeof cancelAnimationFrame
  }
  const origResizeObserver = globals.ResizeObserver
  const origWindow = globals.window
  const origRAF = globals.requestAnimationFrame
  const origCAF = globals.cancelAnimationFrame

  interface MockResizeObserverInstance {
    callback: ResizeObserverCallback
    observed: Element[]
    unobserved: Element[]
    trigger: (targets: Element[]) => void
  }

  const observerInstances: MockResizeObserverInstance[] = []
  class MockResizeObserver {
    callback: ResizeObserverCallback
    observed: Element[] = []
    unobserved: Element[] = []
    constructor(callback: ResizeObserverCallback) {
      this.callback = callback
      observerInstances.push(this)
    }
    observe(target: Element) {
      this.observed.push(target)
    }
    unobserve(target: Element) {
      this.unobserved.push(target)
    }
    disconnect() {}
    trigger(targets: Element[]) {
      const entries = targets.map((target) => ({ target }) as ResizeObserverEntry)
      this.callback(entries, this as unknown as ResizeObserver)
    }
  }

  let nextRafId = 1
  const pendingRafs = new Map<number, FrameRequestCallback>()
  const fakeRAF = (cb: FrameRequestCallback) => {
    const id = nextRafId++
    pendingRafs.set(id, cb)
    return id
  }
  const fakeCAF = (id: number) => {
    pendingRafs.delete(id)
  }
  const flushRafs = () => {
    const entries = Array.from(pendingRafs.entries())
    pendingRafs.clear()
    for (const [, cb] of entries) {
      cb(16)
    }
  }

  function createFakeContainer(
    initial: { scrollLeft: number; clientWidth: number; scrollWidth: number },
    firstElementChild: Element | null,
  ) {
    let geometryReads = 0
    const state = { ...initial, firstElementChild }
    return {
      get scrollLeft() {
        geometryReads += 1
        return state.scrollLeft
      },
      get clientWidth() {
        geometryReads += 1
        return state.clientWidth
      },
      get scrollWidth() {
        geometryReads += 1
        return state.scrollWidth
      },
      get firstElementChild() {
        return state.firstElementChild
      },
      addEventListener() {},
      removeEventListener() {},
      get geometryReads() {
        return geometryReads
      },
    }
  }

  try {
    globals.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver
    globals.requestAnimationFrame = fakeRAF
    globals.cancelAnimationFrame = fakeCAF

    // Non-replaced inline <code> child does not produce ResizeObserver notifications per spec
    const inlineCodeChild = { tagName: "CODE" } as unknown as Element
    const inner = createFakeContainer(
      { scrollLeft: 0, clientWidth: 300, scrollWidth: 700 },
      inlineCodeChild,
    )
    const outer = createFakeContainer(
      { scrollLeft: 0, clientWidth: 300, scrollWidth: 300 },
      inner as unknown as Element,
    )

    const outerStates: ScrollFadeState[] = []
    const innerStates: ScrollFadeState[] = []

    const cleanupOuter = attachHorizontalScrollFade(outer as unknown as HTMLElement, (next) =>
      outerStates.push(next),
    )
    assert.equal(observerInstances.length, 1)
    assert.equal(pendingRafs.size, 0, "expected newly observed outer primary target not to schedule an extra rAF")

    const sharedObserver = observerInstances[0]
    assert.deepEqual(sharedObserver.observed, [
      outer as unknown as Element,
      inner as unknown as Element,
    ])

    // Initial ResizeObserver delivery for outer already covered inner before inner is attached itself
    sharedObserver.trigger([outer as unknown as Element, inner as unknown as Element])
    assert.deepEqual(outerStates, ["none"])

    // Late overlapping subscriber attaches inner (already observed) with a newly observed inline <code> child
    const cleanupInner = attachHorizontalScrollFade(inner as unknown as HTMLElement, (next) =>
      innerStates.push(next),
    )
    assert.deepEqual(sharedObserver.observed, [
      outer as unknown as Element,
      inner as unknown as Element,
      inlineCodeChild,
    ])
    assert.equal(inner.geometryReads, 0, "expected no synchronous mount geometry reads on inner")
    assert.equal(
      pendingRafs.size,
      1,
      "expected initial rAF to be scheduled when primary target is already observed despite newly observed inline child",
    )

    // Spec-faithful: no ResizeObserver callback fires for inner or its non-replaced inline <code> child
    flushRafs()
    assert.deepEqual(innerStates, ["right"], "expected inner initial fade to resolve via rAF")
    assert.equal(inner.geometryReads, 3)

    cleanupInner()
    cleanupOuter()
    assert.deepEqual(sharedObserver.unobserved, [
      inlineCodeChild,
      outer as unknown as Element,
      inner as unknown as Element,
    ])
  } finally {
    globals.ResizeObserver = origResizeObserver
    globals.window = origWindow
    globals.requestAnimationFrame = origRAF
    globals.cancelAnimationFrame = origCAF
  }
})

test("attachHorizontalScrollFade falls back to initial rAF and window.resize when ResizeObserver is unavailable", () => {
  const globals = globalThis as unknown as {
    ResizeObserver?: typeof ResizeObserver
    window?: typeof window
    requestAnimationFrame?: typeof requestAnimationFrame
    cancelAnimationFrame?: typeof cancelAnimationFrame
  }
  const origResizeObserver = globals.ResizeObserver
  const origWindow = globals.window
  const origRAF = globals.requestAnimationFrame
  const origCAF = globals.cancelAnimationFrame

  const windowResizeListeners: EventListener[] = []
  const fakeWindow = {
    addEventListener(type: string, listener: EventListener) {
      if (type === "resize") windowResizeListeners.push(listener)
    },
    removeEventListener(type: string, listener: EventListener) {
      if (type === "resize") {
        const idx = windowResizeListeners.indexOf(listener)
        if (idx !== -1) windowResizeListeners.splice(idx, 1)
      }
    },
  }

  let nextRafId = 1
  const pendingRafs = new Map<number, FrameRequestCallback>()
  const fakeRAF = (cb: FrameRequestCallback) => {
    const id = nextRafId++
    pendingRafs.set(id, cb)
    return id
  }
  const fakeCAF = (id: number) => {
    pendingRafs.delete(id)
  }
  const flushRafs = () => {
    const entries = Array.from(pendingRafs.entries())
    pendingRafs.clear()
    for (const [, cb] of entries) {
      cb(16)
    }
  }

  const el = {
    scrollLeft: 0,
    clientWidth: 300,
    scrollWidth: 600,
    firstElementChild: null,
    addEventListener() {},
    removeEventListener() {},
  }

  try {
    globals.ResizeObserver = undefined
    globals.window = fakeWindow as unknown as Window & typeof globalThis
    globals.requestAnimationFrame = fakeRAF
    globals.cancelAnimationFrame = fakeCAF

    const states: ScrollFadeState[] = []
    const cleanup = attachHorizontalScrollFade(el as unknown as HTMLElement, (next) => states.push(next))

    assert.equal(windowResizeListeners.length, 1, "expected fallback window.resize listener")
    assert.equal(pendingRafs.size, 1, "expected initial rAF measurement in fallback mode")
    assert.deepEqual(states, [])

    flushRafs()
    assert.deepEqual(states, ["right"])

    el.scrollWidth = 300
    windowResizeListeners[0]({} as Event)
    assert.equal(pendingRafs.size, 1)
    flushRafs()
    assert.deepEqual(states, ["right", "none"])

    cleanup()
    assert.equal(windowResizeListeners.length, 0, "expected cleanup to remove fallback window.resize listener")
  } finally {
    globals.ResizeObserver = origResizeObserver
    globals.window = origWindow
    globals.requestAnimationFrame = origRAF
    globals.cancelAnimationFrame = origCAF
  }
})

test("BlogPostBody preserves deterministic deep-link IDs without heading icon controls, maps h5 to h2, and formats guide headings and inline code", () => {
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
    assert.doesNotMatch(collisionHtml, new RegExp(`<a\\b[^>]*\\bhref="#${escapeRegExp(id)}"[^>]*>`))
  }

  assert.doesNotMatch(collisionHtml, /<div class="group relative"|Copy link to section|复制章节链接|\bpr-8\b|\bmd:pr-0\b/)

  const h5Html = renderBody("##### Deep Heading")
  assert.match(h5Html, /<h2\b[^>]*\bid="deep-heading"[^>]*>Deep Heading<\/h2>/)
  assert.doesNotMatch(h5Html, /<a\b[^>]*\bhref="#deep-heading"[^>]*>/)

  const guideHtml = renderBody(codexRemoteHpcGuidePost.markdown)
  assert.doesNotMatch(codexRemoteHpcGuidePost.markdown, /^#####\s+/m, "codex-remote-guide should not use ##### section headings")
  const h2Matches = Array.from(guideHtml.matchAll(/<h2\b([^>]*)>/g))
  assert.ok(h2Matches.length >= 8, "expected normalized h2 section headings")
  for (const [, attrs] of h2Matches) {
    const idMatch = attrs.match(/\bid="([^"]+)"/)
    assert.ok(idMatch, `expected deterministic id on h2: ${attrs}`)
    assert.doesNotMatch(guideHtml, new RegExp(`<a\\b[^>]*\\bhref="#${escapeRegExp(idMatch[1])}"[^>]*>`))
  }

  const h3Matches = Array.from(guideHtml.matchAll(/<h3\b([^>]*)>/g))
  assert.ok(h3Matches.length >= 4, "expected h3 subsection headings")
  for (const [, attrs] of h3Matches) {
    const idMatch = attrs.match(/\bid="([^"]+)"/)
    assert.ok(idMatch, `expected deterministic id on h3: ${attrs}`)
    assert.doesNotMatch(guideHtml, new RegExp(`<a\\b[^>]*\\bhref="#${escapeRegExp(idMatch[1])}"[^>]*>`))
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
  assert.equal(headings.length, 12, "expected 8 h2 sections (summary + 7 numbered) + 4 h3 subsections")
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

  // Keep the same article language boundary and fragment targets, without the former notice or TOC.
  assert.doesNotMatch(html, /<nav\b|<aside\b[^>]*role="note"|On this page|Switch site to Chinese/)
  assert.match(html, /<div\b[^>]*lang="zh-CN"[^>]*>/)

  assert.doesNotMatch(html, /Copy link to section|复制章节链接|<div class="group relative"/)

  // Every visible guide heading still has its fragment target and scroll margin, with no icon link.
  for (const heading of headings) {
    assert.doesNotMatch(html, new RegExp(`<a\\b[^>]*href="#${escapeRegExp(heading.id)}"[^>]*>`))
    const tag = `h${heading.level}`
    assert.match(
      html,
      new RegExp(`<${tag}\\b[^>]*id="${escapeRegExp(heading.id)}"[^>]*class="[^"]*\\bscroll-mt-24\\b[^"]*"`),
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
  assert.doesNotMatch(standaloneHtml, /<img\b[^>]*fetchpriority="high"/i)
  assert.match(standaloneHtml, /<img\b[^>]*loading="lazy"/i)

  const mixedMarkdown = [
    "![lead image](/blog/blog1.webp)",
    "",
    "Before ![inline follow-up](/blog/blog1.webp) after",
  ].join("\n")

  const defaultMixedHtml = renderBody(mixedMarkdown)
  const defaultImgs = Array.from(defaultMixedHtml.matchAll(/<img\b([^>]*)>/g), (match) => match[1])
  assert.equal(defaultImgs.length, 2)
  assert.doesNotMatch(defaultImgs[0], /\bfetchpriority=/i)
  assert.match(defaultImgs[0], /\bloading="lazy"/i)
  assert.doesNotMatch(defaultImgs[1], /\bfetchpriority=/i)
  assert.match(defaultImgs[1], /\bloading="lazy"/i)

  const eagerMixedHtml = renderBody(mixedMarkdown, "eager")
  const eagerImgs = Array.from(eagerMixedHtml.matchAll(/<img\b([^>]*)>/g), (match) => match[1])
  assert.equal(eagerImgs.length, 2)
  assert.doesNotMatch(eagerImgs[0], /\bfetchpriority=/i)
  assert.doesNotMatch(eagerImgs[0], /\bloading="lazy"/i)
  assert.doesNotMatch(eagerImgs[1], /\bfetchpriority=/i)
  assert.match(eagerImgs[1], /\bloading="lazy"/i)

  const prioritizedMixedHtml = renderBody(mixedMarkdown, "priority")
  const prioritizedImgs = Array.from(prioritizedMixedHtml.matchAll(/<img\b([^>]*)>/g), (match) => match[1])
  assert.equal(prioritizedImgs.length, 2)
  assert.match(prioritizedImgs[0], /\bfetchpriority="high"/i)
  assert.doesNotMatch(prioritizedImgs[0], /\bloading="lazy"/i)
  assert.doesNotMatch(prioritizedImgs[1], /\bfetchpriority=/i)
  assert.match(prioritizedImgs[1], /\bloading="lazy"/i)

  const prioritizedInlineHtml = renderBody("Before ![inline hero](/blog/blog1.webp) after\n\n![second](/blog/blog1.webp)", "priority")
  const prioritizedInlineImgs = Array.from(prioritizedInlineHtml.matchAll(/<img\b([^>]*)>/g), (match) => match[1])
  assert.equal(prioritizedInlineImgs.length, 2)
  assert.match(prioritizedInlineImgs[0], /\bfetchpriority="high"/i)
  assert.doesNotMatch(prioritizedInlineImgs[0], /\bloading="lazy"/i)
  assert.doesNotMatch(prioritizedInlineImgs[1], /\bfetchpriority=/i)
  assert.match(prioritizedInlineImgs[1], /\bloading="lazy"/i)
})

test("BlogPostRoute applies post.leadImageLoading metadata (default lazy, eager, and priority)", () => {
  const defaultSlug = "__test-default-lazy-post__"
  const eagerSlug = "__test-eager-lead-post__"
  const heroSlug = "__test-hero-priority-post__"
  const markdown = [
    "# Hero Post",
    "",
    "![Lead](/blog/blog1.webp)",
    "",
    "![Follow-up](/blog/blog1.webp)",
  ].join("\n")

  BLOG_POSTS.push(
    {
      id: defaultSlug,
      slug: defaultSlug,
      title: { en: "Default Lazy Post", zh: "默认懒加载文章" },
      date: "2026-04-19",
      tags: ["experience"],
      excerpt: { en: "Default lazy excerpt", zh: "默认懒加载摘要" },
      contentLanguage: "en",
      markdown,
    },
    {
      id: eagerSlug,
      slug: eagerSlug,
      title: { en: "Eager Lead Post", zh: "首图立即加载文章" },
      date: "2026-04-19",
      tags: ["experience"],
      excerpt: { en: "Eager lead excerpt", zh: "首图立即加载摘要" },
      contentLanguage: "en",
      leadImageLoading: "eager",
      markdown,
    },
    {
      id: heroSlug,
      slug: heroSlug,
      title: { en: "Hero Priority Post", zh: "首图高优文章" },
      date: "2026-04-19",
      tags: ["experience"],
      excerpt: { en: "Hero priority excerpt", zh: "首图高优摘要" },
      contentLanguage: "en",
      leadImageLoading: "priority",
      markdown,
    },
  )

  try {
    const defaultHtml = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        null,
        React.createElement(BlogPostRoute, { params: { slug: defaultSlug } }),
      ),
    )
    const defaultImgs = Array.from(defaultHtml.matchAll(/<img\b([^>]*)>/g), (match) => match[1])
    assert.equal(defaultImgs.length, 2)
    assert.doesNotMatch(defaultImgs[0], /\bfetchpriority=/i)
    assert.match(defaultImgs[0], /\bloading="lazy"/i)
    assert.doesNotMatch(defaultImgs[1], /\bfetchpriority=/i)
    assert.match(defaultImgs[1], /\bloading="lazy"/i)

    const eagerHtml = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        null,
        React.createElement(BlogPostRoute, { params: { slug: eagerSlug } }),
      ),
    )
    const eagerImgs = Array.from(eagerHtml.matchAll(/<img\b([^>]*)>/g), (match) => match[1])
    assert.equal(eagerImgs.length, 2)
    assert.doesNotMatch(eagerImgs[0], /\bfetchpriority=/i)
    assert.doesNotMatch(eagerImgs[0], /\bloading="lazy"/i)
    assert.doesNotMatch(eagerImgs[1], /\bfetchpriority=/i)
    assert.match(eagerImgs[1], /\bloading="lazy"/i)

    const heroHtml = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        null,
        React.createElement(BlogPostRoute, { params: { slug: heroSlug } }),
      ),
    )
    const heroImgs = Array.from(heroHtml.matchAll(/<img\b([^>]*)>/g), (match) => match[1])
    assert.equal(heroImgs.length, 2)
    assert.match(heroImgs[0], /\bfetchpriority="high"/i)
    assert.doesNotMatch(heroImgs[0], /\bloading="lazy"/i)
    assert.doesNotMatch(heroImgs[1], /\bfetchpriority=/i)
    assert.match(heroImgs[1], /\bloading="lazy"/i)
  } finally {
    for (const slug of [heroSlug, eagerSlug, defaultSlug]) {
      const index = BLOG_POSTS.findIndex((entry) => entry.slug === slug)
      if (index !== -1) BLOG_POSTS.splice(index, 1)
    }
  }
})

test("BlogPostRoute renders short articles without a table of contents and keeps both heading IDs", () => {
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

test("BlogPostRoute and extractBlogHeadings preserve rendered heading IDs for character references without a TOC", () => {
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

    assert.doesNotMatch(html, /<nav\b|<aside\b[^>]*role="note"|On this page/)
    for (const heading of expectedHeadings) {
      assert.doesNotMatch(
        html,
        new RegExp(`<a\\b[^>]*href="#${escapeRegExp(heading.id)}"[^>]*>`),
        `heading icon link must not be rendered for #${heading.id}`,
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

test("BlogPostRoute and extractBlogHeadings reserve pre-existing GFM footnote IDs so heading and footnote anchors stay unique", () => {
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

    // The deduplicated visible heading IDs remain without heading icon links
    assert.doesNotMatch(html, /<nav\b|<aside\b[^>]*role="note"|On this page/)
    for (const heading of expectedHeadings) {
      assert.doesNotMatch(
        html,
        new RegExp(`<a\\b[^>]*href="#${escapeRegExp(heading.id)}"[^>]*>`),
        `heading icon link must not be rendered for #${heading.id}`,
      )
      assert.match(
        html,
        new RegExp(`<h2\\b[^>]*id="${escapeRegExp(heading.id)}"[^>]*class="[^"]*\\bscroll-mt-24\\b[^"]*"[^>]*>${escapeRegExp(heading.text)}</h2>`),
        `expected visible heading #${heading.id}`,
      )
    }

    // GFM sr-only footnote heading keeps its original ID without a visible heading anchor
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

test("BlogPostBody renders standalone lightbox figcaption with alt text and bilingual zoom cue, without a floating badge overlay", () => {
  const withAltHtml = renderBody("![Codex APP 远程连接HPC指南全文总结](/blog/blog1.webp)")
  const buttonMatch = withAltHtml.match(/<button\b[^>]*>([\s\S]*?)<\/button>/)
  assert.ok(buttonMatch, `expected figure trigger button: ${withAltHtml}`)
  assert.doesNotMatch(buttonMatch[1], /<span\b|<svg\b/, `figure trigger button must not overlay a floating badge on the image: ${buttonMatch[1]}`)

  const figcaptionMatch = withAltHtml.match(/<figcaption\b([^>]*)>([\s\S]*?)<\/figcaption>/)
  assert.ok(figcaptionMatch, `expected figcaption: ${withAltHtml}`)
  assert.doesNotMatch(figcaptionMatch[1], /\blang=/, `figcaption must not carry lang attribute: ${figcaptionMatch[1]}`)
  assert.match(figcaptionMatch[1], /\bjustify-between\b/)
  const captionSpanMatch = figcaptionMatch[2].match(/<span\b([^>]*)>Codex APP 远程连接HPC指南全文总结<\/span>/)
  assert.ok(captionSpanMatch, `expected source caption span: ${figcaptionMatch[2]}`)
  assert.doesNotMatch(captionSpanMatch[1], /\blang=/, `source caption span must inherit content language: ${captionSpanMatch[1]}`)
  assert.match(figcaptionMatch[2], /<svg\b[^>]*aria-hidden="true"/)
  assert.match(
    figcaptionMatch[2],
    /<span class="lang-en" lang="en">Click to zoom<\/span><span class="lang-zh" lang="zh-CN">点击放大<\/span>/,
  )

  const emptyAltHtml = renderBody("![](/blog/blog1.webp)")
  const emptyFigcaptionMatch = emptyAltHtml.match(/<figcaption\b([^>]*)>([\s\S]*?)<\/figcaption>/)
  assert.ok(emptyFigcaptionMatch, `expected figcaption for empty alt: ${emptyAltHtml}`)
  assert.doesNotMatch(emptyFigcaptionMatch[1], /\blang=/, `empty-alt figcaption must not carry lang attribute: ${emptyFigcaptionMatch[1]}`)
  assert.match(emptyFigcaptionMatch[1], /\bjustify-center\b/)
  assert.doesNotMatch(emptyFigcaptionMatch[1], /\bjustify-between\b/)
  assert.doesNotMatch(emptyFigcaptionMatch[2], /\btruncate\b/)
  assert.match(
    emptyFigcaptionMatch[2],
    /<span class="lang-en" lang="en">Click to zoom<\/span><span class="lang-zh" lang="zh-CN">点击放大<\/span>/,
  )
})

test("BlogPostRoute preserves source image caption language inside bilingual articles while tagging only the zoom cue with UI language", () => {
  const cases = [
    {
      slug: "__test-mixed-caption-zh__",
      contentLanguage: "zh" as const,
      expectedContentLang: "zh-CN",
      alt: "架构总览图",
    },
    {
      slug: "__test-mixed-caption-en__",
      contentLanguage: "en" as const,
      expectedContentLang: "en",
      alt: "Architecture overview diagram",
    },
  ]

  for (const tc of cases) {
    BLOG_POSTS.push({
      id: tc.slug,
      slug: tc.slug,
      title: { en: "Mixed Caption Test", zh: "混合图注测试" },
      date: "2026-04-20",
      tags: ["experience"],
      excerpt: { en: "Mixed caption test excerpt", zh: "混合图注测试摘要" },
      contentLanguage: tc.contentLanguage,
      markdown: `# Heading\n\n![${tc.alt}](/blog/blog1.webp)\n`,
    })

    try {
      const html = renderToStaticMarkup(
        React.createElement(
          LanguageProvider,
          null,
          React.createElement(BlogPostRoute, { params: { slug: tc.slug } }),
        ),
      )

      // Article content boundary wraps the figure in the source content language
      assert.match(
        html,
        new RegExp(`<div\\b[^>]*\\blang="${escapeRegExp(tc.expectedContentLang)}"[^>]*>[\\s\\S]*?<figure\\b`),
        `expected figure inside content boundary lang="${tc.expectedContentLang}"`,
      )

      const figcaptionMatch = html.match(/<figcaption\b([^>]*)>([\s\S]*?)<\/figcaption>/)
      assert.ok(figcaptionMatch, `expected figcaption for ${tc.slug}: ${html}`)
      assert.doesNotMatch(
        figcaptionMatch[1],
        /\blang=/,
        `figcaption must not override inherited ${tc.expectedContentLang} content language: ${figcaptionMatch[1]}`,
      )

      const sourceCaptionMatch = figcaptionMatch[2].match(
        new RegExp(`<span\\b([^>]*)>${escapeRegExp(tc.alt)}</span>`),
      )
      assert.ok(sourceCaptionMatch, `expected source caption span for ${tc.slug}: ${figcaptionMatch[2]}`)
      assert.doesNotMatch(
        sourceCaptionMatch[1],
        /\blang=/,
        `source caption span must inherit ${tc.expectedContentLang} instead of UI language: ${sourceCaptionMatch[1]}`,
      )
      assert.doesNotMatch(
        sourceCaptionMatch[1],
        /\bprint:hidden\b/,
        `non-empty source caption must remain printable: ${sourceCaptionMatch[1]}`,
      )

      const zoomCueMatch = figcaptionMatch[2].match(
        /<span\b([^>]*\bprint:hidden\b[^>]*)><svg\b[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/svg><span class="lang-en" lang="en">Click to zoom<\/span><span class="lang-zh" lang="zh-CN">点击放大<\/span><\/span>/,
      )
      assert.ok(zoomCueMatch, `expected localized print:hidden zoom-cue span for ${tc.slug}: ${figcaptionMatch[2]}`)
      assert.doesNotMatch(
        zoomCueMatch[1],
        /\blang=/,
        `pre-hydration zoom-cue wrapper must omit hardcoded lang so Bilingual variants keep their own lang tags: ${zoomCueMatch[1]}`,
      )

      // Trigger button and nested img omit lang so alt text inherits contentLanguage
      const triggerButtonMatch = html.match(/<button\b([^>]*)>([\s\S]*?)<\/button>/)
      assert.ok(triggerButtonMatch, `expected trigger button for ${tc.slug}: ${html}`)
      assert.doesNotMatch(triggerButtonMatch[1], /\blang=/, `trigger button must not override content language: ${triggerButtonMatch[1]}`)
      assert.doesNotMatch(triggerButtonMatch[1], /\baria-label=/, `trigger button must use aria-labelledby: ${triggerButtonMatch[1]}`)
      const triggerLabelId = triggerButtonMatch[1].match(/\baria-labelledby="([^"]+)"/)?.[1]
      assert.ok(triggerLabelId, `expected aria-labelledby on trigger button: ${triggerButtonMatch[1]}`)
      assert.doesNotMatch(triggerButtonMatch[2], /<span\b|<svg\b/, `trigger button must not contain span or svg: ${triggerButtonMatch[2]}`)
      const triggerImgMatch = triggerButtonMatch[2].match(/<img\b([^>]*)>/)
      assert.ok(triggerImgMatch, `expected img inside trigger button: ${triggerButtonMatch[2]}`)
      assert.doesNotMatch(triggerImgMatch[1], /\blang=/, `trigger img must inherit content language: ${triggerImgMatch[1]}`)

      const triggerLabelPattern = new RegExp(
        `<span\\b([^>]*\\bid="${escapeRegExp(triggerLabelId)}"[^>]*)><span\\b([^>]*)><span class="lang-en" lang="en">Zoom image: </span><span class="lang-zh" lang="zh-CN">放大查看图片：</span></span>${escapeRegExp(tc.alt)}</span>`,
      )
      const triggerLabelMatch = html.match(triggerLabelPattern)
      assert.ok(triggerLabelMatch, `expected scoped bilingual trigger label #${triggerLabelId}: ${html}`)
      assert.doesNotMatch(triggerLabelMatch[1], /\blang=/)
      assert.match(triggerLabelMatch[1], /\bclass="sr-only"/)
      assert.doesNotMatch(triggerLabelMatch[1], /\bhidden\b/)
      assert.doesNotMatch(triggerLabelMatch[2], /\blang=/)

      // Dialog omits lang and wires aria-labelledby to a scoped bilingual prefix label
      const dialogMatch = html.match(/<dialog\b([^>]*)>([\s\S]*?)<\/dialog>/)
      assert.ok(dialogMatch, `expected dialog element for ${tc.slug}: ${html}`)
      assert.doesNotMatch(dialogMatch[1], /\blang=/, `dialog must not override content language: ${dialogMatch[1]}`)
      assert.doesNotMatch(dialogMatch[1], /\baria-label=/, `dialog must use aria-labelledby: ${dialogMatch[1]}`)
      const dialogLabelId = dialogMatch[1].match(/\baria-labelledby="([^"]+)"/)?.[1]
      assert.ok(dialogLabelId, `expected aria-labelledby on dialog: ${dialogMatch[1]}`)

      const dialogLabelPattern = new RegExp(
        `<span\\b([^>]*\\bid="${escapeRegExp(dialogLabelId)}"[^>]*)><span\\b([^>]*)><span class="lang-en" lang="en">Expanded image: </span><span class="lang-zh" lang="zh-CN">放大图片：</span></span>${escapeRegExp(tc.alt)}</span>`,
      )
      const dialogLabelMatch = dialogMatch[2].match(dialogLabelPattern)
      assert.ok(dialogLabelMatch, `expected scoped bilingual dialog label #${dialogLabelId}: ${dialogMatch[2]}`)
      assert.doesNotMatch(dialogLabelMatch[1], /\blang=/)
      assert.match(dialogLabelMatch[1], /\bclass="sr-only"/)
      assert.doesNotMatch(dialogLabelMatch[1], /\bhidden\b/)
      assert.doesNotMatch(dialogLabelMatch[2], /\blang=/)
    } finally {
      const index = BLOG_POSTS.findIndex((post) => post.slug === tc.slug)
      if (index !== -1) BLOG_POSTS.splice(index, 1)
    }
  }

  for (const blankAlt of ["", "   "]) {
    const blankHtml = renderBody(`![${blankAlt}](/blog/blog1.webp)`)
    const triggerMatch = blankHtml.match(/<button\b([^>]*)>/)
    assert.ok(triggerMatch, `expected trigger button for blank alt ${JSON.stringify(blankAlt)}`)
    const triggerLabelId = triggerMatch[1].match(/\baria-labelledby="([^"]+)"/)?.[1]
    assert.ok(triggerLabelId)
    assert.match(
      blankHtml,
      new RegExp(
        `<span\\b[^>]*\\bid="${escapeRegExp(triggerLabelId)}"[^>]*><span><span class="lang-en" lang="en">Zoom image</span><span class="lang-zh" lang="zh-CN">放大查看图片</span></span></span>`,
      ),
    )

    const dialogMatch = blankHtml.match(/<dialog\b([^>]*)>([\s\S]*?)<\/dialog>/)
    assert.ok(dialogMatch, `expected dialog for blank alt ${JSON.stringify(blankAlt)}`)
    const dialogLabelId = dialogMatch[1].match(/\baria-labelledby="([^"]+)"/)?.[1]
    assert.ok(dialogLabelId)
    assert.match(
      dialogMatch[2],
      new RegExp(
        `<span\\b[^>]*\\bid="${escapeRegExp(dialogLabelId)}"[^>]*><span><span class="lang-en" lang="en">Expanded image</span><span class="lang-zh" lang="zh-CN">放大图片</span></span></span>`,
      ),
    )
  }
})

test("BlogPostBody applies dark-mode brightness and contrast filter utilities and rounded inset framing to Markdown images", () => {
  const html = renderBody("![Remote workflow diagram](/blog/blog1.webp)")
  const buttonMatch = html.match(/<button\b([^>]*)>[\s\S]*?<img\b([^>]*)>[\s\S]*?<\/button>/)
  assert.ok(buttonMatch, `expected lightbox trigger button wrapping img element: ${html}`)

  const buttonClassMatch = buttonMatch[1].match(/\bclass="([^"]+)"/)
  assert.ok(buttonClassMatch, `expected class attribute on lightbox trigger button: ${buttonMatch[1]}`)
  const buttonClasses = buttonClassMatch[1].split(/\s+/)
  assert.ok(buttonClasses.includes("p-2"), `expected p-2 inset padding on lightbox trigger button: ${buttonClassMatch[1]}`)

  const imgMatch = html.match(/<img\b([^>]*)>/)
  assert.ok(imgMatch, `expected img element: ${html}`)

  const classMatch = imgMatch[1].match(/\bclass="([^"]+)"/)
  assert.ok(classMatch, `expected class attribute on img element: ${imgMatch[1]}`)
  const classes = classMatch[1].split(/\s+/)
  assert.ok(classes.includes("rounded-lg"), `expected rounded-lg class on inline img: ${classMatch[1]}`)
  assert.ok(classes.includes("dark:brightness-[0.9]"), `expected dark:brightness-[0.9] class: ${classMatch[1]}`)
  assert.ok(classes.includes("dark:contrast-[1.03]"), `expected dark:contrast-[1.03] class: ${classMatch[1]}`)
  assert.doesNotMatch(imgMatch[1], /\bstyle="[^"]*padding\s*:/i, `inline img must not carry inline padding: ${imgMatch[1]}`)
  assert.match(imgMatch[1], /\bsrc="\/blog\/blog1\.webp"/)
  assert.match(imgMatch[1], /\balt="Remote workflow diagram"/)
})

test("BlogPostRoute renders metadata middots with text-muted-foreground/50 instead of text-border", () => {
  const html = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(BlogPostRoute, { params: { slug: codexRemoteHpcGuidePost.slug } }),
    ),
  )

  const middots = Array.from(html.matchAll(/<span\b([^>]*)>·<\/span>/g))
  assert.equal(middots.length, codexRemoteHpcGuidePost.tags.length, `expected one middot per tag: ${html}`)
  for (const match of middots) {
    assert.match(match[1], /\baria-hidden="true"/)
    assert.match(match[1], /\bclass="[^"]*\btext-muted-foreground\/50\b[^"]*"/)
    assert.doesNotMatch(match[1], /\btext-border\b/)
  }
})

test("rehypeBlogHeadings reserves pre-existing GFM footnote IDs so rendered anchors and heading extraction stay unique", () => {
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
  assert.doesNotMatch(html, /<a\b[^>]*\bhref="#footnote-label-2"[^>]*>/)

  // Character-reference heading matches the independently extracted ID
  assert.match(html, /<h2\b[^>]*\bid="a-b"[^>]*>A &amp; B<\/h2>/)
  assert.doesNotMatch(html, /<a\b[^>]*\bhref="#a-b"[^>]*>/)

  // Heading matching footnote <li> ID also avoids collision
  assert.match(html, /<h3\b[^>]*\bid="user-content-fn-1-2"[^>]*>User content fn 1<\/h3>/)
  assert.doesNotMatch(html, /<a\b[^>]*\bhref="#user-content-fn-1-2"[^>]*>/)

  // GFM footnote sr-only heading, forward ref, and target item remain intact
  assert.match(html, /<h2\b[^>]*\bid="footnote-label"[^>]*\bclass="sr-only"[^>]*>Footnotes<\/h2>/)
  assert.match(html, /<a\b[^>]*\bhref="#user-content-fn-1"[^>]*\baria-describedby="footnote-label"[^>]*>1<\/a>/)
  assert.match(html, /<li\b[^>]*\bid="user-content-fn-1"[^>]*>/)
})

test("BlogPostBody uses bilingual display leading, stepped heading scale, tighter nested list spacing, and cloned inline code borders", () => {
  const markdown = [
    "# Article Title",
    "",
    "## Major Section",
    "",
    "### Subsection Heading",
    "",
    "#### Minor Heading",
    "",
    "##### Mapped Section Heading",
    "",
    "Body with **strong prose** and `npm install -g @openai/codex@0.121.0`.",
    "",
    "- Parent item",
    "  - Nested bullet",
    "  1. Nested ordered",
  ].join("\n")

  const html = renderBody(markdown)

  const h1 = html.match(/<h1\b([^>]*)>Article Title<\/h1>/)
  assert.ok(h1, `expected h1 element: ${html}`)
  assert.match(h1[1], /\bleading-display\b/)
  assert.match(h1[1], /\bsm:text-\[2\.25rem\]/)
  assert.doesNotMatch(h1[1], /\bleading-\[/)

  const h2 = html.match(/<h2\b([^>]*)>Major Section<\/h2>/)
  assert.ok(h2, `expected h2 element: ${html}`)
  assert.match(h2[1], /\btext-\[1\.375rem\]/)

  const mappedH5 = html.match(/<h2\b([^>]*)>Mapped Section Heading<\/h2>/)
  assert.ok(mappedH5, `expected h5 mapped to h2 element: ${html}`)
  assert.match(mappedH5[1], /\btext-\[1\.375rem\]/)

  const h3 = html.match(/<h3\b([^>]*)>Subsection Heading<\/h3>/)
  assert.ok(h3, `expected h3 element: ${html}`)
  assert.match(h3[1], /\btext-lg\b/)

  const h4 = html.match(/<h4\b([^>]*)>Minor Heading<\/h4>/)
  assert.ok(h4, `expected h4 element: ${html}`)
  assert.match(h4[1], /\btext-base\b/)
  assert.match(h4[1], /\btext-muted-foreground\b/)

  const strong = html.match(/<strong\b([^>]*)>strong prose<\/strong>/)
  assert.ok(strong, `expected strong element: ${html}`)
  assert.match(strong[1], /\btext-foreground\b/)

  const inlineCode = html.match(/<code\b([^>]*)>npm install -g @openai\/codex@0\.121\.0<\/code>/)
  assert.ok(inlineCode, `expected inline code element: ${html}`)
  assert.match(inlineCode[1], /\bbox-decoration-clone\b/)

  const parentLi = html.match(/<li\b([^>]*)>Parent item/)
  assert.ok(parentLi, `expected parent list item: ${html}`)
  assert.match(parentLi[1], /\[(?:&amp;|&)(?:&gt;|>)ul\]:mt-1\.5/)
  assert.match(parentLi[1], /\[(?:&amp;|&)(?:&gt;|>)ol\]:mt-1\.5/)
})
