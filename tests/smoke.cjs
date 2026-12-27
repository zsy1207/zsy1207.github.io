const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const esbuild = require('esbuild')
const { chromium } = require('playwright')
const { expect: baseExpect } = require('playwright/test')
const { blendOver, computeCompositedContrast, contrastRatio, parseRgba, relativeLuminance } = require('./contrast.cjs')

// Network idle does not imply React has restored preferences or committed input updates.
const expect = baseExpect.configure({ timeout: 15000 })
const cpuThrottle = Number(process.env.SMOKE_CPU_THROTTLE || 1)
assert.ok(Number.isFinite(cpuThrottle) && cpuThrottle >= 1, 'SMOKE_CPU_THROTTLE must be a number >= 1')

const baseURL = process.env.HOMEPAGE_TEST_URL || 'http://127.0.0.1:3000'
const routes = [
  '/', '/resume', '/research', '/publications', '/blogs',
  '/blogs/codex-remote-guide', '/projects', '/news',
]
const passed = []

function pass(name) {
  passed.push(name)
  console.log(`PASS ${name}`)
}

function collectBrowserErrors(page, errors) {
  page.on('pageerror', (error) => {
    const detail = { url: page.url(), message: error.message, stack: error.stack }
    errors.push(detail)
    console.error('BROWSER ERROR', JSON.stringify(detail))
  })
}

async function newPage(owner, options) {
  const page = await owner.newPage(options)
  if (cpuThrottle > 1) {
    const session = await page.context().newCDPSession(page)
    await session.send('Emulation.setCPUThrottlingRate', { rate: cpuThrottle })
  }
  return page
}

async function buildBlogsMultiPostFixtureBundle() {
  const repoRoot = path.resolve(__dirname, '..')
  const result = await esbuild.build({
    stdin: {
      contents: `
        import React from "react"
        import { createRoot } from "react-dom/client"
        import { BlogsPage } from "@/components/pages/blogs-page"
        import { LanguageProvider, useLanguage } from "@/context/language-context"

        const MULTI_POST_FIXTURE = [
          {
            id: "codex-remote-guide",
            slug: "codex-remote-guide",
            date: "2026-04-17",
            tags: ["experience"],
            contentLanguage: "zh",
            title: { en: "Codex Remote Guide", zh: "Codex 远程指南" },
            excerpt: { en: "A practical HPC workflow.", zh: "高性能计算的实践工作流。" },
          },
          {
            id: "climate-notes",
            slug: "climate-notes",
            date: "2026-01-02",
            tags: ["expression"],
            contentLanguage: "en",
            title: { en: "Climate Notes", zh: "气候笔记" },
            excerpt: { en: "Interpreting ocean temperature changes.", zh: "理解海洋温度变化。" },
          },
        ]

        function FixtureLanguageControls() {
          const { language, setLanguage } = useLanguage()
          return (
            <div role="group" aria-label={language === "en" ? "Language" : "语言"}>
              <button type="button" aria-pressed={language === "en"} onClick={() => setLanguage("en")}>
                EN
              </button>
              <button type="button" aria-pressed={language === "zh"} onClick={() => setLanguage("zh")}>
                中文
              </button>
            </div>
          )
        }

        const root = document.getElementById("root")
        if (root) {
          createRoot(root).render(
            <LanguageProvider>
              <FixtureLanguageControls />
              <main>
                <BlogsPage posts={MULTI_POST_FIXTURE} />
              </main>
            </LanguageProvider>,
          )
        }
      `,
      resolveDir: repoRoot,
      loader: 'tsx',
      sourcefile: 'blogs-multi-post-fixture.tsx',
    },
    bundle: true,
    write: false,
    format: 'iife',
    jsx: 'automatic',
    platform: 'browser',
    tsconfig: path.join(repoRoot, 'tsconfig.json'),
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [
      {
        name: 'stub-next-link',
        setup(build) {
          build.onResolve({ filter: /^next\/link$/ }, () => ({
            path: 'next/link',
            namespace: 'stub-next-link',
          }))
          build.onLoad({ filter: /.*/, namespace: 'stub-next-link' }, () => ({
            contents: `
              import React from "react"
              export default function Link({ href, prefetch: _prefetch, children, ...props }) {
                return React.createElement("a", { href: typeof href === "string" ? href : String(href), ...props }, children)
              }
            `,
            loader: 'js',
            resolveDir: repoRoot,
          }))
        },
      },
    ],
  })
  return result.outputFiles[0].text
}

async function buildEnglishBlogFixture() {
  const repoRoot = path.resolve(__dirname, '..')
  const cssDir = path.join(repoRoot, 'out', '_next', 'static', 'css')
  const cssFile = fs.readdirSync(cssDir).find((name) => name.endsWith('.css'))
  assert.ok(cssFile, 'expected built CSS file under out/_next/static/css')
  const cssHref = `/_next/static/css/${cssFile}`

  const commonPlugins = [
    {
      name: 'stub-next-modules',
      setup(build) {
        build.onResolve({ filter: /^next\/link$/ }, () => ({
          path: 'next/link',
          namespace: 'stub-next-link',
        }))
        build.onLoad({ filter: /.*/, namespace: 'stub-next-link' }, () => ({
          contents: `
            import React from "react"
            export default function Link({ href, prefetch: _prefetch, children, ...props }) {
              return React.createElement("a", { href: typeof href === "string" ? href : String(href), ...props }, children)
            }
          `,
          loader: 'js',
          resolveDir: repoRoot,
        }))
        build.onResolve({ filter: /^next\/navigation$/ }, () => ({
          path: 'next/navigation',
          namespace: 'stub-next-navigation',
        }))
        build.onLoad({ filter: /.*/, namespace: 'stub-next-navigation' }, () => ({
          contents: `export function usePathname() { return "/blogs/english-only-fixture" }`,
          loader: 'js',
          resolveDir: repoRoot,
        }))
      },
    },
  ]

  const fixtureAppSource = `
    import React from "react"
    import { Navigation } from "@/components/navigation"
    import { BlogPostPage } from "@/components/blog-posts/blog-post-page"
    import { CodeBlock } from "@/components/blog-posts/code-block"
    import { BlogImageLightbox } from "@/components/blog-posts/blog-image-lightbox"
    import { ThemeProvider } from "@/context/theme-context"
    import { LanguageProvider } from "@/context/language-context"
    import { AnimationProvider } from "@/context/animation-context"

    export function EnglishBlogFixtureApp() {
      return (
        <ThemeProvider>
          <LanguageProvider>
            <AnimationProvider>
              <Navigation />
              <main id="main-content" tabIndex={-1} className="site-container flex-1 py-8 outline-none">
                <BlogPostPage
                  date="2026-04-20"
                  tags={["experience"]}
                  contentLanguage="en"
                >
                  <h1>English Climate Notes</h1>
                  <h2 id="overview">Overview</h2>
                  <p>This article explains ocean-atmosphere coupling in English.</p>
                  <h2 id="workflow">Workflow</h2>
                  <CodeBlock language="bash">echo climate-run</CodeBlock>
                  <h2 id="diagram">Diagram</h2>
                  <BlogImageLightbox src="/blog/blog1.webp" alt="English diagram" width={800} height={450} isLeadImage />
                </BlogPostPage>
              </main>
            </AnimationProvider>
          </LanguageProvider>
        </ThemeProvider>
      )
    }
  `

  const ssrBuild = await esbuild.build({
    stdin: {
      contents: `
        import React from "react"
        import { renderToString } from "react-dom/server"
        import { THEME_INIT_SCRIPT } from "@/lib/theme-init"
        ${fixtureAppSource}
        export const ssrHtml = renderToString(<EnglishBlogFixtureApp />)
        export const initScript = THEME_INIT_SCRIPT
      `,
      resolveDir: repoRoot,
      loader: 'tsx',
      sourcefile: 'english-blog-fixture-ssr.tsx',
    },
    bundle: true,
    write: false,
    format: 'cjs',
    jsx: 'automatic',
    platform: 'node',
    tsconfig: path.join(repoRoot, 'tsconfig.json'),
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: commonPlugins,
  })

  const ssrModule = { exports: {} }
  const ssrFn = new Function('require', 'module', 'exports', ssrBuild.outputFiles[0].text)
  ssrFn(require, ssrModule, ssrModule.exports)
  const { ssrHtml, initScript } = ssrModule.exports

  const clientBuild = await esbuild.build({
    stdin: {
      contents: `
        import React from "react"
        import { hydrateRoot } from "react-dom/client"
        ${fixtureAppSource}
        const root = document.getElementById("root")
        if (root) {
          hydrateRoot(root, <EnglishBlogFixtureApp />)
        }
      `,
      resolveDir: repoRoot,
      loader: 'tsx',
      sourcefile: 'english-blog-fixture-client.tsx',
    },
    bundle: true,
    write: false,
    format: 'iife',
    jsx: 'automatic',
    platform: 'browser',
    tsconfig: path.join(repoRoot, 'tsconfig.json'),
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: commonPlugins,
  })

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><title>English Climate Notes · Shiyang (Zephyr) Zhou</title><link rel="stylesheet" href="${cssHref}"/><script id="theme-init">${initScript}</script></head><body class="font-sans"><div id="root">${ssrHtml}</div></body></html>`

  return {
    html,
    clientScript: clientBuild.outputFiles[0].text,
  }
}

async function buildMultiTagBlogsFixture() {
  const repoRoot = path.resolve(__dirname, '..')
  const cssDir = path.join(repoRoot, 'out', '_next', 'static', 'css')
  const cssFile = fs.readdirSync(cssDir).find((name) => name.endsWith('.css'))
  assert.ok(cssFile, 'expected built CSS file under out/_next/static/css')
  const cssHref = `/_next/static/css/${cssFile}`

  const commonPlugins = [
    {
      name: 'stub-next-modules',
      setup(build) {
        build.onResolve({ filter: /^next\/link$/ }, () => ({
          path: 'next/link',
          namespace: 'stub-next-link',
        }))
        build.onLoad({ filter: /.*/, namespace: 'stub-next-link' }, () => ({
          contents: `
            import React from "react"
            export default function Link({ href, prefetch: _prefetch, children, ...props }) {
              return React.createElement("a", { href: typeof href === "string" ? href : String(href), ...props }, children)
            }
          `,
          loader: 'js',
          resolveDir: repoRoot,
        }))
        build.onResolve({ filter: /^next\/navigation$/ }, () => ({
          path: 'next/navigation',
          namespace: 'stub-next-navigation',
        }))
        build.onLoad({ filter: /.*/, namespace: 'stub-next-navigation' }, () => ({
          contents: `export function usePathname() { return "/blogs" }`,
          loader: 'js',
          resolveDir: repoRoot,
        }))
      },
    },
  ]

  const fixtureAppSource = `
    import React from "react"
    import { Navigation } from "@/components/navigation"
    import { BlogsPage } from "@/components/pages/blogs-page"
    import { ThemeProvider } from "@/context/theme-context"
    import { LanguageProvider } from "@/context/language-context"
    import { AnimationProvider } from "@/context/animation-context"

    const POSTS = [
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

    export function MultiTagBlogsFixtureApp() {
      return (
        <ThemeProvider>
          <LanguageProvider>
            <AnimationProvider>
              <Navigation />
              <main id="main-content" tabIndex={-1} className="site-container flex-1 py-8 outline-none">
                <BlogsPage posts={POSTS} />
              </main>
            </AnimationProvider>
          </LanguageProvider>
        </ThemeProvider>
      )
    }
  `

  const ssrBuild = await esbuild.build({
    stdin: {
      contents: `
        import React from "react"
        import { renderToString } from "react-dom/server"
        import { THEME_INIT_SCRIPT } from "@/lib/theme-init"
        ${fixtureAppSource}
        export const ssrHtml = renderToString(<MultiTagBlogsFixtureApp />)
        export const initScript = THEME_INIT_SCRIPT
      `,
      resolveDir: repoRoot,
      loader: 'tsx',
      sourcefile: 'multi-tag-blogs-fixture-ssr.tsx',
    },
    bundle: true,
    write: false,
    format: 'cjs',
    jsx: 'automatic',
    platform: 'node',
    tsconfig: path.join(repoRoot, 'tsconfig.json'),
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: commonPlugins,
  })

  const ssrModule = { exports: {} }
  const ssrFn = new Function('require', 'module', 'exports', ssrBuild.outputFiles[0].text)
  ssrFn(require, ssrModule, ssrModule.exports)
  const { ssrHtml, initScript } = ssrModule.exports

  const clientBuild = await esbuild.build({
    stdin: {
      contents: `
        import React from "react"
        import { hydrateRoot } from "react-dom/client"
        ${fixtureAppSource}
        const root = document.getElementById("root")
        if (root) {
          hydrateRoot(root, <MultiTagBlogsFixtureApp />)
        }
      `,
      resolveDir: repoRoot,
      loader: 'tsx',
      sourcefile: 'multi-tag-blogs-fixture-client.tsx',
    },
    bundle: true,
    write: false,
    format: 'iife',
    jsx: 'automatic',
    platform: 'browser',
    tsconfig: path.join(repoRoot, 'tsconfig.json'),
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: commonPlugins,
  })

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><title>Blogs · Shiyang (Zephyr) Zhou</title><link rel="stylesheet" href="${cssHref}"/><script id="theme-init">${initScript}</script></head><body class="font-sans"><div id="root">${ssrHtml}</div></body></html>`

  return {
    html,
    clientScript: clientBuild.outputFiles[0].text,
  }
}

function languageControls(page) {
  const group = page.getByRole('group', { name: /^(Language|语言)$/ })
  return {
    group,
    en: group.getByRole('button', { name: 'EN', exact: true }),
    zh: group.getByRole('button', { name: '中文', exact: true }),
  }
}

const THEME_TOGGLE_NAME = /^(?:Dark theme|深色主题)$/
const THEME_TOGGLE_SELECTOR = 'header button[data-theme-toggle], header button[aria-label="Dark theme"], header button[aria-label="深色主题"]'

async function sampleThemeMotion(page) {
  const control = page.getByRole('button', { name: THEME_TOGGLE_NAME })
  const previous = await control.getAttribute('aria-pressed')
  const expectedPressed = String(previous !== 'true')
  const { samples, travel, target } = await control.evaluate((button, { expectedPressed, isCurrentlyDark }) => new Promise((resolve, reject) => {
    const thumb = button.querySelector('[aria-hidden="true"] > span')
    if (!thumb) {
      reject(new Error('Theme thumb missing'))
      return
    }
    const travel = thumb.getBoundingClientRect().width
    const target = isCurrentlyDark ? travel : 0
    const readX = () => new DOMMatrixReadOnly(getComputedStyle(thumb).transform).m41
    const recorded = [readX()]
    const start = performance.now()
    let settledAt = null

    button.click()

    function sample(now) {
      const x = readX()
      recorded.push(x)
      const activeTransformTransition = thumb.getAnimations().some(
        (animation) => animation.transitionProperty === 'transform' && animation.playState === 'running',
      )
      const pressedUpdated = button.getAttribute('aria-pressed') === expectedPressed
      const atTarget = Math.abs(x - target) < 0.05

      if (pressedUpdated && atTarget && !activeTransformTransition) {
        if (settledAt === null) settledAt = now
        if (now - settledAt >= 50) {
          resolve({ samples: recorded, travel, target })
          return
        }
      } else {
        settledAt = null
      }

      if (now - start > 3000) {
        resolve({ samples: recorded, travel, target })
        return
      }
      requestAnimationFrame(sample)
    }

    requestAnimationFrame(sample)
  }), { expectedPressed, isCurrentlyDark: previous === 'true' })
  await expect(control).toHaveAttribute('aria-pressed', expectedPressed)
  assert.ok(travel > 0, `theme thumb has positive width: ${travel}`)
  assert.ok(Math.abs(samples.at(-1) - target) < 0.05, `theme thumb settles at ${target}: ${JSON.stringify(samples)}`)
  return { samples, travel }
}

async function assertNoNewMobileOverflow(page, route) {
  await page.evaluate(() => document.fonts.ready)
  const layout = await page.evaluate(() => ({
    viewport: innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    overflowing: Array.from(document.querySelectorAll('body *')).flatMap((element) =>
      Array.from(element.getClientRects())
        .filter((rect) => rect.right > innerWidth + 1 || rect.left < -1)
        .map((rect) => ({ tag: element.tagName, href: element.getAttribute('href'), left: rect.left, right: rect.right }))),
  }))
  assert.ok(layout.scrollWidth <= layout.viewport + 1, `${route}: mobile overflow ${JSON.stringify(layout)}`)
}

const NATIVE_CJK_STACK =
  '"PingFang SC", "Hiragino Sans GB", "Source Han Sans SC", "Noto Sans CJK SC", "Microsoft YaHei", ui-sans-serif, system-ui, sans-serif'

const CJK_PAGE_CHAR_RE = /[\u3001-\u303f\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\ufe30-\ufe4f\uff01-\uffef]/g

function buildCjkTtf(familyName = 'Noto Sans CJK SC', chars = ['中', '目', '项']) {
  const codepoints = Array.from(
    new Set(
      chars
        .map((ch) => ch.charCodeAt(0))
        .filter((cp) => Number.isInteger(cp) && cp > 0 && cp < 0xffff),
    ),
  ).sort((a, b) => a - b)
  assert.ok(codepoints.length > 0, 'buildCjkTtf requires at least one BMP character')

  function pad4(buf) {
    const rem = buf.length % 4
    return rem === 0 ? buf : Buffer.concat([buf, Buffer.alloc(4 - rem)])
  }

  function checksum(buf) {
    const padded = pad4(buf)
    let sum = 0
    for (let i = 0; i < padded.length; i += 4) {
      sum = (sum + padded.readUInt32BE(i)) >>> 0
    }
    return sum
  }

  function buildRectGlyph(xMin, yMin, xMax, yMax) {
    const buf = Buffer.alloc(34)
    let o = 0
    buf.writeInt16BE(1, o); o += 2 // numberOfContours
    buf.writeInt16BE(xMin, o); o += 2
    buf.writeInt16BE(yMin, o); o += 2
    buf.writeInt16BE(xMax, o); o += 2
    buf.writeInt16BE(yMax, o); o += 2
    buf.writeUInt16BE(3, o); o += 2 // endPtsOfContours[0]
    buf.writeUInt16BE(0, o); o += 2 // instructionLength
    // 4 on-curve points with 16-bit deltas
    buf.writeUInt8(0x01, o++); buf.writeUInt8(0x01, o++)
    buf.writeUInt8(0x01, o++); buf.writeUInt8(0x01, o++)
    // x deltas: (xMin, yMin) -> (xMin, yMax) -> (xMax, yMax) -> (xMax, yMin)
    buf.writeInt16BE(xMin, o); o += 2
    buf.writeInt16BE(0, o); o += 2
    buf.writeInt16BE(xMax - xMin, o); o += 2
    buf.writeInt16BE(0, o); o += 2
    // y deltas
    buf.writeInt16BE(yMin, o); o += 2
    buf.writeInt16BE(yMax - yMin, o); o += 2
    buf.writeInt16BE(0, o); o += 2
    buf.writeInt16BE(-(yMax - yMin), o); o += 2
    return pad4(buf)
  }

  // Glyph 0 = .notdef (empty); Glyphs 1..N = distinct inked rectangles for each requested codepoint.
  const presetRects = [
    [300, 100, 700, 800],
    [100, 250, 900, 550],
    [100, 100, 500, 500],
  ]
  const rects = codepoints.map((_, idx) => {
    if (idx < presetRects.length) return presetRects[idx]
    const xMin = 100 + ((idx * 73) % 350)
    const yMin = 100 + ((idx * 113) % 300)
    const xMax = xMin + 250 + ((idx * 53) % 250)
    const yMax = yMin + 250 + ((idx * 89) % 250)
    return [xMin, yMin, xMax, yMax]
  })
  const glyphs = [
    Buffer.alloc(0),
    ...rects.map(([xMin, yMin, xMax, yMax]) => buildRectGlyph(xMin, yMin, xMax, yMax)),
  ]
  const glyf = Buffer.concat(glyphs)
  const loca = Buffer.alloc((glyphs.length + 1) * 4)
  let glyfOffset = 0
  for (let i = 0; i < glyphs.length; i += 1) {
    loca.writeUInt32BE(glyfOffset, i * 4)
    glyfOffset += glyphs[i].length
  }
  loca.writeUInt32BE(glyfOffset, glyphs.length * 4)

  // cmap format 4 mapping ONLY the requested codepoints
  const segCount = codepoints.length + 1
  const cmapEntrySelector = Math.floor(Math.log2(segCount))
  const cmapSearchRange = (1 << cmapEntrySelector) * 2
  const cmapRangeShift = segCount * 2 - cmapSearchRange
  const endCodes = [...codepoints, 0xffff]
  const startCodes = [...codepoints, 0xffff]
  const idDeltas = [...codepoints.map((cp, idx) => ((idx + 1) - cp) & 0xffff), 1]
  const idRangeOffsets = new Array(segCount).fill(0)
  const fmt4Len = 16 + segCount * 8
  const fmt4 = Buffer.alloc(fmt4Len)
  let o = 0
  fmt4.writeUInt16BE(4, o); o += 2 // format
  fmt4.writeUInt16BE(fmt4Len, o); o += 2 // length
  fmt4.writeUInt16BE(0, o); o += 2 // language
  fmt4.writeUInt16BE(segCount * 2, o); o += 2 // segCountX2
  fmt4.writeUInt16BE(cmapSearchRange, o); o += 2 // searchRange
  fmt4.writeUInt16BE(cmapEntrySelector, o); o += 2 // entrySelector
  fmt4.writeUInt16BE(cmapRangeShift, o); o += 2 // rangeShift
  for (const v of endCodes) { fmt4.writeUInt16BE(v, o); o += 2 }
  fmt4.writeUInt16BE(0, o); o += 2 // reservedPad
  for (const v of startCodes) { fmt4.writeUInt16BE(v, o); o += 2 }
  for (const v of idDeltas) { fmt4.writeUInt16BE(v, o); o += 2 }
  for (const v of idRangeOffsets) { fmt4.writeUInt16BE(v, o); o += 2 }

  const cmapHeader = Buffer.alloc(4 + 2 * 8)
  cmapHeader.writeUInt16BE(0, 0) // version
  cmapHeader.writeUInt16BE(2, 2) // numTables
  cmapHeader.writeUInt16BE(0, 4); cmapHeader.writeUInt16BE(3, 6); cmapHeader.writeUInt32BE(20, 8)
  cmapHeader.writeUInt16BE(3, 12); cmapHeader.writeUInt16BE(1, 14); cmapHeader.writeUInt32BE(20, 16)
  const cmap = Buffer.concat([cmapHeader, fmt4])

  const head = Buffer.alloc(54)
  head.writeUInt32BE(0x00010000, 0) // version
  head.writeUInt32BE(0x00010000, 4) // fontRevision
  head.writeUInt32BE(0, 8) // checkSumAdjustment (patched later)
  head.writeUInt32BE(0x5f0f3cf5, 12) // magicNumber
  head.writeUInt16BE(0x000b, 16) // flags
  head.writeUInt16BE(1000, 18) // unitsPerEm
  head.writeInt16BE(100, 36); head.writeInt16BE(100, 38)
  head.writeInt16BE(900, 40); head.writeInt16BE(850, 42)
  head.writeUInt16BE(0, 44) // macStyle
  head.writeUInt16BE(8, 46) // lowestRecPPEM
  head.writeInt16BE(2, 48) // fontDirectionHint
  head.writeInt16BE(1, 50) // indexToLocFormat = 32-bit
  head.writeInt16BE(0, 52) // glyphDataFormat

  const hhea = Buffer.alloc(36)
  hhea.writeUInt32BE(0x00010000, 0)
  hhea.writeInt16BE(850, 4) // ascender
  hhea.writeInt16BE(-200, 6) // descender
  hhea.writeInt16BE(0, 8) // lineGap
  hhea.writeUInt16BE(1000, 10) // advanceWidthMax
  hhea.writeInt16BE(100, 12) // minLeftSideBearing
  hhea.writeInt16BE(100, 14) // minRightSideBearing
  hhea.writeInt16BE(900, 16) // xMaxExtent
  hhea.writeInt16BE(1, 18) // caretSlopeRise
  hhea.writeUInt16BE(glyphs.length, 34) // numberOfHMetrics

  const hmtx = Buffer.alloc(glyphs.length * 4)
  const lsbs = [0, ...rects.map(([xMin]) => xMin)]
  for (let i = 0; i < glyphs.length; i += 1) {
    hmtx.writeUInt16BE(1000, i * 4)
    hmtx.writeInt16BE(lsbs[i], i * 4 + 2)
  }

  const maxp = Buffer.alloc(32)
  maxp.writeUInt32BE(0x00010000, 0)
  maxp.writeUInt16BE(glyphs.length, 4)
  maxp.writeUInt16BE(4, 6) // maxPoints
  maxp.writeUInt16BE(1, 8) // maxContours
  maxp.writeUInt16BE(2, 14) // maxZones

  const os2 = Buffer.alloc(96)
  os2.writeUInt16BE(4, 0) // version
  os2.writeInt16BE(1000, 2) // xAvgCharWidth
  os2.writeUInt16BE(400, 4) // usWeightClass
  os2.writeUInt16BE(5, 6) // usWidthClass
  os2.write('TEST', 58, 4, 'ascii')
  os2.writeUInt16BE(0x0040, 62) // fsSelection = REGULAR
  os2.writeUInt16BE(codepoints[0], 64) // usFirstCharIndex
  os2.writeUInt16BE(codepoints[codepoints.length - 1], 66) // usLastCharIndex
  os2.writeInt16BE(850, 68) // sTypoAscender
  os2.writeInt16BE(-200, 70) // sTypoDescender
  os2.writeUInt16BE(850, 74) // usWinAscent
  os2.writeUInt16BE(200, 76) // usWinDescent
  os2.writeUInt32BE(0x00040000, 78) // ulCodePageRange1 (Simplified Chinese)
  os2.writeInt16BE(500, 86) // sxHeight
  os2.writeInt16BE(700, 88) // sCapHeight

  function utf16be(str) {
    const out = Buffer.alloc(str.length * 2)
    for (let i = 0; i < str.length; i += 1) out.writeUInt16BE(str.charCodeAt(i), i * 2)
    return out
  }
  const nameEntries = [
    [1, familyName],
    [2, 'Regular'],
    [4, `${familyName} Regular`],
    [6, `${familyName.replace(/\s+/g, '')}-Regular`],
  ]
  const nameHeader = Buffer.alloc(6 + nameEntries.length * 12)
  nameHeader.writeUInt16BE(0, 0) // format
  nameHeader.writeUInt16BE(nameEntries.length, 2) // count
  nameHeader.writeUInt16BE(nameHeader.length, 4) // stringOffset
  const strChunks = []
  let strOffset = 0
  nameEntries.forEach(([nameId, text], idx) => {
    const encoded = utf16be(text)
    const rec = 6 + idx * 12
    nameHeader.writeUInt16BE(3, rec) // platformID = Windows
    nameHeader.writeUInt16BE(1, rec + 2) // encodingID = Unicode BMP
    nameHeader.writeUInt16BE(0x0409, rec + 4) // en-US
    nameHeader.writeUInt16BE(nameId, rec + 6)
    nameHeader.writeUInt16BE(encoded.length, rec + 8)
    nameHeader.writeUInt16BE(strOffset, rec + 10)
    strChunks.push(encoded)
    strOffset += encoded.length
  })
  const name = Buffer.concat([nameHeader, ...strChunks])

  const post = Buffer.alloc(32)
  post.writeUInt32BE(0x00030000, 0) // version 3.0

  const tables = [
    ['OS/2', os2],
    ['cmap', cmap],
    ['glyf', glyf],
    ['head', head],
    ['hhea', hhea],
    ['hmtx', hmtx],
    ['loca', loca],
    ['maxp', maxp],
    ['name', name],
    ['post', post],
  ].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))

  const numTables = tables.length
  const entrySelector = Math.floor(Math.log2(numTables))
  const searchRange = (1 << entrySelector) * 16
  const rangeShift = numTables * 16 - searchRange
  const sfntHeader = Buffer.alloc(12 + numTables * 16)
  sfntHeader.writeUInt32BE(0x00010000, 0)
  sfntHeader.writeUInt16BE(numTables, 4)
  sfntHeader.writeUInt16BE(searchRange, 6)
  sfntHeader.writeUInt16BE(entrySelector, 8)
  sfntHeader.writeUInt16BE(rangeShift, 10)

  let tableOffset = sfntHeader.length
  let headTableOffset = 0
  const paddedTables = []
  tables.forEach(([tag, data], idx) => {
    const rec = 12 + idx * 16
    sfntHeader.write(tag, rec, 4, 'ascii')
    sfntHeader.writeUInt32BE(checksum(data), rec + 4)
    sfntHeader.writeUInt32BE(tableOffset, rec + 8)
    sfntHeader.writeUInt32BE(data.length, rec + 12)
    if (tag === 'head') headTableOffset = tableOffset
    const padded = pad4(data)
    paddedTables.push(padded)
    tableOffset += padded.length
  })

  const font = Buffer.concat([sfntHeader, ...paddedTables])
  const adjustment = (0xb1b0afba - checksum(font)) >>> 0
  font.writeUInt32BE(adjustment, headTableOffset + 8)
  return font
}

function writeTempFontconfig(tmpDir, fontDirs) {
  const dirsXml = fontDirs.map((dir) => `  <dir>${dir}</dir>`).join('\n')
  const fontconfigPath = path.join(tmpDir, 'fonts.conf')
  fs.writeFileSync(
    fontconfigPath,
    `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">
<fontconfig>
${dirsXml}
  <cachedir>${path.join(tmpDir, 'cache')}</cachedir>
</fontconfig>
`,
  )
  return fontconfigPath
}

function getLatinFontDir(tmpDir) {
  const latinFontDir = [
    '/usr/share/fonts/truetype/dejavu',
    '/usr/share/fonts/truetype/liberation',
    '/usr/share/fonts/truetype/freefont',
  ].find((dir) => fs.existsSync(dir))
  if (latinFontDir) return latinFontDir
  const emptyFontsDir = path.join(tmpDir, 'empty-fonts')
  fs.mkdirSync(emptyFontsDir, { recursive: true })
  return emptyFontsDir
}

function getStrictLatinOnlyFontDir(tmpDir) {
  // Liberation Sans covers basic Latin/→ but lacks CJK as well as ↗, ℃/℉, ☁/☀, and ①/②,
  // avoiding false passes from DejaVu Sans's broad symbol coverage.
  const strictDir = '/usr/share/fonts/truetype/liberation'
  if (fs.existsSync(strictDir)) return strictDir
  const emptyFontsDir = path.join(tmpDir, 'empty-fonts')
  fs.mkdirSync(emptyFontsDir, { recursive: true })
  return emptyFontsDir
}

async function probeCjkGlyphs(page, fontFamily, chars = ['项', '目', '中']) {
  return page.evaluate(({ family, probeChars }) => {
    const sentinel = '\uE000'
    const size = 48
    const threshold = 16
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('2d canvas context unavailable')

    function renderAlpha(ch) {
      ctx.clearRect(0, 0, size, size)
      ctx.font = `32px ${family}`
      ctx.textBaseline = 'top'
      ctx.fillStyle = '#000'
      ctx.fillText(ch, 4, 4)
      const data = ctx.getImageData(0, 0, size, size).data
      const alpha = new Uint8Array(size * size)
      let inked = 0
      for (let i = 0, p = 3; i < alpha.length; i += 1, p += 4) {
        alpha[i] = data[p]
        if (data[p] > threshold) inked += 1
      }
      return { alpha, inked }
    }

    function diffPixels(a, b) {
      let diffs = 0
      for (let i = 0; i < a.length; i += 1) {
        if (Math.abs(a[i] - b[i]) > threshold) diffs += 1
      }
      return diffs
    }

    const rendered = probeChars.map((ch) => ({ ch, ...renderAlpha(ch) }))
    const notdef = renderAlpha(sentinel)
    const pairDiffs = []
    for (let i = 0; i < rendered.length; i += 1) {
      for (let j = i + 1; j < rendered.length; j += 1) {
        pairDiffs.push(diffPixels(rendered[i].alpha, rendered[j].alpha))
      }
    }
    const notdefDiffs = rendered.map((item) => diffPixels(item.alpha, notdef.alpha))
    const inked = rendered.map((item) => item.inked)
    const distinctAndInked =
      inked.every((count) => count >= 20) &&
      pairDiffs.every((diffs) => diffs >= 20) &&
      notdefDiffs.every((diffs) => diffs >= 20)

    return { family, chars: probeChars, inked, pairDiffs, notdefDiffs, distinctAndInked }
  }, { family: fontFamily, probeChars: chars })
}

async function probeGlyphWeightDiff(page, fontFamily, ch) {
  return page.evaluate(({ family, glyph }) => {
    const size = 48
    const threshold = 16
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('2d canvas context unavailable')

    function renderAtWeight(weight) {
      ctx.clearRect(0, 0, size, size)
      ctx.font = `${weight} 32px ${family}`
      ctx.textBaseline = 'top'
      ctx.fillStyle = '#000'
      ctx.fillText(glyph, 4, 4)
      const data = ctx.getImageData(0, 0, size, size).data
      const alpha = new Uint8Array(size * size)
      let inked = 0
      for (let i = 0, p = 3; i < alpha.length; i += 1, p += 4) {
        alpha[i] = data[p]
        if (data[p] > threshold) inked += 1
      }
      return { alpha, inked }
    }

    const regular = renderAtWeight(400)
    const bold = renderAtWeight(700)
    let diffPixels = 0
    for (let i = 0; i < regular.alpha.length; i += 1) {
      if (Math.abs(regular.alpha[i] - bold.alpha[i]) > threshold) diffPixels += 1
    }
    const weightDiffers = regular.inked >= 20 && bold.inked > regular.inked && diffPixels >= 20
    return { glyph, inked400: regular.inked, inked700: bold.inked, diffPixels, weightDiffers }
  }, { family: fontFamily, glyph: ch })
}

async function probePageCjkCoverage(page, fontFamily, explicitChars = null) {
  return page.evaluate(({ family, charsArg, charPattern }) => {
    const chars = charsArg ?? Array.from(new Set((document.body.innerText || '').match(new RegExp(charPattern, 'g')) || []))
    if (chars.length === 0) {
      return { family, chars, totalChars: 0, uncoveredChars: [], coversAll: true }
    }

    const size = 48
    const threshold = 16
    const minPixels = 8
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('2d canvas context unavailable')

    function renderAlpha(ch) {
      ctx.clearRect(0, 0, size, size)
      ctx.font = `32px ${family}`
      ctx.textBaseline = 'top'
      ctx.fillStyle = '#000'
      ctx.fillText(ch, 4, 4)
      const data = ctx.getImageData(0, 0, size, size).data
      const alpha = new Uint8Array(size * size)
      let inked = 0
      for (let i = 0, p = 3; i < alpha.length; i += 1, p += 4) {
        alpha[i] = data[p]
        if (data[p] > threshold) inked += 1
      }
      return { alpha, inked }
    }

    function diffPixels(a, b) {
      let diffs = 0
      for (let i = 0; i < a.length; i += 1) {
        if (Math.abs(a[i] - b[i]) > threshold) diffs += 1
      }
      return diffs
    }

    const notdefE000 = renderAlpha('\uE000')
    const notdefFdd0 = renderAlpha('\uFDD0')
    const uncoveredChars = []
    for (const ch of chars) {
      const rendered = renderAlpha(ch)
      const covered =
        rendered.inked >= minPixels &&
        diffPixels(rendered.alpha, notdefE000.alpha) >= minPixels &&
        diffPixels(rendered.alpha, notdefFdd0.alpha) >= minPixels
      if (!covered) uncoveredChars.push(ch)
    }

    return {
      family,
      chars,
      totalChars: chars.length,
      uncoveredChars,
      coversAll: uncoveredChars.length === 0,
    }
  }, { family: fontFamily, charsArg: explicitChars, charPattern: CJK_PAGE_CHAR_RE.source })
}

async function pageUsesBundledNoto(cdp) {
  const { root } = await cdp.send('DOM.getDocument', { depth: -1 })
  const parents = []
  function collect(node) {
    if (['HEAD', 'SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT'].includes(node.nodeName)) return
    const children = node.children || []
    if (children.some((child) => child.nodeType === 3 && child.nodeValue.trim())) {
      parents.push(node.nodeId)
    }
    for (const child of children) {
      if (child.nodeType === 1) collect(child)
    }
  }
  collect(root)

  for (const nodeId of parents) {
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
    if (fonts.some((font) =>
      font.isCustomFont && font.glyphCount > 0 && /^Noto Sans SC(?: |$)/i.test(font.familyName),
    )) return true
  }
  return false
}

async function getNodePlatformFonts(cdp, selector) {
  const { root } = await cdp.send('DOM.getDocument', { depth: -1 })
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector })
  assert.ok(nodeId > 0, `expected DOM node matching selector: ${selector}`)
  const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
  return fonts
}

async function assertRouteCjkFontUsage(browser, errors) {
  const budgetContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const homepageCjkChars = new Set()
  try {
    const budgetPage = await newPage(budgetContext)
    collectBrowserErrors(budgetPage, errors)
    const cdp = await budgetContext.newCDPSession(budgetPage)
    await cdp.send('Network.enable')
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
    await cdp.send('DOM.enable')
    await cdp.send('CSS.enable')

    const baseOrigin = new URL(baseURL).origin

    const checks = [
      ...routes.map((route) => ({ route, language: 'en' })),
      { route: '/', language: 'zh' },
      { route: '/blogs/codex-remote-guide', language: 'zh' },
    ]

    let routesUsingNoto = 0

    for (const { route, language } of checks) {
      const notoFontRequests = []
      const externalFontRequests = []
      const onResponse = (response) => {
        const url = response.url()
        if (/\.woff2?(?:\?.*)?$/i.test(url)) {
          if (new URL(url).origin !== baseOrigin) {
            externalFontRequests.push(url)
          }
          if (/noto-sans-sc.*\.woff2(?:\?.*)?$/i.test(url)) {
            notoFontRequests.push(url)
          }
        }
      }

      if (language === 'zh') {
        await budgetPage.addInitScript(() => localStorage.setItem('language', 'zh'))
      }

      budgetPage.on('response', onResponse)
      try {
        const response = await budgetPage.goto(`${baseURL}${route}`, { waitUntil: 'networkidle' })
        assert.equal(response.status(), 200, `${route} (${language}): response status`)
        await budgetPage.evaluate(() => document.fonts.ready)
        if (language === 'zh') {
          await expect(budgetPage.locator('html')).toHaveAttribute('lang', 'zh-CN')
        }
      } finally {
        budgetPage.off('response', onResponse)
      }

      assert.deepEqual(
        externalFontRequests,
        [],
        `${route} (${language}): unexpected external font requests: ${JSON.stringify(externalFontRequests)}`,
      )

      // A native-only canvas can use implicit system fallback that the actual CSS
      // stack never selects. Check which font painted this document instead.
      if (notoFontRequests.length > 0) {
        assert.ok(
          await pageUsesBundledNoto(cdp),
          `${route} (${language}): downloaded Noto without rendering any glyphs with it: ${JSON.stringify(notoFontRequests)}`,
        )
        routesUsingNoto += 1
      }

      const bodyFontFamily = await budgetPage.evaluate(() => getComputedStyle(document.body).fontFamily)
      const coverage = await probePageCjkCoverage(budgetPage, bodyFontFamily)
      assert.ok(coverage.coversAll, `${route} (${language}): rendered CJK glyphs missing: ${JSON.stringify(coverage.uncoveredChars)}`)
      if (route === '/') {
        for (const ch of coverage.chars) homepageCjkChars.add(ch)
      }
    }
    pass(`routes render CJK without external fonts (${routesUsingNoto}/${checks.length} routes used bundled Noto)`)

    const oflResponse = await budgetPage.request.get(`${baseURL}/fonts/OFL-Noto-Sans-SC.txt`)
    assert.equal(oflResponse.status(), 200, '/fonts/OFL-Noto-Sans-SC.txt: response status')
    const oflText = await oflResponse.text()
    assert.match(
      oflText,
      /^Copyright 2014-2021 Adobe \(http:\/\/www\.adobe\.com\/\), with Reserved Font Name 'Source'/,
      '/fonts/OFL-Noto-Sans-SC.txt: expected upstream Adobe 2014-2021 copyright notice',
    )
    assert.match(oflText, /SIL OPEN FONT LICENSE Version 1\.1/, '/fonts/OFL-Noto-Sans-SC.txt: expected SIL OFL 1.1 text')
    pass('exported site serves upstream Adobe 2014-2021 SIL OFL 1.1 notice at /fonts/OFL-Noto-Sans-SC.txt')

    const interOflResponse = await budgetPage.request.get(`${baseURL}/fonts/OFL-Inter.txt`)
    assert.equal(interOflResponse.status(), 200, '/fonts/OFL-Inter.txt: response status')
    const interOflText = await interOflResponse.text()
    assert.match(
      interOflText,
      /^Copyright 2016 The Inter Project Authors \(https:\/\/github\.com\/rsms\/inter\)/,
      '/fonts/OFL-Inter.txt: expected upstream Inter Project Authors copyright notice',
    )
    assert.match(interOflText, /SIL OPEN FONT LICENSE Version 1\.1/, '/fonts/OFL-Inter.txt: expected SIL OFL 1.1 text')
    pass('exported site serves upstream Inter SIL OFL 1.1 notice at /fonts/OFL-Inter.txt')
  } finally {
    await budgetContext.close()
  }
  return Array.from(homepageCjkChars)
}

async function assertControlledFullNativeCjkSkipsWebfontDownloads(homepageCjkChars, errors) {
  if (process.platform !== 'linux') {
    pass('controlled full-native CJK zero-download fixture skipped on non-Linux platform')
    return
  }

  assert.ok(homepageCjkChars.length > 0, 'controlled full-native fixture expected homepage CJK characters')
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'homepage-full-cjk-'))
  const fullFontDir = path.join(tmpDir, 'full-fonts')
  fs.mkdirSync(fullFontDir, { recursive: true })
  fs.writeFileSync(
    path.join(fullFontDir, 'full-homepage-noto-cjk-sc.ttf'),
    buildCjkTtf('Noto Sans CJK SC', homepageCjkChars),
  )
  const fontconfigPath = writeTempFontconfig(tmpDir, [fullFontDir, getLatinFontDir(tmpDir)])

  const fullBrowser = await chromium.launch({
    headless: true,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    env: { ...process.env, FONTCONFIG_FILE: fontconfigPath },
  })

  try {
    const baseOrigin = new URL(baseURL).origin
    const context = await fullBrowser.newContext({ viewport: { width: 1440, height: 1000 } })
    try {
      const page = await newPage(context)
      collectBrowserErrors(page, errors)
      const cdp = await context.newCDPSession(page)
      await cdp.send('Network.enable')
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })

      for (const language of ['en', 'zh']) {
        if (language === 'zh') {
          await page.addInitScript(() => localStorage.setItem('language', 'zh'))
        }

        const notoFontRequests = []
        const externalFontRequests = []
        const onResponse = (response) => {
          const url = response.url()
          if (/\.woff2?(?:\?.*)?$/i.test(url)) {
            if (new URL(url).origin !== baseOrigin) externalFontRequests.push(url)
            if (/noto-sans-sc.*\.woff2(?:\?.*)?$/i.test(url)) notoFontRequests.push(url)
          }
        }

        page.on('response', onResponse)
        try {
          const response = await page.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
          assert.equal(response.status(), 200, `controlled full-native / (${language}): response status`)
          await page.evaluate(() => document.fonts.ready)
          if (language === 'zh') {
            await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
          }
        } finally {
          page.off('response', onResponse)
        }

        const nativeCoverage = await probePageCjkCoverage(page, NATIVE_CJK_STACK)
        assert.equal(
          nativeCoverage.coversAll,
          true,
          `controlled full-native / (${language}): expected fixture font to cover all page CJK chars, missing ${JSON.stringify(nativeCoverage.uncoveredChars)}`,
        )
        assert.deepEqual(
          externalFontRequests,
          [],
          `controlled full-native / (${language}): unexpected external font requests: ${JSON.stringify(externalFontRequests)}`,
        )
        assert.deepEqual(
          notoFontRequests,
          [],
          `controlled full-native / (${language}): unexpected noto-sans-sc font downloads with full native coverage: ${JSON.stringify(notoFontRequests)}`,
        )
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
          `controlled full-native / (${language}): desktop overflow`,
        )
      }
      pass(
        `controlled full-native CJK fixture (${homepageCjkChars.length} homepage glyphs) skips all noto-sans-sc downloads`,
      )
    } finally {
      await context.close()
    }
  } finally {
    await fullBrowser.close()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

async function assertNoCjkSystemFontRendering(errors) {
  if (process.platform !== 'linux') {
    pass('no-CJK system font rendering check skipped on non-Linux platform')
    return
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'homepage-no-cjk-'))
  const fontconfigPath = writeTempFontconfig(tmpDir, [getStrictLatinOnlyFontDir(tmpDir)])

  const noCjkBrowser = await chromium.launch({
    headless: true,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    env: { ...process.env, FONTCONFIG_FILE: fontconfigPath },
  })

  try {
    const baseOrigin = new URL(baseURL).origin

    // 1. No-CJK with JavaScript DISABLED: statically rendered Chinese article text must still render cleanly.
    const noJsContext = await noCjkBrowser.newContext({
      viewport: { width: 1440, height: 1000 },
      javaScriptEnabled: false,
    })
    try {
      const noJsPage = await newPage(noJsContext)
      collectBrowserErrors(noJsPage, errors)
      const cdp = await noJsContext.newCDPSession(noJsPage)
      await cdp.send('Network.enable')
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
      await cdp.send('DOM.enable')
      await cdp.send('CSS.enable')

      // Negative control: confirm this Chromium instance truly has no native CJK or symbol host font.
      await noJsPage.goto('about:blank')
      const nativeControl = await probeCjkGlyphs(noJsPage, NATIVE_CJK_STACK, ['远', '程', '配'])
      assert.equal(
        nativeControl.distinctAndInked,
        false,
        `no-CJK no-JS control expected missing-glyph collapse without bundled fallback, got ${JSON.stringify(nativeControl)}`,
      )
      for (const symbolPair of [['\u2197', '\u2103', '\u2109'], ['\u2601', '\u2600'], ['\u2460', '\u2461']]) {
        const symControl = await probeCjkGlyphs(noJsPage, NATIVE_CJK_STACK, symbolPair)
        assert.equal(
          symControl.distinctAndInked,
          false,
          `no-CJK no-JS symbol control expected missing-glyph collapse for ${symbolPair.join('/')}, got ${JSON.stringify(symControl)}`,
        )
      }

      const notoSubsetResponses = []
      const notoFallbackResponses = []
      const externalFontRequests = []
      const onResponse = (response) => {
        const url = response.url()
        if (/\.woff2?(?:\?.*)?$/i.test(url)) {
          if (new URL(url).origin !== baseOrigin) externalFontRequests.push(url)
          if (/noto-sans-sc-subset-.*\.woff2(?:\?.*)?$/i.test(url) && response.status() === 200) {
            notoSubsetResponses.push(url)
          }
          if (/noto-sans-sc-fallback-.*\.woff2(?:\?.*)?$/i.test(url) && response.status() === 200) {
            notoFallbackResponses.push(url)
          }
        }
      }
      noJsPage.on('response', onResponse)
      try {
        const response = await noJsPage.goto(`${baseURL}/blogs/codex-remote-guide`, { waitUntil: 'networkidle' })
        assert.equal(response.status(), 200, 'no-CJK no-JS /blogs/codex-remote-guide: response status')
        await noJsPage.evaluate(() => document.fonts.ready)
      } finally {
        noJsPage.off('response', onResponse)
      }

      // Confirm JS was genuinely disabled while statically rendered Chinese article text is present.
      const articleText = await noJsPage.locator('article').innerText()
      assert.match(articleText, /[\u4e00-\u9fff]/, 'no-CJK no-JS /blogs/codex-remote-guide: Chinese article text present')
      assert.deepEqual(externalFontRequests, [], `no-CJK no-JS: unexpected external font requests: ${JSON.stringify(externalFontRequests)}`)
      assert.ok(notoSubsetResponses.length > 0, 'no-CJK no-JS /blogs/codex-remote-guide: expected local noto-sans-sc site subset .woff2 to load')
      assert.deepEqual(
        notoFallbackResponses,
        [],
        `no-CJK no-JS /blogs/codex-remote-guide: broad CJK fallback must not download eagerly when site subset covers all glyphs: ${JSON.stringify(notoFallbackResponses)}`,
      )
      assert.ok(
        await pageUsesBundledNoto(cdp),
        'no-CJK no-JS /blogs/codex-remote-guide: expected CDP rendered glyph attribution to use custom Noto Sans SC',
      )

      const bodyFontFamily = await noJsPage.evaluate(() => getComputedStyle(document.body).fontFamily)
      const articleProbe = await probeCjkGlyphs(noJsPage, bodyFontFamily, ['远', '程', '配'])
      assert.equal(
        articleProbe.distinctAndInked,
        true,
        `no-CJK no-JS /blogs/codex-remote-guide: expected Chinese article glyphs to render distinctly via CSS fallback, got ${JSON.stringify(articleProbe)}`,
      )
      assert.ok(
        await noJsPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        'no-CJK no-JS /blogs/codex-remote-guide: desktop overflow',
      )
      pass('statically rendered Chinese article renders via local Noto Sans SC site subset without eager broad fallback download when JS is disabled and no CJK system fonts exist')

      // Verify on-demand partitioned variable fallback for CJK radicals (U+2F08 ⼈, U+2F24 ⼤)
      // with JS disabled and no native CJK: must load ONLY the small radicals shard (< 150 KiB),
      // attribute rendered glyphs to custom Noto Sans SC (not Liberation Sans / Inter), render
      // distinct inked glyphs, and genuinely differentiate weights 400 vs 700.
      const fallbackRouteUrl = `${baseURL}/blogs/codex-remote-guide`
      {
        const radicalFallbackResponses = []
        const radicalExternalRequests = []
        const bodySizePromises = []
        const onRadicalResponse = (response) => {
          const url = response.url()
          if (/\.woff2?(?:\?.*)?$/i.test(url)) {
            if (new URL(url).origin !== baseOrigin) radicalExternalRequests.push(url)
            if (/noto-sans-sc-fallback-.*\.woff2(?:\?.*)?$/i.test(url) && response.status() === 200) {
              bodySizePromises.push(
                response.body().then((buf) => {
                  radicalFallbackResponses.push({ url, bytes: buf.length })
                }),
              )
            }
          }
        }
        const injectRadicalsRoute = async (route) => {
          const upstream = await route.fetch()
          const html = await upstream.text()
          const injected = html.replace(
            '</article>',
            '<p id="radical-probe">&#x2F08;&#x2F24;</p></article>',
          )
          assert.notEqual(injected, html, 'expected </article> closing tag in /blogs/codex-remote-guide HTML')
          await route.fulfill({ response: upstream, body: injected })
        }

        await noJsPage.route(fallbackRouteUrl, injectRadicalsRoute)
        noJsPage.on('response', onRadicalResponse)
        try {
          const response = await noJsPage.goto(fallbackRouteUrl, { waitUntil: 'networkidle' })
          assert.equal(response.status(), 200, 'no-CJK no-JS radicals probe: response status')
          await noJsPage.evaluate(() => document.fonts.ready)
          await Promise.all(bodySizePromises)
        } finally {
          noJsPage.off('response', onRadicalResponse)
          await noJsPage.unroute(fallbackRouteUrl, injectRadicalsRoute)
        }

        assert.deepEqual(
          radicalExternalRequests,
          [],
          `no-CJK no-JS radicals probe: unexpected external font requests: ${JSON.stringify(radicalExternalRequests)}`,
        )
        const totalRadicalFallbackBytes = radicalFallbackResponses.reduce((sum, item) => sum + item.bytes, 0)
        assert.equal(
          radicalFallbackResponses.length,
          1,
          `no-CJK no-JS radicals probe: expected exactly 1 partitioned fallback shard to load for ⼈/⼤, got ${JSON.stringify(radicalFallbackResponses)}`,
        )
        assert.ok(
          totalRadicalFallbackBytes > 0 && totalRadicalFallbackBytes < 150 * 1024,
          `no-CJK no-JS radicals probe: expected compact radicals fallback shard (< 150 KiB), got ${totalRadicalFallbackBytes} B (${JSON.stringify(radicalFallbackResponses)})`,
        )

        const radicalFonts = await getNodePlatformFonts(cdp, '#radical-probe')
        const notoAttributed = radicalFonts.filter(
          (font) => font.isCustomFont && font.glyphCount > 0 && /^Noto Sans SC(?: |$)/i.test(font.familyName),
        )
        const nonNotoAttributed = radicalFonts.filter(
          (font) => font.glyphCount > 0 && !/^Noto Sans SC(?: |$)/i.test(font.familyName),
        )
        assert.ok(
          notoAttributed.reduce((sum, font) => sum + font.glyphCount, 0) >= 2,
          `no-CJK no-JS radicals probe: expected ⼈/⼤ glyphs to be attributed to custom Noto Sans SC, got ${JSON.stringify(radicalFonts)}`,
        )
        assert.deepEqual(
          nonNotoAttributed,
          [],
          `no-CJK no-JS radicals probe: ⼈/⼤ must not fall back to Liberation Sans or Inter: ${JSON.stringify(radicalFonts)}`,
        )

        const radicalGlyphProbe = await probeCjkGlyphs(noJsPage, bodyFontFamily, ['\u2f08', '\u2f24'])
        assert.equal(
          radicalGlyphProbe.distinctAndInked,
          true,
          `no-CJK no-JS radicals probe: expected ⼈/⼤ to render as distinct inked glyphs, got ${JSON.stringify(radicalGlyphProbe)}`,
        )

        const radicalWeightDiff = await probeGlyphWeightDiff(noJsPage, bodyFontFamily, '\u2f08')
        assert.equal(
          radicalWeightDiff.weightDiffers,
          true,
          `no-CJK no-JS radicals probe: expected ⼈ at weight 400 vs 700 to render distinct pixels, got ${JSON.stringify(radicalWeightDiff)}`,
        )
        pass(`CJK radicals (U+2F08 ⼈, U+2F24 ⼤) load compact variable fallback shard (${totalRadicalFallbackBytes} B) with verified Noto attribution and 400-vs-700 weight rendering when JS is disabled`)
      }

      // Verify on-demand partitioned variable fallback, byte budget (< 500 KiB, NOT 4 MB),
      // real glyph attribution, and 400-vs-700 variable weight rendering for uncommon CJK
      // characters (&#x9F8D;&#x9F9C; -> 龍龜) with JS disabled and no native CJK.
      const fallbackBroadResponses = []
      const fallbackExternalRequests = []
      const fallbackBodySizePromises = []
      const onFallbackResponse = (response) => {
        const url = response.url()
        if (/\.woff2?(?:\?.*)?$/i.test(url)) {
          if (new URL(url).origin !== baseOrigin) fallbackExternalRequests.push(url)
          if (/noto-sans-sc-fallback-.*\.woff2(?:\?.*)?$/i.test(url) && response.status() === 200) {
            fallbackBodySizePromises.push(
              response.body().then((buf) => {
                fallbackBroadResponses.push({ url, bytes: buf.length })
              }),
            )
          }
        }
      }
      const injectUnknownCjkRoute = async (route) => {
        const upstream = await route.fetch()
        const html = await upstream.text()
        const injected = html.replace(
          '</article>',
          '<p id="unknown-cjk-probe"><span id="dragon-400" style="font-weight:400">&#x9F8D;</span><span id="dragon-700" style="font-weight:700">&#x9F8D;</span>&#x9F9C;</p></article>',
        )
        assert.notEqual(injected, html, 'expected </article> closing tag in /blogs/codex-remote-guide HTML')
        await route.fulfill({ response: upstream, body: injected })
      }

      await noJsPage.route(fallbackRouteUrl, injectUnknownCjkRoute)
      noJsPage.on('response', onFallbackResponse)
      try {
        const response = await noJsPage.goto(fallbackRouteUrl, { waitUntil: 'networkidle' })
        assert.equal(response.status(), 200, 'no-CJK no-JS unknown CJK probe: response status')
        await noJsPage.evaluate(() => document.fonts.ready)
        await Promise.all(fallbackBodySizePromises)
      } finally {
        noJsPage.off('response', onFallbackResponse)
        await noJsPage.unroute(fallbackRouteUrl, injectUnknownCjkRoute)
      }

      assert.deepEqual(
        fallbackExternalRequests,
        [],
        `no-CJK no-JS unknown CJK probe: unexpected external font requests: ${JSON.stringify(fallbackExternalRequests)}`,
      )
      const totalUnknownFallbackBytes = fallbackBroadResponses.reduce((sum, item) => sum + item.bytes, 0)
      assert.equal(
        fallbackBroadResponses.length,
        1,
        `no-CJK no-JS unknown CJK probe: expected exactly 1 partitioned fallback shard to load for 龍/龜, got ${JSON.stringify(fallbackBroadResponses)}`,
      )
      assert.ok(
        totalUnknownFallbackBytes > 0 && totalUnknownFallbackBytes < 500 * 1024,
        `no-CJK no-JS unknown CJK probe: uncommon-glyph fallback must stay under 500 KiB (not 4 MB), got ${totalUnknownFallbackBytes} B (${JSON.stringify(fallbackBroadResponses)})`,
      )

      const probeFonts = await getNodePlatformFonts(cdp, '#unknown-cjk-probe')
      const notoAttributed = probeFonts.filter(
        (font) => font.isCustomFont && font.glyphCount > 0 && /^Noto Sans SC(?: |$)/i.test(font.familyName),
      )
      const nonNotoAttributed = probeFonts.filter(
        (font) => font.glyphCount > 0 && !/^Noto Sans SC(?: |$)/i.test(font.familyName),
      )
      assert.ok(
        notoAttributed.reduce((sum, font) => sum + font.glyphCount, 0) >= 3,
        `no-CJK no-JS unknown CJK probe: expected 龍/龜 glyphs to be attributed to custom Noto Sans SC, got ${JSON.stringify(probeFonts)}`,
      )
      assert.deepEqual(
        nonNotoAttributed,
        [],
        `no-CJK no-JS unknown CJK probe: 龍/龜 must not fall back to Inter or non-Noto missing-glyph rendering: ${JSON.stringify(probeFonts)}`,
      )

      const unknownCjkGlyphProbe = await probeCjkGlyphs(noJsPage, bodyFontFamily, ['龍', '龜'])
      assert.equal(
        unknownCjkGlyphProbe.distinctAndInked,
        true,
        `no-CJK no-JS unknown CJK probe: expected 龍/龜 to render as distinct inked glyphs, got ${JSON.stringify(unknownCjkGlyphProbe)}`,
      )

      const dragonWeightDiff = await probeGlyphWeightDiff(noJsPage, bodyFontFamily, '龍')
      assert.equal(
        dragonWeightDiff.weightDiffers,
        true,
        `no-CJK no-JS unknown CJK probe: expected 龍 at weight 400 vs 700 to render distinct variable-font pixels, got ${JSON.stringify(dragonWeightDiff)}`,
      )
      pass(`unknown/entity CJK characters (龍/龜) load partitioned variable Noto Sans SC shard (${totalUnknownFallbackBytes} B) with verified attribution and 400-vs-700 weight rendering when JS is disabled`)

      // Verify the real /projects external-link arrow (U+2197 ↗) renders via custom Noto Sans SC
      // with JS disabled and a strict Latin-only host font (no eager fallback shard download).
      {
        const projSubsetResponses = []
        const projFallbackResponses = []
        const projExternalRequests = []
        const onProjResponse = (response) => {
          const url = response.url()
          if (/\.woff2?(?:\?.*)?$/i.test(url)) {
            if (new URL(url).origin !== baseOrigin) projExternalRequests.push(url)
            if (/noto-sans-sc-subset-.*\.woff2(?:\?.*)?$/i.test(url) && response.status() === 200) {
              projSubsetResponses.push(url)
            }
            if (/noto-sans-sc-fallback-.*\.woff2(?:\?.*)?$/i.test(url) && response.status() === 200) {
              projFallbackResponses.push(url)
            }
          }
        }
        noJsPage.on('response', onProjResponse)
        try {
          const response = await noJsPage.goto(`${baseURL}/projects`, { waitUntil: 'networkidle' })
          assert.equal(response.status(), 200, 'no-CJK no-JS /projects: response status')
          await noJsPage.evaluate(() => document.fonts.ready)
        } finally {
          noJsPage.off('response', onProjResponse)
        }

        assert.deepEqual(
          projExternalRequests,
          [],
          `no-CJK no-JS /projects: unexpected external font requests: ${JSON.stringify(projExternalRequests)}`,
        )
        assert.ok(
          projSubsetResponses.length > 0,
          'no-CJK no-JS /projects: expected local noto-sans-sc site subset .woff2 to load',
        )
        assert.deepEqual(
          projFallbackResponses,
          [],
          `no-CJK no-JS /projects: real Projects ↗ arrow should be served by the site subset without downloading fallback shards: ${JSON.stringify(projFallbackResponses)}`,
        )

        const arrowSelector = 'a[target="_blank"] > div:last-of-type > span[aria-hidden="true"]'
        const arrowText = (await noJsPage.locator(arrowSelector).first().innerText()).trim()
        assert.equal(arrowText, '\u2197', `no-CJK no-JS /projects: expected real external link indicator ↗, got ${JSON.stringify(arrowText)}`)

        const arrowFonts = await getNodePlatformFonts(cdp, arrowSelector)
        const arrowNoto = arrowFonts.filter(
          (font) => font.isCustomFont && font.glyphCount > 0 && /^Noto Sans SC(?: |$)/i.test(font.familyName),
        )
        const arrowNonNoto = arrowFonts.filter(
          (font) => font.glyphCount > 0 && !/^Noto Sans SC(?: |$)/i.test(font.familyName),
        )
        assert.ok(
          arrowNoto.reduce((sum, font) => sum + font.glyphCount, 0) >= 1,
          `no-CJK no-JS /projects: expected real ↗ arrow to be attributed to custom Noto Sans SC, got ${JSON.stringify(arrowFonts)}`,
        )
        assert.deepEqual(
          arrowNonNoto,
          [],
          `no-CJK no-JS /projects: ↗ arrow must not fall back to Liberation Sans or Inter: ${JSON.stringify(arrowFonts)}`,
        )

        const arrowGlyphProbe = await probeCjkGlyphs(noJsPage, bodyFontFamily, ['\u2197', '\u2192'])
        assert.equal(
          arrowGlyphProbe.distinctAndInked,
          true,
          `no-CJK no-JS /projects: expected ↗ and → to render as distinct inked non-.notdef glyphs, got ${JSON.stringify(arrowGlyphProbe)}`,
        )
        const arrowWeightDiff = await probeGlyphWeightDiff(noJsPage, bodyFontFamily, '\u2197')
        assert.equal(
          arrowWeightDiff.weightDiffers,
          true,
          `no-CJK no-JS /projects: expected ↗ at weight 400 vs 700 to render distinct variable-font pixels, got ${JSON.stringify(arrowWeightDiff)}`,
        )
        pass('real /projects external-link arrow (U+2197 ↗) renders via custom Noto Sans SC site subset with variable weights when JS is disabled')
      }

      // Verify on-demand compact supplemental variable shard for scientific/weather/circled symbols
      // (℃/℉, ☁/☀, ①/②) with JS disabled and a strict Latin-only host font.
      {
        const symbolFallbackResponses = []
        const symbolExternalRequests = []
        const symbolBodySizePromises = []
        const onSymbolResponse = (response) => {
          const url = response.url()
          if (/\.woff2?(?:\?.*)?$/i.test(url)) {
            if (new URL(url).origin !== baseOrigin) symbolExternalRequests.push(url)
            if (/noto-sans-sc-fallback-.*\.woff2(?:\?.*)?$/i.test(url) && response.status() === 200) {
              symbolBodySizePromises.push(
                response.body().then((buf) => {
                  symbolFallbackResponses.push({ url, bytes: buf.length })
                }),
              )
            }
          }
        }
        const injectSymbolsRoute = async (route) => {
          const upstream = await route.fetch()
          const html = await upstream.text()
          const injected = html.replace(
            '</article>',
            '<p id="symbol-probe">&#x2103;&#x2109;&#x2601;&#x2600;&#x2460;&#x2461;</p></article>',
          )
          assert.notEqual(injected, html, 'expected </article> closing tag in /blogs/codex-remote-guide HTML')
          await route.fulfill({ response: upstream, body: injected })
        }

        await noJsPage.route(fallbackRouteUrl, injectSymbolsRoute)
        noJsPage.on('response', onSymbolResponse)
        try {
          const response = await noJsPage.goto(fallbackRouteUrl, { waitUntil: 'networkidle' })
          assert.equal(response.status(), 200, 'no-CJK no-JS symbols probe: response status')
          await noJsPage.evaluate(() => document.fonts.ready)
          await Promise.all(symbolBodySizePromises)
        } finally {
          noJsPage.off('response', onSymbolResponse)
          await noJsPage.unroute(fallbackRouteUrl, injectSymbolsRoute)
        }

        assert.deepEqual(
          symbolExternalRequests,
          [],
          `no-CJK no-JS symbols probe: unexpected external font requests: ${JSON.stringify(symbolExternalRequests)}`,
        )
        const totalSymbolFallbackBytes = symbolFallbackResponses.reduce((sum, item) => sum + item.bytes, 0)
        assert.equal(
          symbolFallbackResponses.length,
          1,
          `no-CJK no-JS symbols probe: expected exactly 1 supplemental fallback shard to load for ℃/℉/☁/☀/①/②, got ${JSON.stringify(symbolFallbackResponses)}`,
        )
        assert.ok(
          totalSymbolFallbackBytes > 0 && totalSymbolFallbackBytes < 150 * 1024,
          `no-CJK no-JS symbols probe: expected compact supplemental symbol shard (< 150 KiB), got ${totalSymbolFallbackBytes} B (${JSON.stringify(symbolFallbackResponses)})`,
        )

        const symbolFonts = await getNodePlatformFonts(cdp, '#symbol-probe')
        const symbolNoto = symbolFonts.filter(
          (font) => font.isCustomFont && font.glyphCount > 0 && /^Noto Sans SC(?: |$)/i.test(font.familyName),
        )
        const symbolNonNoto = symbolFonts.filter(
          (font) => font.glyphCount > 0 && !/^Noto Sans SC(?: |$)/i.test(font.familyName),
        )
        assert.ok(
          symbolNoto.reduce((sum, font) => sum + font.glyphCount, 0) >= 6,
          `no-CJK no-JS symbols probe: expected all 6 symbol glyphs (℃/℉/☁/☀/①/②) to be attributed to custom Noto Sans SC, got ${JSON.stringify(symbolFonts)}`,
        )
        assert.deepEqual(
          symbolNonNoto,
          [],
          `no-CJK no-JS symbols probe: ℃/℉/☁/☀/①/② must not fall back to Liberation Sans or Inter: ${JSON.stringify(symbolFonts)}`,
        )

        for (const pair of [['\u2103', '\u2109'], ['\u2601', '\u2600'], ['\u2460', '\u2461']]) {
          const pairProbe = await probeCjkGlyphs(noJsPage, bodyFontFamily, pair)
          assert.equal(
            pairProbe.distinctAndInked,
            true,
            `no-CJK no-JS symbols probe: expected ${pair.join('/')} to render as distinct inked non-.notdef glyphs, got ${JSON.stringify(pairProbe)}`,
          )
        }

        const celsiusWeightDiff = await probeGlyphWeightDiff(noJsPage, bodyFontFamily, '\u2103')
        assert.equal(
          celsiusWeightDiff.weightDiffers,
          true,
          `no-CJK no-JS symbols probe: expected ℃ at weight 400 vs 700 to render distinct variable-font pixels, got ${JSON.stringify(celsiusWeightDiff)}`,
        )
        pass(`scientific/weather/circled symbols (℃/℉, ☁/☀, ①/②) load compact supplemental variable Noto Sans SC shard (${totalSymbolFallbackBytes} B) with verified attribution and 400-vs-700 weight rendering when JS is disabled`)
      }
    } finally {
      await noJsContext.close()
    }

    // 2. No-CJK with JavaScript ENABLED on / and /projects in Chinese mode.
    const context = await noCjkBrowser.newContext({ viewport: { width: 1440, height: 1000 } })
    try {
      const page = await newPage(context)
      collectBrowserErrors(page, errors)
      const cdp = await context.newCDPSession(page)
      await cdp.send('Network.enable')
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })

      await context.addInitScript(() => localStorage.setItem('language', 'zh'))

      for (const route of ['/', '/projects']) {
        const notoSubsetResponses = []
        const notoFallbackResponses = []
        const externalFontRequests = []
        const onResponse = (response) => {
          const url = response.url()
          if (/\.woff2?(?:\?.*)?$/i.test(url)) {
            if (new URL(url).origin !== baseOrigin) {
              externalFontRequests.push(url)
            }
            if (/noto-sans-sc-subset-.*\.woff2(?:\?.*)?$/i.test(url) && response.status() === 200) {
              notoSubsetResponses.push(url)
            }
            if (/noto-sans-sc-fallback-.*\.woff2(?:\?.*)?$/i.test(url) && response.status() === 200) {
              notoFallbackResponses.push(url)
            }
          }
        }

        page.on('response', onResponse)
        try {
          const response = await page.goto(`${baseURL}${route}`, { waitUntil: 'networkidle' })
          assert.equal(response.status(), 200, `no-CJK ${route}: response status`)
          await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
          await page.evaluate(() => document.fonts.ready)
        } finally {
          page.off('response', onResponse)
        }

        assert.deepEqual(
          externalFontRequests,
          [],
          `no-CJK ${route}: unexpected external font requests: ${JSON.stringify(externalFontRequests)}`,
        )
        assert.ok(
          notoSubsetResponses.length > 0,
          `no-CJK ${route}: expected locally bundled noto-sans-sc site subset .woff2 to load`,
        )
        assert.deepEqual(
          notoFallbackResponses,
          [],
          `no-CJK ${route}: broad CJK fallback must not download eagerly on normal site pages: ${JSON.stringify(notoFallbackResponses)}`,
        )

        const bodyFontFamily = await page.evaluate(() => getComputedStyle(document.body).fontFamily)
        const renderedProbe = await probeCjkGlyphs(page, bodyFontFamily, ['项', '目', '中'])
        assert.equal(
          renderedProbe.distinctAndInked,
          true,
          `no-CJK ${route}: expected 项/目/中 to render as distinct inked glyphs via bundled fallback, got ${JSON.stringify(renderedProbe)}`,
        )
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
          `no-CJK ${route}: desktop overflow`,
        )
      }
      pass('Chinese UI renders via local Noto Sans SC CSS fallback when no CJK system fonts exist')
    } finally {
      await context.close()
    }
  } finally {
    await noCjkBrowser.close()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

async function assertPartialCjkSystemFontRendering(errors) {
  if (process.platform !== 'linux') {
    pass('partial-CJK system font rendering check skipped on non-Linux platform')
    return
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'homepage-partial-cjk-'))
  const partialFontDir = path.join(tmpDir, 'partial-fonts')
  fs.mkdirSync(partialFontDir, { recursive: true })
  fs.writeFileSync(path.join(partialFontDir, 'partial-noto-cjk-sc.ttf'), buildCjkTtf('Noto Sans CJK SC', ['中', '目', '项']))
  const fontconfigPath = writeTempFontconfig(tmpDir, [partialFontDir, getLatinFontDir(tmpDir)])

  const partialBrowser = await chromium.launch({
    headless: true,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    env: { ...process.env, FONTCONFIG_FILE: fontconfigPath },
  })

  try {
    const baseOrigin = new URL(baseURL).origin
    const context = await partialBrowser.newContext({ viewport: { width: 1440, height: 1000 } })
    try {
      const page = await newPage(context)
      collectBrowserErrors(page, errors)
      const cdp = await context.newCDPSession(page)
      await cdp.send('Network.enable')
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })

      // Verify control: the partial native font covers 项目中, but NOT other Chinese characters like 周世扬.
      await page.goto('about:blank')
      const nativeProbeCovered = await probeCjkGlyphs(page, NATIVE_CJK_STACK, ['项', '目', '中'])
      assert.equal(
        nativeProbeCovered.distinctAndInked,
        true,
        `partial-CJK control expected native font to cover 项目中, got ${JSON.stringify(nativeProbeCovered)}`,
      )
      const nativeProbeUncovered = await probeCjkGlyphs(page, NATIVE_CJK_STACK, ['周', '世', '扬'])
      assert.equal(
        nativeProbeUncovered.distinctAndInked,
        false,
        `partial-CJK control expected native font to miss 周世扬, got ${JSON.stringify(nativeProbeUncovered)}`,
      )

      await context.addInitScript(() => localStorage.setItem('language', 'zh'))

      const notoFontResponses = []
      const externalFontRequests = []
      const onResponse = (response) => {
        const url = response.url()
        if (/\.woff2?(?:\?.*)?$/i.test(url)) {
          if (new URL(url).origin !== baseOrigin) externalFontRequests.push(url)
          if (/noto-sans-sc.*\.woff2(?:\?.*)?$/i.test(url) && response.status() === 200) {
            notoFontResponses.push(url)
          }
        }
      }
      page.on('response', onResponse)
      try {
        const response = await page.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
        assert.equal(response.status(), 200, 'partial-CJK /: response status')
        await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
        await page.evaluate(() => document.fonts.ready)
      } finally {
        page.off('response', onResponse)
      }

      assert.deepEqual(externalFontRequests, [], `partial-CJK /: unexpected external font requests: ${JSON.stringify(externalFontRequests)}`)
      assert.ok(notoFontResponses.length > 0, 'partial-CJK /: expected local noto-sans-sc .woff2 subsets to load for uncovered glyphs')

      const bodyFontFamily = await page.evaluate(() => getComputedStyle(document.body).fontFamily)
      const coveredProbe = await probeCjkGlyphs(page, bodyFontFamily, ['项', '目', '中'])
      assert.equal(
        coveredProbe.distinctAndInked,
        true,
        `partial-CJK /: expected 项目中 to render distinctly, got ${JSON.stringify(coveredProbe)}`,
      )
      const uncoveredProbe = await probeCjkGlyphs(page, bodyFontFamily, ['周', '世', '扬'])
      assert.equal(
        uncoveredProbe.distinctAndInked,
        true,
        `partial-CJK /: expected uncovered Chinese glyphs (周/世/扬) to fall back per-glyph to local Noto Sans SC, got ${JSON.stringify(uncoveredProbe)}`,
      )
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        'partial-CJK /: desktop overflow',
      )
      pass('partial native CJK font (covering only 项目中) falls back per-glyph to local Noto Sans SC for other Chinese characters')
    } finally {
      await context.close()
    }
  } finally {
    await partialBrowser.close()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

async function assertNoEagerInternalPrefetch(browser, errors) {
  const coldLoadCases = [
    {
      route: '/',
      activePageChunkRe: /^\/_next\/static\/chunks\/app\/page(?:-[^/]+)?\.js$/,
    },
    {
      route: '/blogs',
      activePageChunkRe: /^\/_next\/static\/chunks\/app\/\(routes\)\/blogs\/page(?:-[^/]+)?\.js$/,
    },
  ]

  for (const { route, activePageChunkRe } of coldLoadCases) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
    try {
      const page = await newPage(context)
      collectBrowserErrors(page, errors)
      const cdp = await context.newCDPSession(page)
      await cdp.send('Network.enable')
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })

      const requestedUrls = []
      const onRequest = (request) => {
        requestedUrls.push(request.url())
      }
      page.on('request', onRequest)
      try {
        const response = await page.goto(`${baseURL}${route}`, { waitUntil: 'networkidle' })
        assert.equal(response.status(), 200, `cold prefetch check ${route}: response status`)
      } finally {
        page.off('request', onRequest)
      }

      const rscPrefetches = requestedUrls.filter((url) => new URL(url).searchParams.has('_rsc'))
      assert.deepEqual(
        rscPrefetches,
        [],
        `cold load ${route}: unexpected _rsc prefetch requests: ${JSON.stringify(rscPrefetches)}`,
      )

      const pageChunks = requestedUrls
        .map((url) => decodeURIComponent(new URL(url).pathname))
        .filter((pathname) => /^\/_next\/static\/chunks\/app\/(?:.+\/)?page(?:-[^/]+)?\.js$/.test(pathname))
      assert.ok(
        pageChunks.some((pathname) => activePageChunkRe.test(pathname)),
        `cold load ${route}: expected active route chunk matching ${activePageChunkRe}, got ${JSON.stringify(pageChunks)}`,
      )
      const nonActivePageChunks = pageChunks.filter((pathname) => !activePageChunkRe.test(pathname))
      assert.deepEqual(
        nonActivePageChunks,
        [],
        `cold load ${route}: unexpected non-active route page chunks: ${JSON.stringify(nonActivePageChunks)}`,
      )

      if (route === '/') {
        await page.evaluate(() => {
          window.__spaNavMarker = 'prefetch-check'
        })
        await page.locator('header nav:visible a[href="/blogs"]').click()
        await page.waitForURL('**/blogs')
        const postLink = page.locator('#blogs-results a[href="/blogs/codex-remote-guide"]')
        await expect(postLink).toBeVisible()
        assert.equal(
          await page.evaluate(() => window.__spaNavMarker),
          'prefetch-check',
          'navigating from / to /blogs should use client-side routing',
        )

        await postLink.click()
        await page.waitForURL('**/blogs/codex-remote-guide')
        await expect(page.locator('article')).toBeVisible()
        assert.equal(
          await page.evaluate(() => window.__spaNavMarker),
          'prefetch-check',
          'navigating from /blogs to /blogs/codex-remote-guide should use client-side routing',
        )
      }
    } finally {
      await context.close()
    }
  }

  pass('cold loads skip eager internal link prefetches while click navigation stays client-side')
}

async function main() {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  })

  try {
    const page = await newPage(browser, { viewport: { width: 1440, height: 1000 } })
    const errors = []
    collectBrowserErrors(page, errors)

    for (const route of routes) {
      const response = await page.goto(`${baseURL}${route}`, { waitUntil: 'networkidle' })
      assert.equal(response.status(), 200, `${route}: response status`)
      assert.equal(await page.locator('main').count(), 1, `${route}: main landmark`)
      assert.ok((await page.locator('main').innerText()).trim(), `${route}: page content`)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${route}: desktop overflow`)
      pass(`desktop ${route}`)
    }

    await page.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    await page.keyboard.press('Tab')
    const skipLink = page.getByRole('link', { name: 'Skip to content', exact: true })
    await expect(skipLink).toBeFocused()
    await expect(skipLink).toBeInViewport()
    await page.keyboard.press('Enter')
    await expect(page.locator('#main-content')).toBeFocused()
    pass('first Tab reveals the skip link and Enter focuses main content')

    await expect(page).toHaveTitle('Shiyang (Zephyr) Zhou')
    const lang = languageControls(page)
    await expect(lang.group).toHaveAttribute('aria-label', 'Language')
    await expect(lang.en).toHaveAttribute('aria-pressed', 'true')
    await expect(lang.zh).toHaveAttribute('aria-pressed', 'false')
    await expect(page.getByRole('link', { name: 'Shiyang Zhou — Home', exact: true })).toHaveCount(1)

    async function assertNoHomeHeroActions() {
      for (const href of ['/resume', '/publications', '/projects']) {
        await expect(page.locator(`main a[href="${href}"]`)).toHaveCount(0)
        await expect(page.locator(`header nav:visible a[href="${href}"]`)).toBeVisible()
      }
    }

    await assertNoHomeHeroActions()

    async function assertHomeExternalBioLinks(expectedLinks) {
      for (const { name, href } of expectedLinks) {
        const link = page.locator('main').getByRole('link', { name, exact: true })
        await expect(link).toHaveCount(1)
        await expect(link).toHaveAttribute('href', href)
        await expect(link).toHaveAttribute('target', '_blank')
        const relTokens = ((await link.getAttribute('rel')) || '').trim().split(/\s+/)
        assert.ok(
          relTokens.includes('noopener') && relTokens.includes('noreferrer'),
          `expected rel="noopener noreferrer" on "${name}", got "${await link.getAttribute('rel')}"`,
        )
      }
    }

    await assertHomeExternalBioLinks([
      { name: 'Department of Atmospheric and Oceanic Sciences (AOS)', href: 'https://aos.fudan.edu.cn/' },
      { name: 'Prof. Wen Zhou', href: 'http://www.wenzhou-clim.com/' },
    ])

    await lang.en.click()
    await expect(lang.en).toHaveAttribute('aria-pressed', 'true')
    await expect(lang.zh).toHaveAttribute('aria-pressed', 'false')

    await lang.zh.click()
    await page.waitForFunction(() => localStorage.getItem('language') === 'zh')
    await expect(lang.group).toHaveAttribute('aria-label', '语言')
    await expect(lang.en).toHaveAttribute('aria-pressed', 'false')
    await expect(lang.zh).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('link', { name: 'Shiyang Zhou（周世扬） — 首页', exact: true })).toHaveCount(1)
    await expect(page.locator('main')).toContainText('我目前正在')
    await expect(page).toHaveTitle('周世扬')
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await assertHomeExternalBioLinks([
      { name: '大气与海洋科学系', href: 'https://aos.fudan.edu.cn/' },
      { name: '周文教授', href: 'http://www.wenzhou-clim.com/' },
    ])
    pass('homepage external bio links preserve href, target="_blank", and rel="noopener noreferrer" in EN and ZH')
    await assertNoHomeHeroActions()
    pass('homepage has no duplicate Resume, Publications, or Projects hero links in EN and ZH')
    const chineseContent = await page.locator('main').innerText()
    assert.match(chineseContent, /[\u4e00-\u9fff]/)
    await page.reload({ waitUntil: 'networkidle' })
    await expect.poll(() => page.locator('main').innerText()).toBe(chineseContent)
    await expect(page).toHaveTitle('周世扬')
    await expect(lang.en).toHaveAttribute('aria-pressed', 'false')
    await expect(lang.zh).toHaveAttribute('aria-pressed', 'true')
    pass('language selection survives reload')

    await page.locator('header nav:visible a[href="/blogs"]').click()
    await page.waitForURL('**/blogs')
    await expect(page).toHaveTitle('博客 · 周世扬')
    await page.goto(`${baseURL}/blogs/codex-remote-guide`, { waitUntil: 'networkidle' })
    await expect(page).toHaveTitle('Codex APP 远程连接HPC指南 · 周世扬')
    await lang.en.click()
    await page.waitForFunction(() => localStorage.getItem('language') === 'en')
    await expect(lang.group).toHaveAttribute('aria-label', 'Language')
    await expect(lang.en).toHaveAttribute('aria-pressed', 'true')
    await expect(lang.zh).toHaveAttribute('aria-pressed', 'false')
    await expect(page).toHaveTitle('Codex APP Remote HPC Guide · Shiyang (Zephyr) Zhou')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await page.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    await expect(page.locator('main')).toContainText('I am currently pursuing')
    await expect(page).toHaveTitle('Shiyang (Zephyr) Zhou')
    pass('language switches back to English and synchronizes document titles across routes')

    const themeControl = page.getByRole('button', { name: /Dark theme|深色主题/ })
    assert.equal(await themeControl.evaluate((control) => control.tagName), 'BUTTON')
    const wasDark = await page.locator('html').evaluate((html) => html.classList.contains('dark'))
    await expect(themeControl).toHaveAttribute('aria-label', 'Dark theme')
    await expect(themeControl).toHaveAttribute('aria-pressed', String(wasDark))
    await themeControl.click()
    await page.waitForFunction((previous) => document.documentElement.classList.contains('dark') !== previous, wasDark)
    await expect(themeControl).toHaveAttribute('aria-label', 'Dark theme')
    await expect(themeControl).toHaveAttribute('aria-pressed', String(!wasDark))
    await page.reload({ waitUntil: 'networkidle' })
    await expect.poll(() => page.locator('html').evaluate((html) => html.classList.contains('dark'))).toBe(!wasDark)
    await expect(themeControl).toHaveAttribute('aria-label', 'Dark theme')
    await expect(themeControl).toHaveAttribute('aria-pressed', String(!wasDark))
    pass('theme selection survives reload')
    await themeControl.focus()
    await page.keyboard.press('Enter')
    await page.waitForFunction((expected) => document.documentElement.classList.contains('dark') === expected, wasDark)
    await expect(themeControl).toHaveAttribute('aria-label', 'Dark theme')
    await expect(themeControl).toHaveAttribute('aria-pressed', String(wasDark))
    await page.keyboard.press('Space')
    await page.waitForFunction((expected) => document.documentElement.classList.contains('dark') === expected, !wasDark)
    await expect(themeControl).toHaveAttribute('aria-label', 'Dark theme')
    await expect(themeControl).toHaveAttribute('aria-pressed', String(!wasDark))
    pass('theme supports Enter and Space')
    await lang.zh.click()
    await expect(themeControl).toHaveAttribute('aria-label', '深色主题')
    await expect(themeControl).toHaveAttribute('aria-pressed', String(!wasDark))
    await themeControl.click()
    await expect(themeControl).toHaveAttribute('aria-label', '深色主题')
    await expect(themeControl).toHaveAttribute('aria-pressed', String(wasDark))
    await themeControl.click()
    await expect(themeControl).toHaveAttribute('aria-label', '深色主题')
    await expect(themeControl).toHaveAttribute('aria-pressed', String(!wasDark))
    await lang.en.click()
    await expect(themeControl).toHaveAttribute('aria-label', 'Dark theme')
    await expect(themeControl).toHaveAttribute('aria-pressed', String(!wasDark))
    pass('theme toggle exposes static localized dark theme label with aria-pressed state')

    for (const route of ['/blogs', '/projects']) {
      await page.goto(`${baseURL}${route}`, { waitUntil: 'networkidle' })
      const main = page.locator('main')
      const links = main.locator(route === '/projects' ? '#projects-results a' : '#blogs-results a')
      const linkOrder = () => links.evaluateAll((items) => items.map((item) => item.getAttribute('href')))
      const originalOrder = await linkOrder()
      assert.ok(originalOrder.length > 0, `${route}: list has entries`)
      for (const language of ['en', 'zh']) {
        await lang[language].click()
        await expect(page.locator('html')).toHaveAttribute('lang', language === 'en' ? 'en' : 'zh-CN')
        await expect(main.locator('input[type="search"], [role="searchbox"]')).toHaveCount(0)
        assert.deepEqual(await linkOrder(), originalOrder, `${route}: list order in ${language}`)
        if (route === '/projects') {
          await expect(main.locator('button[aria-pressed]')).toHaveCount(0)
          const list = main.locator('#projects-results > ul')
          await expect(list).toHaveCount(1)
          await expect(list.getByRole('heading', { level: 2 })).toHaveText([
            'OpenLBM',
            'SpeedyWeather.jl',
            'Graph Weather',
            'xue',
            'PlaSiC',
            'Skyborn',
            'atmospheric-science-research',
            't3code-tray-patch',
            'cpa-plugin-key-billing',
            'FudanGraduateTeachingEvaluation',
          ])
          await expect(links).toHaveCount(10)
          const openLBM = links.first()
          await expect(openLBM.getByRole('heading', { name: 'OpenLBM', exact: true })).toBeVisible()
          await expect(openLBM).toHaveAttribute('href', 'https://github.com/zsy1207/OpenLBM')
          await expect(links.filter({ has: page.getByRole('heading', { name: 'OpenLBM', exact: true }) })).toHaveCount(1)
          await expect(main.locator('#projects-results a[href="https://github.com/zsy1207/OpenLBM"]')).toHaveCount(1)
          await expect(openLBM).toHaveAttribute('target', '_blank')
          await expect(openLBM).toHaveAttribute('rel', 'noopener noreferrer')
          await expect(openLBM).toContainText(language === 'en' ? 'dry linear baroclinic model' : '干线性斜压模式')
          await expect(openLBM).toContainText(language === 'en' ? 'Atmospheric Model' : '大气模式')
          await expect(openLBM).toContainText(language === 'en' ? 'View on GitHub' : '查看 GitHub')
          await expect(list.getByText(language === 'en' ? 'Contributor' : '贡献者', { exact: true })).toHaveCount(6)
          await expect(links.filter({ has: page.getByRole('heading', { name: 'Graph Weather' }) }))
            .toContainText(language === 'en' ? 'Contributor' : '贡献者')
        } else {
          await expect(main.locator('button[aria-pressed]')).toHaveCount(0)
          await expect(main.getByText(language === 'en' ? '1 post' : '1 篇文章', { exact: true })).toBeVisible()
        }
      }
      await lang.en.click()
      await expect(page.locator('html')).toHaveAttribute('lang', 'en')
      pass(
        route === '/projects'
          ? '/projects shows one ordered list with localized contributor tags'
          : `${route} hides redundant tag filters and displays localized post count summary`,
      )
    }

    await page.goto(`${baseURL}/blogs`, { waitUntil: 'networkidle' })
    const blogStatusRegion = page.locator('main [role="status"]')
    await expect(blogStatusRegion).toHaveCount(1)
    await expect(blogStatusRegion).toHaveAttribute('aria-live', 'polite')
    await expect(blogStatusRegion).toHaveAttribute('aria-atomic', 'true')
    await expect(blogStatusRegion).toHaveAttribute('lang', 'en')
    await expect(blogStatusRegion).toHaveText('')
    await lang.zh.click()
    await expect(blogStatusRegion).toHaveAttribute('lang', 'zh-CN')
    await expect(blogStatusRegion).toHaveText('')
    await lang.en.click()
    await expect(blogStatusRegion).toHaveAttribute('lang', 'en')
    await expect(blogStatusRegion).toHaveText('')
    pass('/blogs mounts a persistent polite live region and emits no unsolicited status text on the single-post dataset')

    const blogFixturePage = await newPage(browser, { viewport: { width: 1440, height: 1000 } })
    collectBrowserErrors(blogFixturePage, errors)
    const fixtureUrl = `${baseURL}/__test-blogs-fixture`
    await blogFixturePage.route(fixtureUrl, (route) => route.fulfill({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      body: '<!doctype html><html lang="en"><body><div id="root"></div></body></html>',
    }))
    await blogFixturePage.goto(fixtureUrl, { waitUntil: 'domcontentloaded' })
    await blogFixturePage.addScriptTag({ content: await buildBlogsMultiPostFixtureBundle() })

    const fixtureLang = languageControls(blogFixturePage)
    const fixtureStatus = blogFixturePage.locator('main [role="status"]')
    const fixtureResults = blogFixturePage.locator('#blogs-results a')
    const allChipEn = blogFixturePage.getByRole('button', { name: /^All(?:\s*\d+)?$/ })
    const experienceChipEn = blogFixturePage.getByRole('button', { name: /^Experience(?:\s*\d+)?$/ })
    const expressionChipEn = blogFixturePage.getByRole('button', { name: /^Expression(?:\s*\d+)?$/ })

    await expect(allChipEn).toBeVisible()
    await expect(experienceChipEn).toBeVisible()
    await expect(expressionChipEn).toBeVisible()
    await expect(allChipEn).toHaveAttribute('aria-pressed', 'true')
    await expect(fixtureResults).toHaveCount(2)
    await expect(fixtureStatus).toHaveCount(1)
    await expect(fixtureStatus).toHaveAttribute('aria-live', 'polite')
    await expect(fixtureStatus).toHaveAttribute('aria-atomic', 'true')
    await expect(fixtureStatus).toHaveAttribute('lang', 'en')
    await expect(fixtureStatus).toHaveText('')

    await fixtureLang.zh.click()
    await expect(fixtureStatus).toHaveAttribute('lang', 'zh-CN')
    await expect(fixtureStatus).toHaveText('')
    await fixtureLang.en.click()
    await expect(fixtureStatus).toHaveAttribute('lang', 'en')
    await expect(fixtureStatus).toHaveText('')

    await experienceChipEn.focus()
    await blogFixturePage.keyboard.press('Enter')
    await expect(experienceChipEn).toHaveAttribute('aria-pressed', 'true')
    await expect(experienceChipEn).toBeFocused()
    await expect(fixtureResults).toHaveCount(1)
    await expect(fixtureStatus).toHaveText('Showing 1 post for Experience.')

    await expressionChipEn.click()
    await expect(expressionChipEn).toHaveAttribute('aria-pressed', 'true')
    await expect(experienceChipEn).toHaveAttribute('aria-pressed', 'false')
    await expect(fixtureResults).toHaveCount(1)
    await expect(fixtureStatus).toHaveText('Showing 1 post for Expression.')

    await allChipEn.click()
    await expect(allChipEn).toHaveAttribute('aria-pressed', 'true')
    await expect(fixtureResults).toHaveCount(2)
    await expect(fixtureStatus).toHaveText('Showing 2 posts for All.')

    await fixtureLang.zh.click()
    await expect(fixtureStatus).toHaveAttribute('lang', 'zh-CN')
    await expect(fixtureStatus).toHaveText('显示 2 篇文章（全部）。')
    await blogFixturePage.getByRole('button', { name: /^经验(?:\s*\d+)?$/ }).click()
    await expect(fixtureResults).toHaveCount(1)
    await expect(fixtureStatus).toHaveText('显示 1 篇文章（经验）。')
    await blogFixturePage.getByRole('button', { name: /^表达(?:\s*\d+)?$/ }).click()
    await expect(fixtureResults).toHaveCount(1)
    await expect(fixtureStatus).toHaveText('显示 1 篇文章（表达）。')

    await fixtureLang.en.click()
    await expect(fixtureStatus).toHaveAttribute('lang', 'en')
    await expect(fixtureStatus).toHaveText('Showing 1 post for Expression.')
    await blogFixturePage.close()
    pass('multi-post blog fixture supports visible filters, keyboard selection, and localized live-region announcements')

    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    const codexListEntry = page.locator('#blogs-results a[href="/blogs/codex-remote-guide"]')
    await expect(codexListEntry).toHaveCount(1)
    await expect(codexListEntry).toContainText('Chinese only')
    await expect(codexListEntry).toContainText('Read in Chinese')
    await codexListEntry.click()
    await page.waitForURL('**/blogs/codex-remote-guide')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')

    const directArticleBody = page.locator('article > div')
    const articleHeadings = page.locator('article h2[id], article h3[id], article h4[id]')
    const initialHeadingIds = await articleHeadings.evaluateAll((items) => items.map((item) => item.id))
    assert.ok(initialHeadingIds.length >= 12, '/blogs/codex-remote-guide: expected heading IDs')
    assert.equal(new Set(initialHeadingIds).size, initialHeadingIds.length, 'heading IDs must be unique')

    const assertArticlePresentation = async (phase, expectedBodyLang) => {
      await expect(page.locator('article aside[role="note"], article nav')).toHaveCount(0)
      await expect(page.locator('article div.group > a[href^="#"]')).toHaveCount(0)
      await expect(page.getByRole('link', { name: /Copy link to section:|复制章节链接：/ })).toHaveCount(0)
      await expect(directArticleBody).toHaveCount(1)
      assert.equal(await directArticleBody.getAttribute('lang'), expectedBodyLang, `/blogs/codex-remote-guide (${phase}): body language boundary`)
      assert.deepEqual(
        await articleHeadings.evaluateAll((items) => items.map((item) => item.id)),
        initialHeadingIds,
        `/blogs/codex-remote-guide (${phase}): deep-link IDs remain stable`,
      )
    }

    await assertArticlePresentation('EN initial', 'zh-CN')

    await lang.zh.click()
    assert.equal(new URL(page.url()).pathname, '/blogs/codex-remote-guide', 'Global language switch stays on the same article')
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await expect(lang.zh).toHaveAttribute('aria-pressed', 'true')
    await assertArticlePresentation('ZH after global language switch', null)

    await lang.en.click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(lang.en).toHaveAttribute('aria-pressed', 'true')
    await assertArticlePresentation('EN after switching back', 'zh-CN')
    pass('blog list badge stays intact; articles omit language notices, TOC and heading icon controls while preserving body language boundaries and deep-link IDs')

    await page.goto(`${baseURL}/blogs/codex-remote-guide`, { waitUntil: 'networkidle' })
    await expect(page.locator('article pre[role="region"]')).toHaveCount(0)
    const codeBlocks = page.locator('main pre')
    const codeBlockCount = await codeBlocks.count()
    assert.ok(codeBlockCount > 0, '/blogs/codex-remote-guide: code blocks present')
    const inspectCodeBlocks = () => codeBlocks.evaluateAll((elements) => elements.map((el) => {
      const labelledBy = el.getAttribute('aria-labelledby')
      const labelEl = labelledBy ? document.getElementById(labelledBy) : null
      return {
        role: el.getAttribute('role'),
        tabIndex: el.getAttribute('tabindex'),
        lang: el.getAttribute('lang'),
        ariaLabel: el.getAttribute('aria-label'),
        labelledBy,
        labelText: labelEl?.textContent ?? null,
        labelLang: labelEl?.getAttribute('lang') ?? null,
        labelHidden: labelEl?.hasAttribute('hidden') ?? false,
      }
    }))
    const enCodeBlocks = await inspectCodeBlocks()
    for (const block of enCodeBlocks) {
      assert.equal(block.role, 'group', `English code block role: ${JSON.stringify(block)}`)
      assert.equal(block.tabIndex, '0', `English code block tabIndex: ${JSON.stringify(block)}`)
      assert.equal(block.lang, null, `English code block should inherit article lang: ${JSON.stringify(block)}`)
      assert.equal(block.ariaLabel, null, `English code block uses aria-labelledby instead of aria-label: ${JSON.stringify(block)}`)
      assert.equal(block.labelLang, 'en', `English code block label lang: ${JSON.stringify(block)}`)
      assert.equal(block.labelHidden, true, `English code block label hidden: ${JSON.stringify(block)}`)
      assert.match(block.labelText ?? '', /^(?:.+ code block|Code block)$/, `English code block label: ${JSON.stringify(block)}`)
    }
    assert.ok((await page.getByRole('group', { name: 'powershell code block' }).count()) > 0, 'English powershell code block accessible name')
    assert.ok((await page.getByRole('group', { name: 'bash code block' }).count()) > 0, 'English bash code block accessible name')

    await lang.zh.click()
    await page.waitForFunction(() => localStorage.getItem('language') === 'zh')
    await expect(page.getByRole('group', { name: 'powershell 代码块' }).first()).toBeVisible()
    const zhCodeBlocks = await inspectCodeBlocks()
    for (const block of zhCodeBlocks) {
      assert.equal(block.role, 'group', `Chinese code block role: ${JSON.stringify(block)}`)
      assert.equal(block.tabIndex, '0', `Chinese code block tabIndex: ${JSON.stringify(block)}`)
      assert.equal(block.lang, null, `Chinese code block should inherit article lang: ${JSON.stringify(block)}`)
      assert.equal(block.labelLang, 'zh-CN', `Chinese code block label lang: ${JSON.stringify(block)}`)
      assert.equal(block.labelHidden, true, `Chinese code block label hidden: ${JSON.stringify(block)}`)
      assert.match(block.labelText ?? '', /^(?:.+ 代码块|代码块)$/, `Chinese code block label: ${JSON.stringify(block)}`)
    }
    assert.ok((await page.getByRole('group', { name: 'bash 代码块' }).count()) > 0, 'Chinese bash code block accessible name')

    await lang.en.click()
    await page.waitForFunction(() => localStorage.getItem('language') === 'en')
    await expect(page.getByRole('group', { name: 'powershell code block' }).first()).toBeVisible()
    pass('blog code blocks stay keyboard-focusable without creating region landmarks and preserve language boundaries')

    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    await page.getByRole('button', { name: 'Open menu', exact: true }).click()
    await page.keyboard.press('Escape')
    const menuButton = page.getByRole('button', { name: 'Open menu', exact: true })
    await expect(menuButton).toHaveAttribute('aria-expanded', 'false')
    await expect(menuButton).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: 'Close menu', exact: true })).toHaveAttribute('aria-expanded', 'true')
    pass('mobile menu supports Escape and keyboard reopening')
    await page.locator('header nav:visible a[href="/resume"]').click()
    await page.waitForURL('**/resume')
    await expect(page.getByRole('button', { name: 'Open menu', exact: true })).toHaveCount(1)
    pass('mobile menu closes after navigation')

    await menuButton.click()
    await page.locator('.mobile-navigation-scrim').click({ position: { x: 10, y: 700 } })
    await expect(menuButton).toHaveAttribute('aria-expanded', 'false')
    pass('mobile menu closes on outside pointer interaction')

    await menuButton.click()
    await lang.zh.click()
    await expect(lang.zh).toHaveAttribute('aria-pressed', 'true')
    await expect(lang.en).toHaveAttribute('aria-pressed', 'false')
    await expect(page.getByRole('link', { name: '周世扬 — 首页', exact: true })).toHaveCount(1)
    await expect(page.getByRole('button', { name: '关闭菜单', exact: true })).toHaveAttribute('aria-expanded', 'true')
    await page.getByRole('button', { name: '关闭菜单', exact: true }).click()
    await expect(page.getByRole('button', { name: '打开菜单', exact: true })).toHaveAttribute('aria-expanded', 'false')
    await page.getByRole('button', { name: '打开菜单', exact: true }).click()
    await expect(page.getByRole('button', { name: '关闭菜单', exact: true })).toHaveAttribute('aria-expanded', 'true')
    await lang.en.click()
    await expect(lang.en).toHaveAttribute('aria-pressed', 'true')
    await expect(lang.zh).toHaveAttribute('aria-pressed', 'false')
    await expect(page.getByRole('button', { name: 'Close menu', exact: true })).toHaveAttribute('aria-expanded', 'true')
    pass('switching language keeps the surrounding navigation open and localizes the menu button label')

    await page.getByRole('button', { name: 'Close menu', exact: true }).click()
    await expect(menuButton).toHaveAttribute('aria-expanded', 'false')
    await page.keyboard.press('Tab')
    assert.equal(await page.evaluate(() => Boolean(document.activeElement.closest('#mobile-navigation'))), false)
    pass('closing navigation is removed from keyboard order immediately')

    await menuButton.click()
    const desktopNav = page.locator('header nav[aria-label="Main navigation"]')
    const mobileNavButton = page.locator('button[aria-controls="mobile-navigation"]')
    await page.setViewportSize({ width: 768, height: 900 })
    await expect(desktopNav).toBeHidden()
    await expect(mobileNavButton).toBeVisible()
    await expect(mobileNavButton).toHaveAttribute('aria-expanded', 'true')
    await page.setViewportSize({ width: 1024, height: 900 })
    await expect(desktopNav).toBeVisible()
    await expect(mobileNavButton).toBeHidden()
    await expect(mobileNavButton).toHaveAttribute('aria-expanded', 'false')
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(menuButton).toHaveAttribute('aria-expanded', 'false')
    pass('768px retains mobile navigation; 1024px exposes desktop navigation and resets the mobile menu')

    const readTypographyMetrics = (element) => {
      const style = getComputedStyle(element)
      return {
        tag: element.tagName.toLowerCase(),
        fontSize: parseFloat(style.fontSize),
        letterSpacing: style.letterSpacing,
        lineHeight: parseFloat(style.lineHeight),
      }
    }
    const isZeroTracking = (letterSpacing) => letterSpacing === 'normal' || Math.abs(parseFloat(letterSpacing)) < 0.01

    await page.goto(`${baseURL}/blogs/codex-remote-guide`, { waitUntil: 'networkidle' })
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    const articleMeta = page.locator('article > p').first()
    assert.equal(await articleMeta.getAttribute('lang'), null)
    const articleBody = page.locator('article > div').first()
    await expect(articleBody).toHaveAttribute('lang', 'zh-CN')
    const zhBlogTypography = await articleBody.evaluate((root) => {
      const read = (el) => {
        const style = getComputedStyle(el)
        return {
          tag: el.tagName.toLowerCase(),
          fontSize: parseFloat(style.fontSize),
          letterSpacing: style.letterSpacing,
          lineHeight: parseFloat(style.lineHeight),
        }
      }
      return {
        headings: Array.from(root.querySelectorAll('h1, h2:not(.sr-only), h3')).map(read),
        paragraphs: Array.from(root.querySelectorAll('p:not(.sr-only)')).map(read),
        codeElements: Array.from(root.querySelectorAll('pre, code, kbd')).map(read),
        inlineCodeBreak: Array.from(root.querySelectorAll(':not(pre) > code')).map((el) => ({
          text: el.textContent ?? '',
          boxDecorationBreak: getComputedStyle(el).boxDecorationBreak,
        })),
        h3SubsectionSize: (() => {
          const el = Array.from(root.querySelectorAll('h3')).find((h) => h.textContent?.includes('2.1'))
          return el ? parseFloat(getComputedStyle(el).fontSize) : null
        })(),
        strongOpenSshSize: (() => {
          const el = Array.from(root.querySelectorAll('strong')).find((s) => s.textContent?.includes('OpenSSH Client'))
          return el ? parseFloat(getComputedStyle(el).fontSize) : null
        })(),
        nestedListMargins: Array.from(root.querySelectorAll('li > ul, li > ol')).map((el) =>
          parseFloat(getComputedStyle(el).marginTop),
        ),
        topLevelListMargins: Array.from(root.querySelectorAll(':scope > ul, :scope > ol')).map((el) =>
          parseFloat(getComputedStyle(el).marginTop),
        ),
      }
    })
    assert.ok(zhBlogTypography.headings.length > 0, 'Chinese blog post renders headings')
    assert.ok(zhBlogTypography.paragraphs.length > 0, 'Chinese blog post renders paragraphs')
    assert.ok(zhBlogTypography.codeElements.length > 0, 'Chinese blog post renders code elements')
    assert.ok(zhBlogTypography.inlineCodeBreak.length > 0, 'Chinese blog post renders inline code pills')
    for (const metric of zhBlogTypography.headings) {
      assert.ok(
        isZeroTracking(metric.letterSpacing),
        `Chinese blog ${metric.tag} should have 0px/normal tracking in EN UI, got ${metric.letterSpacing}`,
      )
      if (metric.tag === 'h1') {
        assert.ok(
          Math.abs(metric.fontSize - 30) < 0.1,
          `Mobile blog h1 should be 30px, got ${metric.fontSize}px`,
        )
        const expectedDisplayLeading = metric.fontSize * 1.28
        assert.ok(
          Math.abs(metric.lineHeight - expectedDisplayLeading) < 0.1,
          `Chinese blog h1 should use --leading-display 1.28 (${expectedDisplayLeading}px), got ${metric.lineHeight}px`,
        )
      } else if (metric.tag === 'h2') {
        assert.ok(
          Math.abs(metric.fontSize - 22) < 0.1,
          `Blog h2 should be 22px, got ${metric.fontSize}px`,
        )
      } else if (metric.tag === 'h3') {
        assert.ok(
          Math.abs(metric.fontSize - 18) < 0.1,
          `Blog h3 should be 18px, got ${metric.fontSize}px`,
        )
      }
    }
    await page.setViewportSize({ width: 1280, height: 800 })
    const desktopBlogH1 = await articleBody.locator('h1').evaluate(readTypographyMetrics)
    assert.ok(
      Math.abs(desktopBlogH1.fontSize - 36) < 0.1,
      `Desktop blog h1 should be 36px, got ${desktopBlogH1.fontSize}px`,
    )
    assert.ok(
      Math.abs(desktopBlogH1.lineHeight - desktopBlogH1.fontSize * 1.28) < 0.1,
      `Desktop Chinese blog h1 should use --leading-display 1.28 (${desktopBlogH1.fontSize * 1.28}px), got ${desktopBlogH1.lineHeight}px`,
    )
    await page.setViewportSize({ width: 390, height: 844 })
    assert.ok(
      zhBlogTypography.h3SubsectionSize !== null &&
        zhBlogTypography.strongOpenSshSize !== null &&
        zhBlogTypography.h3SubsectionSize > zhBlogTypography.strongOpenSshSize,
      `Subsection heading 2.1 (${zhBlogTypography.h3SubsectionSize}px) should be larger than bold OpenSSH Client (${zhBlogTypography.strongOpenSshSize}px)`,
    )
    for (const pill of zhBlogTypography.inlineCodeBreak) {
      assert.equal(
        pill.boxDecorationBreak,
        'clone',
        `Inline code "${pill.text}" should use box-decoration-break: clone, got ${pill.boxDecorationBreak}`,
      )
    }
    if (zhBlogTypography.nestedListMargins.length > 0 && zhBlogTypography.topLevelListMargins.length > 0) {
      const minTopMargin = Math.min(...zhBlogTypography.topLevelListMargins)
      for (const nestedMargin of zhBlogTypography.nestedListMargins) {
        assert.ok(
          nestedMargin < minTopMargin,
          `Nested list margin-top (${nestedMargin}px) should be tighter than top-level list margin-top (${minTopMargin}px)`,
        )
      }
    }
    for (const metric of zhBlogTypography.paragraphs) {
      assert.ok(
        isZeroTracking(metric.letterSpacing),
        `Chinese blog p should have 0px/normal tracking in EN UI, got ${metric.letterSpacing}`,
      )
      const expectedLineHeight = metric.fontSize * 1.84
      assert.ok(
        Math.abs(metric.lineHeight - expectedLineHeight) < 0.05,
        `Chinese blog p should have 1.84 line-height (${expectedLineHeight}px), got ${metric.lineHeight}px`,
      )
    }
    for (const metric of zhBlogTypography.codeElements) {
      assert.ok(
        isZeroTracking(metric.letterSpacing),
        `Code element ${metric.tag} should keep 0px/normal tracking in EN UI, got ${metric.letterSpacing}`,
      )
    }
    const enSwitcherMetrics = await languageControls(page).en.evaluate(readTypographyMetrics)
    const zhSwitcherMetrics = await languageControls(page).zh.evaluate(readTypographyMetrics)
    assert.ok(
      isZeroTracking(enSwitcherMetrics.letterSpacing),
      `EN switcher button should keep 0px/normal tracking, got ${enSwitcherMetrics.letterSpacing}`,
    )
    assert.ok(
      isZeroTracking(zhSwitcherMetrics.letterSpacing),
      `ZH switcher button should keep 0px/normal tracking, got ${zhSwitcherMetrics.letterSpacing}`,
    )
    const copyButton = articleBody.locator('button[aria-label^="Copy "]').first()
    await expect(copyButton).toHaveAttribute('lang', 'en')
    const codeStatusRegion = articleBody.locator('[role="status"]').first()
    await expect(codeStatusRegion).toHaveAttribute('lang', 'en')
    await languageControls(page).zh.click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await expect.poll(() => articleBody.getAttribute('lang')).toBe(null)
    const zhUiCodeMetrics = await articleBody.evaluate((root) =>
      Array.from(root.querySelectorAll('pre, code, kbd')).map((el) => ({
        tag: el.tagName.toLowerCase(),
        letterSpacing: getComputedStyle(el).letterSpacing,
      })),
    )
    for (const metric of zhUiCodeMetrics) {
      assert.ok(
        isZeroTracking(metric.letterSpacing),
        `Code element ${metric.tag} should keep 0px/normal tracking in ZH UI, got ${metric.letterSpacing}`,
      )
    }
    const enSwitcherMetricsZhUi = await languageControls(page).en.evaluate(readTypographyMetrics)
    const zhSwitcherMetricsZhUi = await languageControls(page).zh.evaluate(readTypographyMetrics)
    assert.ok(
      isZeroTracking(enSwitcherMetricsZhUi.letterSpacing),
      `EN switcher button should keep 0px/normal tracking in ZH UI, got ${enSwitcherMetricsZhUi.letterSpacing}`,
    )
    assert.ok(
      isZeroTracking(zhSwitcherMetricsZhUi.letterSpacing),
      `ZH switcher button should keep 0px/normal tracking in ZH UI, got ${zhSwitcherMetricsZhUi.letterSpacing}`,
    )
    const zhCopyButton = articleBody.locator('button[aria-label^="复制 "]').first()
    await expect(zhCopyButton).toHaveAttribute('lang', 'zh-CN')
    await expect(codeStatusRegion).toHaveAttribute('lang', 'zh-CN')
    pass('blog post content language boundary and code block copy button preserve WCAG 3.1.2 lang attributes and scoped typography')

    await page.goto(`${baseURL}/publications`, { waitUntil: 'networkidle' })
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    const zhPubsH1 = await page.locator('main h1').evaluate(readTypographyMetrics)
    assert.ok(
      Math.abs(zhPubsH1.lineHeight - zhPubsH1.fontSize * 1.28) < 0.1,
      `Chinese page header h1 should use --leading-display 1.28 (${zhPubsH1.fontSize * 1.28}px), got ${zhPubsH1.lineHeight}px`,
    )
    const citations = page.locator('main ol > li p')
    const citationCount = await citations.count()
    assert.ok(citationCount > 0, 'publications page renders citations')
    for (let index = 0; index < citationCount; index += 1) {
      await expect(citations.nth(index)).toHaveAttribute('lang', 'en')
      const metric = await citations.nth(index).evaluate(readTypographyMetrics)
      const expectedTracking = metric.fontSize * -0.011
      const expectedLineHeight = metric.fontSize * 1.72
      assert.ok(
        Math.abs(parseFloat(metric.letterSpacing) - expectedTracking) < 0.02,
        `English citation #${index + 1} should have -0.011em tracking (${expectedTracking}px) in ZH UI, got ${metric.letterSpacing}`,
      )
      assert.ok(
        Math.abs(metric.lineHeight - expectedLineHeight) < 0.05,
        `English citation #${index + 1} should have 1.72 line-height (${expectedLineHeight}px) in ZH UI, got ${metric.lineHeight}px`,
      )
    }
    await languageControls(page).en.click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    const enPubsH1 = await page.locator('main h1').evaluate(readTypographyMetrics)
    assert.ok(
      Math.abs(enPubsH1.lineHeight - enPubsH1.fontSize * 1.12) < 0.1,
      `English page header h1 should use --leading-display 1.12 (${enPubsH1.fontSize * 1.12}px), got ${enPubsH1.lineHeight}px`,
    )
    for (let index = 0; index < citationCount; index += 1) {
      await expect.poll(() => citations.nth(index).getAttribute('lang')).toBe(null)
    }
    pass('publications citations toggle lang="en" and preserve Latin typography when active language is Chinese')

    for (const route of routes) {
      const response = await page.goto(`${baseURL}${route}`, { waitUntil: 'networkidle' })
      assert.equal(response.status(), 200)
      await assertNoNewMobileOverflow(page, route)
      pass(`mobile ${route}`)
    }

    await page.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'full')
    const motionContext = await browser.newContext({ colorScheme: 'light' })
    const motionPage = await newPage(motionContext)
    collectBrowserErrors(motionPage, errors)
    await motionPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    await expect(motionPage.locator('html')).toHaveAttribute('data-motion', 'full')
    const { samples: animatedPositions, travel: animatedTravel } = await sampleThemeMotion(motionPage)
    assert.ok(animatedPositions.some((position) => position > 0.01 && position < animatedTravel - 0.01), `normal theme transition includes intermediate frames: ${JSON.stringify(animatedPositions)}`)
    pass('normal theme transition has real intermediate motion frames')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced')
    const motion = await page.evaluate(() => Array.from(document.querySelectorAll('body *')).map((element) => {
      const style = getComputedStyle(element)
      return { tag: element.tagName, animation: style.animationDuration, transition: style.transitionDuration }
    }).filter(({ animation, transition }) => [...animation.split(','), ...transition.split(',')].some((duration) => parseFloat(duration) > 0.0001)))
    assert.deepEqual(motion, [], 'reduced motion disables animated CSS transitions')
    await page.getByRole('button', { name: 'Open menu', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Close menu', exact: true })).toHaveAttribute('aria-expanded', 'true')
    await page.keyboard.press('Escape')
    const previousTheme = await themeControl.getAttribute('aria-pressed')
    await themeControl.click()
    await expect(themeControl).toHaveAttribute('aria-pressed', String(previousTheme !== 'true'))
    await motionPage.emulateMedia({ reducedMotion: 'reduce' })
    await expect(motionPage.locator('html')).toHaveAttribute('data-motion', 'reduced')
    const { samples: reducedPositions, travel: reducedTravel } = await sampleThemeMotion(motionPage)
    assert.ok(reducedPositions.every((position) => Math.abs(position) < 0.05 || Math.abs(position - reducedTravel) < 0.05), `reduced motion jumps directly to the final thumb position: ${JSON.stringify(reducedPositions)}`)
    pass('reduced motion responds live and preserves menu/theme interactions')
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'full')
    await motionPage.emulateMedia({ reducedMotion: 'no-preference' })
    await expect(motionPage.locator('html')).toHaveAttribute('data-motion', 'full')
    const { samples: restoredPositions, travel: restoredTravel } = await sampleThemeMotion(motionPage)
    assert.ok(restoredPositions.some((position) => position > 0.01 && position < restoredTravel - 0.01), `restored theme transition has intermediate frames: ${JSON.stringify(restoredPositions)}`)
    pass('normal motion can be restored without reload')
    await motionContext.close()

    const touchContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
    const touchPage = await newPage(touchContext)
    collectBrowserErrors(touchPage, errors)
    await touchPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    const touchLang = languageControls(touchPage)
    for (const [name, locator] of [
      ['Dark theme', touchPage.getByRole('button', { name: 'Dark theme', exact: true })],
      ['EN', touchLang.en],
      ['中文', touchLang.zh],
      ['Open menu', touchPage.getByRole('button', { name: 'Open menu', exact: true })],
    ]) {
      const bounds = await locator.boundingBox()
      assert.ok(bounds && bounds.width >= 44 && bounds.height >= 44, `${name}: 44px touch target ${JSON.stringify(bounds)}`)
    }
    await assertNoNewMobileOverflow(touchPage, '/ (touch)')
    pass('mobile header controls provide at least 44px touch targets')

    await touchPage.goto(`${baseURL}/blogs`, { waitUntil: 'networkidle' })
    const touchBlogChips = touchPage.locator('main button[aria-pressed]')
    if (await touchBlogChips.count() > 0) {
      const selectedTouchChip = touchPage.locator('main button[aria-pressed="true"]').first()
      const selectedTouchChipBounds = await selectedTouchChip.boundingBox()
      assert.ok(
        selectedTouchChipBounds && selectedTouchChipBounds.height >= 44,
        `mobile /blogs selected FilterChip: 44px touch target height ${JSON.stringify(selectedTouchChipBounds)}`,
      )
      const selectedTouchChipAfter = await selectedTouchChip.evaluate((el) => {
        const after = getComputedStyle(el, '::after')
        return {
          bottom: after.bottom,
          borderBottomWidth: after.borderBottomWidth,
        }
      })
      assert.equal(
        selectedTouchChipAfter.bottom,
        '0px',
        `mobile /blogs selected FilterChip ::after bottom should be 0px, got ${selectedTouchChipAfter.bottom}`,
      )
      assert.equal(
        selectedTouchChipAfter.borderBottomWidth,
        '2px',
        `mobile /blogs selected FilterChip ::after border-bottom-width should be 2px, got ${selectedTouchChipAfter.borderBottomWidth}`,
      )
      await assertNoNewMobileOverflow(touchPage, '/blogs (touch)')
      pass('mobile /blogs FilterChip active underline aligns flush to bottom baseline with 44px touch target')
    } else {
      await expect(touchBlogChips).toHaveCount(0)
      await expect(touchPage.locator('main').getByText('1 post', { exact: true })).toBeVisible()
      await assertNoNewMobileOverflow(touchPage, '/blogs (touch)')
      pass('mobile /blogs hides redundant tag filters without horizontal overflow')
    }
    await touchContext.close()

    const narrowContext = await browser.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true })
    const narrowPage = await newPage(narrowContext)
    collectBrowserErrors(narrowPage, errors)
    await narrowPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    const narrowLang = languageControls(narrowPage)
    const wcagTextSpacingCss = `
      * {
        line-height: 1.5 !important;
        letter-spacing: 0.12em !important;
        word-spacing: 0.16em !important;
      }
      p {
        margin-bottom: 2em !important;
      }
    `
    for (const spacingMode of ['normal', 'wcag-1.4.12']) {
      if (spacingMode === 'wcag-1.4.12') {
        await narrowPage.addStyleTag({ content: wcagTextSpacingCss })
      }
      for (const language of ['en', 'zh']) {
        await narrowLang[language].click()
        await expect(narrowPage.locator('html')).toHaveAttribute('lang', language === 'en' ? 'en' : 'zh-CN')
        await narrowPage.evaluate(() => document.fonts.ready)
        const label = `320x568 ${language} (${spacingMode})`
        await assertNoNewMobileOverflow(narrowPage, `/ (${label})`)

        const brandSpan = narrowPage.locator('header > div > a > span').nth(1)
        const brandMetrics = await brandSpan.evaluate((el) => {
          const rect = el.getBoundingClientRect()
          const headerRect = el.closest('header').getBoundingClientRect()
          return {
            text: el.innerText.trim(),
            clientWidth: el.clientWidth,
            scrollWidth: el.scrollWidth,
            clientHeight: el.clientHeight,
            scrollHeight: el.scrollHeight,
            left: rect.left,
            right: rect.right,
            top: rect.top,
            bottom: rect.bottom,
            headerBottom: headerRect.bottom,
            viewportWidth: window.innerWidth,
          }
        })
        assert.equal(
          brandMetrics.text,
          language === 'en' ? 'S. Zhou' : '周世扬',
          `${label}: unexpected brand text ${JSON.stringify(brandMetrics)}`,
        )
        await expect(
          narrowPage.getByRole('link', {
            name: language === 'en' ? 'S. Zhou — Home' : '周世扬 — 首页',
            exact: true,
          }),
        ).toHaveCount(1)
        assert.ok(
          brandMetrics.scrollWidth <= brandMetrics.clientWidth + 1,
          `${label}: brand label horizontally clipped ${JSON.stringify(brandMetrics)}`,
        )
        assert.ok(
          brandMetrics.scrollHeight <= brandMetrics.clientHeight + 1,
          `${label}: brand label vertically clipped ${JSON.stringify(brandMetrics)}`,
        )
        assert.ok(
          brandMetrics.left >= 0 && brandMetrics.right <= brandMetrics.viewportWidth + 1,
          `${label}: brand label overflows viewport ${JSON.stringify(brandMetrics)}`,
        )

        const menuButtonName = language === 'en' ? 'Open menu' : '打开菜单'
        const themeButtonName = language === 'en' ? 'Dark theme' : '深色主题'
        const controlBounds = []
        for (const [name, locator] of [
          ['Brand', narrowPage.locator('header > div > a')],
          [themeButtonName, narrowPage.getByRole('button', { name: themeButtonName, exact: true })],
          ['EN', narrowLang.en],
          ['中文', narrowLang.zh],
          [menuButtonName, narrowPage.getByRole('button', { name: menuButtonName, exact: true })],
        ]) {
          const bounds = await locator.boundingBox()
          assert.ok(
            bounds && bounds.width >= 44 && bounds.height >= 44 && bounds.x >= 0 && bounds.x + bounds.width <= 321,
            `${label} ${name}: 44px touch target inside viewport ${JSON.stringify(bounds)}`,
          )
          controlBounds.push({ name, bounds })
        }
        for (let i = 0; i < controlBounds.length; i += 1) {
          for (let j = i + 1; j < controlBounds.length; j += 1) {
            const a = controlBounds[i].bounds
            const b = controlBounds[j].bounds
            const overlapsX = a.x < b.x + b.width - 1 && a.x + a.width > b.x + 1
            const overlapsY = a.y < b.y + b.height - 1 && a.y + a.height > b.y + 1
            assert.ok(
              !(overlapsX && overlapsY),
              `${label}: header controls overlap (${controlBounds[i].name} vs ${controlBounds[j].name}): ${JSON.stringify({ a, b })}`,
            )
          }
        }

        const openMenuBtn = narrowPage.getByRole('button', { name: menuButtonName, exact: true })
        await openMenuBtn.click()
        await expect(narrowPage.locator('#mobile-navigation')).toHaveAttribute('data-state', 'open')
        await expect.poll(() => narrowPage.evaluate(() => document.getElementById('mobile-navigation').getBoundingClientRect().height)).toBeGreaterThan(0)
        const drawerLayout = await narrowPage.evaluate(() => {
          const headerBar = document.querySelector('header > div')
          const drawer = document.getElementById('mobile-navigation')
          return {
            headerBarBottom: headerBar.getBoundingClientRect().bottom,
            drawerTop: drawer.getBoundingClientRect().top,
            drawerHeight: drawer.getBoundingClientRect().height,
          }
        })
        assert.ok(
          drawerLayout.drawerTop >= drawerLayout.headerBarBottom - 1 && drawerLayout.drawerHeight > 0,
          `${label}: mobile drawer overlaps header bar ${JSON.stringify(drawerLayout)}`,
        )
        const closeMenuName = language === 'en' ? 'Close menu' : '关闭菜单'
        await narrowPage.getByRole('button', { name: closeMenuName, exact: true }).click()
        await expect(narrowPage.locator('#mobile-navigation')).toHaveAttribute('data-state', 'closed')
      }
    }

    await narrowPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    await narrowPage.addStyleTag({ content: 'html { font-size: 200% !important; }' })
    for (const language of ['en', 'zh']) {
      await narrowLang[language].click()
      await expect(narrowPage.locator('html')).toHaveAttribute('lang', language === 'en' ? 'en' : 'zh-CN')
      await narrowPage.evaluate(() => document.fonts.ready)
      const label = `320x568 ${language} (200% text zoom)`
      const zoomMetrics = await narrowPage.evaluate(() => {
        const brandSpan = document.querySelector('header > div > a > span:nth-of-type(2)')
        const brandRect = brandSpan.getBoundingClientRect()
        const controls = Array.from(
          document.querySelectorAll('header > div > a, header > div > div > button, header > div > div > [role="group"] button'),
        ).map((el) => {
          const r = el.getBoundingClientRect()
          return {
            name: el.getAttribute('aria-label') || el.innerText.trim(),
            x: r.x,
            y: r.y,
            width: r.width,
            height: r.height,
            right: r.right,
          }
        })
        return {
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          brandScrollWidth: brandSpan.scrollWidth,
          brandClientWidth: brandSpan.clientWidth,
          brandScrollHeight: brandSpan.scrollHeight,
          brandClientHeight: brandSpan.clientHeight,
          brandLeft: brandRect.left,
          brandRight: brandRect.right,
          controls,
        }
      })
      assert.ok(
        zoomMetrics.scrollWidth <= zoomMetrics.innerWidth + 1,
        `${label}: horizontal document overflow under 200% text zoom ${JSON.stringify(zoomMetrics)}`,
      )
      assert.ok(
        zoomMetrics.brandScrollWidth <= zoomMetrics.brandClientWidth + 1 &&
          zoomMetrics.brandScrollHeight <= zoomMetrics.brandClientHeight + 1 &&
          zoomMetrics.brandLeft >= 0 &&
          zoomMetrics.brandRight <= zoomMetrics.innerWidth + 1,
        `${label}: brand label clipped or overflowing under 200% text zoom ${JSON.stringify(zoomMetrics)}`,
      )
      for (const control of zoomMetrics.controls) {
        assert.ok(
          control.width >= 44 && control.height >= 44 && control.x >= -1 && control.right <= zoomMetrics.innerWidth + 1,
          `${label} ${control.name}: control clipped or under 44px under 200% text zoom ${JSON.stringify(control)}`,
        )
      }
      for (let i = 0; i < zoomMetrics.controls.length; i += 1) {
        for (let j = i + 1; j < zoomMetrics.controls.length; j += 1) {
          const a = zoomMetrics.controls[i]
          const b = zoomMetrics.controls[j]
          const overlapsX = a.x < b.x + b.width - 1 && a.x + a.width > b.x + 1
          const overlapsY = a.y < b.y + b.height - 1 && a.y + a.height > b.y + 1
          assert.ok(
            !(overlapsX && overlapsY),
            `${label}: controls overlap under 200% text zoom (${a.name} vs ${b.name}): ${JSON.stringify({ a, b })}`,
          )
        }
      }
    }
    await narrowPage.goto(`${baseURL}/resume`, { waitUntil: 'networkidle' })
    const scrollOffsetCheck = await narrowPage.evaluate(() => {
      const header = document.querySelector('header')
      const main = document.getElementById('main-content')
      const scrollPaddingTop = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)
      window.scrollTo(0, 600)
      main.scrollIntoView()
      return {
        headerHeight: header.getBoundingClientRect().height,
        headerBottom: header.getBoundingClientRect().bottom,
        mainTop: main.getBoundingClientRect().top,
        scrollPaddingTop,
      }
    })
    assert.ok(
      scrollOffsetCheck.scrollPaddingTop >= scrollOffsetCheck.headerHeight,
      `320x568 scroll-padding-top should clear sticky header: ${JSON.stringify(scrollOffsetCheck)}`,
    )
    assert.ok(
      scrollOffsetCheck.mainTop >= scrollOffsetCheck.headerBottom - 1,
      `320x568 #main-content should stay below sticky header bottom edge: ${JSON.stringify(scrollOffsetCheck)}`,
    )
    await narrowLang.en.click()
    await expect(narrowPage.locator('html')).toHaveAttribute('lang', 'en')
    await narrowPage.addStyleTag({ content: 'html { font-size: 200% !important; }' })
    for (const enlargedViewport of [
      { width: 320, height: 568 },
      { width: 370, height: 800 },
    ]) {
      await narrowPage.setViewportSize(enlargedViewport)
      await narrowPage.evaluate(() => document.fonts.ready)
      await narrowPage.evaluate(() => {
        if (window.location.hash) {
          history.replaceState(null, '', window.location.pathname + window.location.search)
        }
        window.scrollTo(0, 600)
      })
      const skipLink = narrowPage.locator('a.skip-link')
      await skipLink.focus()
      await narrowPage.keyboard.press('Enter')
      const enlargedAnchorCheck = await narrowPage.evaluate(() => {
        const header = document.querySelector('header')
        const main = document.getElementById('main-content')
        const rootStyle = getComputedStyle(document.documentElement)
        return {
          rootFontSize: parseFloat(rootStyle.fontSize),
          scrollPaddingTop: parseFloat(rootStyle.scrollPaddingTop),
          headerHeight: Math.round(header.getBoundingClientRect().height),
          mainTop: main.getBoundingClientRect().top,
          scrollY: window.scrollY,
          hash: window.location.hash,
        }
      })
      const label = `${enlargedViewport.width}x${enlargedViewport.height} /resume en (200% root font size)`
      assert.equal(
        enlargedAnchorCheck.rootFontSize,
        32,
        `${label}: enlarged 200% root font size must remain active when exercising #main-content ${JSON.stringify(enlargedAnchorCheck)}`,
      )
      assert.equal(
        enlargedAnchorCheck.hash,
        '#main-content',
        `${label}: skip link should activate #main-content without renavigating ${JSON.stringify(enlargedAnchorCheck)}`,
      )
      assert.ok(
        enlargedAnchorCheck.scrollPaddingTop >= 272 - 1,
        `${label}: narrow 8.5rem scroll-padding-top protection (272px) must be preserved ${JSON.stringify(enlargedAnchorCheck)}`,
      )
      assert.ok(
        enlargedAnchorCheck.mainTop >= enlargedAnchorCheck.scrollPaddingTop - 1,
        `${label}: #main-content anchor offset must preserve 272px scroll-padding-top ${JSON.stringify(enlargedAnchorCheck)}`,
      )
    }
    pass('320px narrow mobile header reflows cleanly in EN/ZH across normal, WCAG 1.4.12 spacing, and 200% text-only zoom without horizontal overflow')
    await narrowContext.close()

    const compactHeaderContext = await browser.newContext({ viewport: { width: 320, height: 568 } })
    const compactHeaderPage = await newPage(compactHeaderContext)
    collectBrowserErrors(compactHeaderPage, errors)
    const compactHeaderLang = languageControls(compactHeaderPage)
    for (const viewport of [
      { width: 320, height: 568 },
      { width: 360, height: 800 },
      { width: 370, height: 800 },
    ]) {
      await compactHeaderPage.setViewportSize(viewport)
      for (const route of ['/', '/publications', '/blogs/codex-remote-guide']) {
        await compactHeaderPage.goto(`${baseURL}${route}`, { waitUntil: 'networkidle' })
        const heights = {}
        for (const language of ['en', 'zh']) {
          await compactHeaderLang[language].click()
          await expect(compactHeaderPage.locator('html')).toHaveAttribute('lang', language === 'en' ? 'en' : 'zh-CN')
          await compactHeaderPage.evaluate(() => document.fonts.ready)
          const label = `${viewport.width}x${viewport.height} ${route} ${language}`
          const metrics = await compactHeaderPage.evaluate(() => {
            const header = document.querySelector('header')
            const brandSpan = document.querySelector('header > div > a > span:nth-of-type(2)')
            return {
              headerHeight: Math.round(header.getBoundingClientRect().height),
              scrollWidth: document.documentElement.scrollWidth,
              innerWidth: window.innerWidth,
              brandText: brandSpan.innerText.trim(),
            }
          })
          heights[language] = metrics.headerHeight
          assert.equal(
            metrics.headerHeight,
            65,
            `${label}: sticky header should stay single-row 65px tall ${JSON.stringify(metrics)}`,
          )
          assert.ok(
            metrics.scrollWidth <= metrics.innerWidth + 1,
            `${label}: horizontal overflow ${JSON.stringify(metrics)}`,
          )
          assert.equal(
            metrics.brandText,
            language === 'en' ? 'S. Zhou' : '周世扬',
            `${label}: unexpected narrow brand label ${JSON.stringify(metrics)}`,
          )
          await expect(
            compactHeaderPage.getByRole('link', {
              name: language === 'en' ? 'S. Zhou — Home' : '周世扬 — 首页',
              exact: true,
            }),
          ).toHaveCount(1)
        }
        if (viewport.width === 360) {
          await compactHeaderLang.en.click()
          await expect(compactHeaderPage.locator('html')).toHaveAttribute('lang', 'en')
          const enReturnHeight = await compactHeaderPage.evaluate(() => Math.round(document.querySelector('header').getBoundingClientRect().height))
          assert.equal(heights.en, heights.zh, `360px ${route}: toggling EN -> ZH shifted header height (${heights.en} -> ${heights.zh})`)
          assert.equal(enReturnHeight, heights.zh, `360px ${route}: toggling ZH -> EN shifted header height (${heights.zh} -> ${enReturnHeight})`)
        }
      }
    }
    await compactHeaderPage.setViewportSize({ width: 384, height: 800 })
    await compactHeaderPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    for (const language of ['en', 'zh']) {
      await compactHeaderLang[language].click()
      await expect(compactHeaderPage.locator('html')).toHaveAttribute('lang', language === 'en' ? 'en' : 'zh-CN')
      await compactHeaderPage.evaluate(() => document.fonts.ready)
      const label = `384x800 ${language}`
      const restoredMetrics = await compactHeaderPage.evaluate(() => {
        const header = document.querySelector('header')
        const brandSpan = document.querySelector('header > div > a > span:nth-of-type(2)')
        return {
          headerHeight: Math.round(header.getBoundingClientRect().height),
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          brandText: brandSpan.innerText.trim(),
        }
      })
      assert.equal(restoredMetrics.headerHeight, 65, `${label}: sticky header should stay 65px tall ${JSON.stringify(restoredMetrics)}`)
      assert.ok(restoredMetrics.scrollWidth <= restoredMetrics.innerWidth + 1, `${label}: horizontal overflow ${JSON.stringify(restoredMetrics)}`)
      assert.equal(
        restoredMetrics.brandText,
        language === 'en' ? 'Shiyang Zhou' : '周世扬',
        `${label}: unexpected brand label at 24rem ${JSON.stringify(restoredMetrics)}`,
      )
      await expect(
        compactHeaderPage.getByRole('link', {
          name: language === 'en' ? 'Shiyang Zhou — Home' : '周世扬 — 首页',
          exact: true,
        }),
      ).toHaveCount(1)
    }
    pass('320px/360px/370px headers stay 65px tall with zero overflow, matching visible/accessible brand names across EN/ZH and restoring full brand at 384px')
    await compactHeaderContext.close()

    const desktopBreakpointContext = await browser.newContext({ viewport: { width: 1024, height: 900 } })
    const desktopBreakpointPage = await newPage(desktopBreakpointContext)
    collectBrowserErrors(desktopBreakpointPage, errors)
    await desktopBreakpointPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    const desktopBreakpointLang = languageControls(desktopBreakpointPage)
    for (const spacingMode of ['normal', 'wcag-1.4.12']) {
      if (spacingMode === 'wcag-1.4.12') {
        await desktopBreakpointPage.addStyleTag({ content: wcagTextSpacingCss })
      }
      for (const language of ['en', 'zh']) {
        await desktopBreakpointLang[language].click()
        await expect(desktopBreakpointPage.locator('html')).toHaveAttribute('lang', language === 'en' ? 'en' : 'zh-CN')
        await desktopBreakpointPage.evaluate(() => document.fonts.ready)

        const navLabel = language === 'en' ? 'Main navigation' : '主导航'
        const navLocator = desktopBreakpointPage.locator(`header nav[aria-label="${navLabel}"]`)
        const menuBtnLocator = desktopBreakpointPage.locator('button[aria-controls="mobile-navigation"]')
        await expect(navLocator).toBeVisible()
        await expect(menuBtnLocator).toBeHidden()

        const label = `1024x900 ${language} (${spacingMode})`
        const metrics = await desktopBreakpointPage.evaluate(() => {
          const header = document.querySelector('header')
          const brand = document.querySelector('header > div > a')
          const brandSpan = brand.querySelectorAll('span')[1]
          const nav = document.querySelector('header > div > nav')
          const themeBtn = document.querySelector('header > div > div > button')
          const langGroup = document.querySelector('header > div > div > [role="group"]')
          const brandRect = brand.getBoundingClientRect()
          const navRect = nav.getBoundingClientRect()
          const themeRect = themeBtn.getBoundingClientRect()
          const langRect = langGroup.getBoundingClientRect()
          const navLinkTops = Array.from(nav.querySelectorAll('a')).map((a) => Math.round(a.getBoundingClientRect().top))
          return {
            docOverflow: document.documentElement.scrollWidth - window.innerWidth,
            headerHeight: Math.round(header.getBoundingClientRect().height),
            brandText: brandSpan.innerText.trim(),
            brandScrollWidth: brandSpan.scrollWidth,
            brandClientWidth: brandSpan.clientWidth,
            brandScrollHeight: brandSpan.scrollHeight,
            brandClientHeight: brandSpan.clientHeight,
            brandRight: Math.round(brandRect.right),
            navLeft: Math.round(navRect.left),
            navRight: Math.round(navRect.right),
            navCenter: Number(((navRect.left + navRect.right) / 2).toFixed(1)),
            viewportCenter: window.innerWidth / 2,
            themeLeft: Math.round(themeRect.left),
            langRight: Math.round(langRect.right),
            viewportWidth: window.innerWidth,
            navRowCount: new Set(navLinkTops).size,
            scrollPaddingTop: parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop),
          }
        })

        assert.ok(metrics.docOverflow <= 1, `${label}: horizontal overflow ${JSON.stringify(metrics)}`)
        assert.ok(
          Math.abs(metrics.navCenter - metrics.viewportCenter) <= 1,
          `${label}: desktop nav should remain centered ${JSON.stringify(metrics)}`,
        )
        assert.equal(
          metrics.brandText,
          language === 'en' ? 'Shiyang Zhou' : 'Shiyang Zhou（周世扬）',
          `${label}: unexpected brand text ${JSON.stringify(metrics)}`,
        )
        await expect(
          desktopBreakpointPage.getByRole('link', {
            name: language === 'en' ? 'Shiyang Zhou — Home' : 'Shiyang Zhou（周世扬） — 首页',
            exact: true,
          }),
        ).toHaveCount(1)
        assert.ok(
          metrics.brandScrollWidth <= metrics.brandClientWidth + 1 && metrics.brandScrollHeight <= metrics.brandClientHeight + 1,
          `${label}: brand label clipped ${JSON.stringify(metrics)}`,
        )
        assert.ok(
          metrics.brandRight <= metrics.navLeft + 1,
          `${label}: brand overlaps top nav ${JSON.stringify(metrics)}`,
        )
        assert.ok(
          metrics.navRight <= metrics.themeLeft + 1,
          `${label}: top nav overlaps right controls ${JSON.stringify(metrics)}`,
        )
        assert.ok(
          metrics.langRight <= metrics.viewportWidth + 1,
          `${label}: right controls overflow viewport ${JSON.stringify(metrics)}`,
        )
        if (spacingMode === 'normal') {
          assert.equal(metrics.navRowCount, 1, `${label}: top nav should stay single-row in normal spacing ${JSON.stringify(metrics)}`)
        }
        assert.ok(
          metrics.scrollPaddingTop >= metrics.headerHeight,
          `${label}: scroll-padding-top should clear sticky header ${JSON.stringify(metrics)}`,
        )
      }
    }

    await desktopBreakpointPage.goto(`${baseURL}/resume`, { waitUntil: 'networkidle' })
    for (const spacingMode of ['normal', 'wcag-1.4.12']) {
      if (spacingMode === 'wcag-1.4.12') {
        await desktopBreakpointPage.addStyleTag({ content: wcagTextSpacingCss })
      }
      const desktopScrollCheck = await desktopBreakpointPage.evaluate(() => {
        const header = document.querySelector('header')
        const main = document.getElementById('main-content')
        const scrollPaddingTop = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)
        window.scrollTo(0, 600)
        main.scrollIntoView()
        return {
          headerHeight: header.getBoundingClientRect().height,
          headerBottom: header.getBoundingClientRect().bottom,
          mainTop: main.getBoundingClientRect().top,
          scrollPaddingTop,
        }
      })
      assert.ok(
        desktopScrollCheck.scrollPaddingTop >= desktopScrollCheck.headerHeight,
        `1024x900 (${spacingMode}) scroll-padding-top should clear sticky header: ${JSON.stringify(desktopScrollCheck)}`,
      )
      assert.ok(
        desktopScrollCheck.mainTop >= desktopScrollCheck.headerBottom - 1,
        `1024x900 (${spacingMode}) #main-content should stay below sticky header bottom edge: ${JSON.stringify(desktopScrollCheck)}`,
      )
    }

    await desktopBreakpointPage.setViewportSize({ width: 1440, height: 900 })
    await desktopBreakpointPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    for (const language of ['en', 'zh']) {
      await desktopBreakpointLang[language].click()
      await expect(desktopBreakpointPage.locator('html')).toHaveAttribute('lang', language === 'en' ? 'en' : 'zh-CN')
      await desktopBreakpointPage.evaluate(() => document.fonts.ready)
      const wideMetrics = await desktopBreakpointPage.evaluate(() => {
        const navRect = document.querySelector('header > div > nav').getBoundingClientRect()
        return {
          docOverflow: document.documentElement.scrollWidth - window.innerWidth,
          navCenter: Number(((navRect.left + navRect.right) / 2).toFixed(1)),
          viewportCenter: window.innerWidth / 2,
        }
      })
      assert.ok(wideMetrics.docOverflow <= 1, `1440x900 ${language}: horizontal overflow ${JSON.stringify(wideMetrics)}`)
      assert.ok(
        Math.abs(wideMetrics.navCenter - wideMetrics.viewportCenter) <= 1,
        `1440x900 ${language}: desktop nav should remain centered ${JSON.stringify(wideMetrics)}`,
      )
    }
    pass('1024px/1440px lg desktop header keeps top nav centered and visible, menu hidden, unclipped brands, zero collisions across normal/WCAG spacing, and clears anchor targets')

    for (const viewport of [
      { width: 1024, height: 768 },
      { width: 1280, height: 800 },
      { width: 1440, height: 900 },
    ]) {
      await desktopBreakpointPage.setViewportSize(viewport)
      await desktopBreakpointPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
      await desktopBreakpointPage.addStyleTag({ content: 'html { font-size: 200% !important; }' })
      for (const language of ['en', 'zh']) {
        await desktopBreakpointLang[language].click()
        await expect(desktopBreakpointPage.locator('html')).toHaveAttribute('lang', language === 'en' ? 'en' : 'zh-CN')
        await desktopBreakpointPage.evaluate(() => document.fonts.ready)

        const label = `${viewport.width}x${viewport.height} ${language} (200% text resize)`
        const navLabel = language === 'en' ? 'Main navigation' : '主导航'
        const navLocator = desktopBreakpointPage.locator(`header nav[aria-label="${navLabel}"]`)
        const menuBtnLocator = desktopBreakpointPage.locator('button[aria-controls="mobile-navigation"]')
        await expect(navLocator).toBeHidden()
        await expect(menuBtnLocator).toBeVisible()

        const metrics = await desktopBreakpointPage.evaluate(() => {
          const header = document.querySelector('header')
          const brandLink = document.querySelector('header > div > a')
          const brandSpan = brandLink.querySelectorAll('span')[1]
          const controls = Array.from(
            document.querySelectorAll('header > div > a, header > div > div > button, header > div > div > [role="group"] button'),
          ).map((el) => {
            const r = el.getBoundingClientRect()
            return {
              name: el.getAttribute('aria-label') || el.innerText.trim(),
              left: r.left,
              right: r.right,
              top: r.top,
              bottom: r.bottom,
              width: r.width,
              height: r.height,
            }
          })
          return {
            docOverflow: document.documentElement.scrollWidth - window.innerWidth,
            innerWidth: window.innerWidth,
            headerHeight: header.getBoundingClientRect().height,
            scrollPaddingTop: parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop),
            brandScrollWidth: brandSpan.scrollWidth,
            brandClientWidth: brandSpan.clientWidth,
            brandScrollHeight: brandSpan.scrollHeight,
            brandClientHeight: brandSpan.clientHeight,
            controls,
          }
        })

        assert.ok(metrics.docOverflow <= 1, `${label}: horizontal overflow ${JSON.stringify(metrics)}`)
        assert.ok(
          metrics.brandScrollWidth <= metrics.brandClientWidth + 1 && metrics.brandScrollHeight <= metrics.brandClientHeight + 1,
          `${label}: brand label clipped ${JSON.stringify(metrics)}`,
        )
        assert.ok(
          metrics.scrollPaddingTop >= metrics.headerHeight,
          `${label}: scroll-padding-top should clear sticky header ${JSON.stringify(metrics)}`,
        )
        for (const control of metrics.controls) {
          assert.ok(
            control.width >= 44 && control.height >= 44 && control.left >= -1 && control.right <= metrics.innerWidth + 1,
            `${label} ${control.name}: control out of bounds or below 44px ${JSON.stringify(control)}`,
          )
        }
        for (let i = 0; i < metrics.controls.length; i += 1) {
          for (let j = i + 1; j < metrics.controls.length; j += 1) {
            const a = metrics.controls[i]
            const b = metrics.controls[j]
            const overlapsX = a.left < b.right - 1 && a.right > b.left + 1
            const overlapsY = a.top < b.bottom - 1 && a.bottom > b.top + 1
            assert.ok(
              !(overlapsX && overlapsY),
              `${label}: header controls overlap (${a.name} vs ${b.name}): ${JSON.stringify({ a, b })}`,
            )
          }
        }

        await menuBtnLocator.click()
        await expect(desktopBreakpointPage.locator('#mobile-navigation')).toHaveAttribute('data-state', 'open')
        await expect(desktopBreakpointPage.locator('.mobile-navigation-scrim')).toHaveAttribute('data-state', 'open')
        await expect.poll(() => desktopBreakpointPage.evaluate(() => document.getElementById('mobile-navigation').getBoundingClientRect().height)).toBeGreaterThan(0)
        await expect.poll(() => desktopBreakpointPage.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.mobile-navigation-scrim')).opacity))).toBe(1)
        const drawerMetrics = await desktopBreakpointPage.evaluate(() => {
          const headerBar = document.querySelector('header > div')
          const drawer = document.getElementById('mobile-navigation')
          const scrimEl = document.querySelector('.mobile-navigation-scrim')
          const scrimStyle = getComputedStyle(scrimEl)
          const scrimRect = scrimEl.getBoundingClientRect()
          const drawerRect = drawer.getBoundingClientRect()
          const clickX = Math.round(window.innerWidth / 2)
          const clickY = Math.min(window.innerHeight - 20, Math.ceil(drawerRect.bottom) + 24)
          const hitEl = document.elementFromPoint(clickX, clickY)
          const links = Array.from(drawer.querySelectorAll('a')).map((a) => {
            const r = a.getBoundingClientRect()
            return { text: a.innerText.trim(), top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height }
          })
          return {
            headerBarBottom: headerBar.getBoundingClientRect().bottom,
            drawerTop: drawerRect.top,
            drawerBottom: drawerRect.bottom,
            drawerHeight: drawerRect.height,
            viewportWidth: window.innerWidth,
            viewportHeight: window.innerHeight,
            scrimWidth: scrimRect.width,
            scrimHeight: scrimRect.height,
            scrimDisplay: scrimStyle.display,
            scrimVisibility: scrimStyle.visibility,
            scrimPointerEvents: scrimStyle.pointerEvents,
            clickX,
            clickY,
            hitIsScrim: hitEl === scrimEl,
            linkCount: links.length,
            links,
          }
        })
        assert.ok(
          drawerMetrics.drawerTop >= drawerMetrics.headerBarBottom - 1 && drawerMetrics.drawerHeight > 0 && drawerMetrics.linkCount === 5,
          `${label}: #mobile-navigation drawer should open cleanly below header bar ${JSON.stringify(drawerMetrics)}`,
        )
        assert.notEqual(drawerMetrics.scrimDisplay, 'none', `${label}: backdrop scrim should stay rendered under 200% enlarged text`)
        assert.equal(drawerMetrics.scrimVisibility, 'visible', `${label}: backdrop scrim should be visible when drawer is open under 200% enlarged text`)
        assert.equal(drawerMetrics.scrimPointerEvents, 'auto', `${label}: backdrop scrim should be interactive when drawer is open under 200% enlarged text`)
        assert.ok(
          drawerMetrics.scrimHeight >= drawerMetrics.viewportHeight - 1 && drawerMetrics.scrimWidth >= drawerMetrics.viewportWidth - 1,
          `${label}: backdrop scrim should cover the full viewport under 200% enlarged text ${JSON.stringify(drawerMetrics)}`,
        )
        assert.ok(
          drawerMetrics.hitIsScrim,
          `${label}: backdrop scrim should intercept pointer hits below the open drawer ${JSON.stringify(drawerMetrics)}`,
        )

        await desktopBreakpointPage.evaluate(() => {
          const main = document.getElementById('main-content')
          window.__scrimInterceptMainEvents = []
          const record = (ev) => { window.__scrimInterceptMainEvents.push(ev.type) }
          window.__scrimInterceptCleanup = () => {
            for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
              main.removeEventListener(type, record, true)
            }
          }
          for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
            main.addEventListener(type, record, true)
          }
        })
        await desktopBreakpointPage.mouse.click(drawerMetrics.clickX, drawerMetrics.clickY, { delay: 50 })
        await expect(menuBtnLocator).toHaveAttribute('aria-expanded', 'false')
        await expect(desktopBreakpointPage.locator('#mobile-navigation')).toHaveAttribute('data-state', 'closed')
        await expect(desktopBreakpointPage.locator('.mobile-navigation-scrim')).toHaveAttribute('data-state', 'closed')
        await expect.poll(() => desktopBreakpointPage.evaluate(() => document.getElementById('mobile-navigation').getBoundingClientRect().height)).toBe(0)
        const leakedMainEvents = await desktopBreakpointPage.evaluate(() => {
          const events = window.__scrimInterceptMainEvents.slice()
          window.__scrimInterceptCleanup?.()
          return events
        })
        assert.deepEqual(
          leakedMainEvents,
          [],
          `${label}: clicking backdrop scrim should close drawer without leaking pointer or click events to #main-content`,
        )

        await menuBtnLocator.click()
        await expect(desktopBreakpointPage.locator('#mobile-navigation')).toHaveAttribute('data-state', 'open')
        await desktopBreakpointPage.keyboard.press('Escape')
        await expect(desktopBreakpointPage.locator('#mobile-navigation')).toHaveAttribute('data-state', 'closed')
        await expect(desktopBreakpointPage.locator('.mobile-navigation-scrim')).toHaveAttribute('data-state', 'closed')
        // The closed state precedes the end of the grid transition. Measure the next locale only after collapse.
        await expect(desktopBreakpointPage.locator('#mobile-navigation')).toHaveCSS('height', '0px')
      }

      await desktopBreakpointPage.goto(`${baseURL}/resume`, { waitUntil: 'networkidle' })
      await desktopBreakpointPage.addStyleTag({ content: 'html { font-size: 200% !important; }' })
      const zoomScrollCheck = await desktopBreakpointPage.evaluate(() => {
        const header = document.querySelector('header')
        const main = document.getElementById('main-content')
        const scrollPaddingTop = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)
        window.scrollTo(0, 600)
        main.scrollIntoView()
        return {
          headerHeight: header.getBoundingClientRect().height,
          headerBottom: header.getBoundingClientRect().bottom,
          mainTop: main.getBoundingClientRect().top,
          scrollPaddingTop,
        }
      })
      assert.ok(
        zoomScrollCheck.scrollPaddingTop >= zoomScrollCheck.headerHeight,
        `${viewport.width}x${viewport.height} (200% text resize) scroll-padding-top should clear sticky header: ${JSON.stringify(zoomScrollCheck)}`,
      )
      assert.ok(
        zoomScrollCheck.mainTop >= zoomScrollCheck.headerBottom - 1,
        `${viewport.width}x${viewport.height} (200% text resize) #main-content should stay below sticky header bottom edge: ${JSON.stringify(zoomScrollCheck)}`,
      )
    }

    await desktopBreakpointPage.setViewportSize({ width: 1280, height: 800 })
    await desktopBreakpointPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    const zoomStyleHandle = await desktopBreakpointPage.addStyleTag({ content: 'html { font-size: 200% !important; }' })
    const resizeMenuBtn = desktopBreakpointPage.locator('button[aria-controls="mobile-navigation"]')
    await expect(resizeMenuBtn).toBeVisible()
    await resizeMenuBtn.click()
    await expect(desktopBreakpointPage.locator('#mobile-navigation')).toHaveAttribute('data-state', 'open')
    await expect(desktopBreakpointPage.locator('.mobile-navigation-scrim')).toHaveAttribute('data-state', 'open')
    await expect.poll(() => desktopBreakpointPage.evaluate(() => getComputedStyle(document.querySelector('.mobile-navigation-scrim')).display)).not.toBe('none')
    await zoomStyleHandle.evaluate((el) => el.remove())
    await expect(desktopBreakpointPage.locator('#mobile-navigation')).toHaveAttribute('data-state', 'closed')
    await expect(desktopBreakpointPage.locator('.mobile-navigation-scrim')).toHaveAttribute('data-state', 'closed')
    await expect.poll(() => desktopBreakpointPage.evaluate(() => getComputedStyle(document.querySelector('.mobile-navigation-scrim')).display)).toBe('none')
    await expect(resizeMenuBtn).toBeHidden()
    await expect(desktopBreakpointPage.locator('header > div > nav')).toBeVisible()
    pass('1024x768, 1280x800, and 1440x900 viewports at 200% text resize fall back to mobile drawer without overlap or overflow and close on return to 100%')
    await desktopBreakpointContext.close()

    const initialThemeContext = await browser.newContext({ colorScheme: 'light' })
    await initialThemeContext.addInitScript(() => localStorage.setItem('theme', 'dark'))
    const initialThemePage = await newPage(initialThemeContext)
    // Keep the inline theme bootstrap but prevent React from restoring preferences.
    // This verifies the saved theme and Moon toggle state apply independently of hydration.
    await initialThemePage.route(/\/_next\/.*\.js(?:\?.*)?$/, (route) => route.abort())
    await initialThemePage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    await expect(initialThemePage.locator('html')).toHaveClass(/dark/)
    const background = await initialThemePage.locator('body').evaluate((body) => getComputedStyle(body).backgroundColor)
    const channels = background.match(/[\d.]+/g).slice(0, 3).map(Number)
    assert.ok(channels.every((channel) => channel < 40), `saved dark theme before hydration: ${background}`)
    const preHydrationThemeToggle = await initialThemePage
      .getByRole('button', { name: THEME_TOGGLE_NAME })
      .evaluate((button) => {
        const thumb = button.querySelector('[aria-hidden="true"] > span')
        const svgs = thumb ? Array.from(thumb.querySelectorAll('svg')) : []
        return {
          x: thumb ? new DOMMatrixReadOnly(getComputedStyle(thumb).transform).m41 : null,
          transitionProperty: thumb ? getComputedStyle(thumb).transitionProperty : null,
          iconDisplays: svgs.map((svg) => getComputedStyle(svg).display),
        }
      })
    assert.ok(Math.abs(preHydrationThemeToggle.x) < 0.01, `dark mode ThemeToggle thumb must start at Moon (x=0) before hydration: ${JSON.stringify(preHydrationThemeToggle)}`)
    assert.deepEqual(preHydrationThemeToggle.iconDisplays, ['block', 'none'], `dark mode ThemeToggle must display Moon and hide Sun before hydration: ${JSON.stringify(preHydrationThemeToggle)}`)
    pass('saved dark theme and Moon toggle state are applied before the client bundle loads')
    await initialThemeContext.close()

    const initialLangContext = await browser.newContext({ colorScheme: 'light' })
    await initialLangContext.addInitScript(() => localStorage.setItem('language', 'zh'))
    const initialLangPage = await newPage(initialLangContext)
    await initialLangPage.clock.install()
    await initialLangPage.route(/\/_next\/.*\.js(?:\?.*)?$/, (route) => route.abort())
    await initialLangPage.goto(`${baseURL}/`, { waitUntil: 'load' })
    await expect(initialLangPage.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await expect(initialLangPage.locator('html')).not.toHaveAttribute('data-lang-pending', /.*/)
    const preHydrationLangState = await initialLangPage.evaluate(() => {
      const rootStyle = getComputedStyle(document.documentElement)
      const langThumb = document.querySelector('.lang-switch-thumb')
      const main = document.querySelector('main')
      const h1En = document.querySelector('main h1 .lang-en')
      const h1Zh = document.querySelector('main h1 .lang-zh')
      return {
        trackingBody: rootStyle.getPropertyValue('--tracking-body').trim(),
        leadingBody: rootStyle.getPropertyValue('--leading-body').trim(),
        thumbX: langThumb ? new DOMMatrixReadOnly(getComputedStyle(langThumb).transform).m41 : null,
        thumbWidth: langThumb ? langThumb.getBoundingClientRect().width : null,
        mainVisibility: main ? getComputedStyle(main).visibility : null,
        h1EnDisplay: h1En ? getComputedStyle(h1En).display : null,
        h1ZhDisplay: h1Zh ? getComputedStyle(h1Zh).display : null,
        visibleH1Text: document.querySelector('main h1')?.innerText?.trim() ?? null,
      }
    })
    assert.equal(preHydrationLangState.trackingBody, '0em', `zh-CN tracking token before hydration: ${JSON.stringify(preHydrationLangState)}`)
    assert.equal(preHydrationLangState.leadingBody, '1.84', `zh-CN leading token before hydration: ${JSON.stringify(preHydrationLangState)}`)
    assert.ok(
      preHydrationLangState.thumbWidth > 0 && Math.abs(preHydrationLangState.thumbX - preHydrationLangState.thumbWidth) < 0.5,
      `LanguageSwitcher thumb must start on 中文 (x=100% of thumb width) before hydration: ${JSON.stringify(preHydrationLangState)}`,
    )
    assert.equal(preHydrationLangState.mainVisibility, 'visible', `body children must paint immediately without data-lang-pending mask: ${JSON.stringify(preHydrationLangState)}`)
    assert.equal(preHydrationLangState.h1EnDisplay, 'none', `.lang-en must be display:none under html:lang(zh-CN): ${JSON.stringify(preHydrationLangState)}`)
    assert.notEqual(preHydrationLangState.h1ZhDisplay, 'none', `.lang-zh must be visible under html:lang(zh-CN): ${JSON.stringify(preHydrationLangState)}`)
    assert.equal(preHydrationLangState.visibleH1Text, '周世扬', `Chinese heading must be immediately visible before hydration: ${JSON.stringify(preHydrationLangState)}`)
    pass('saved Chinese language applies lang, typography tokens, switcher position, and immediate Chinese visibility before hydration')
    await initialLangContext.close()

    const blockedLangContext = await browser.newContext({ colorScheme: 'light' })
    await blockedLangContext.addInitScript(() => localStorage.setItem('language', 'zh'))
    const blockedLangPage = await newPage(blockedLangContext)
    await blockedLangPage.route(/\/_next\/.*\.js(?:\?.*)?$/, (route) => route.abort())
    await blockedLangPage.goto(`${baseURL}/`, { waitUntil: 'domcontentloaded' })
    await blockedLangPage.waitForTimeout(450)
    await expect(blockedLangPage.locator('html')).not.toHaveAttribute('data-lang-pending', /.*/)
    await expect(blockedLangPage.locator('html')).toHaveAttribute('lang', 'zh-CN')
    assert.equal(await blockedLangPage.title(), '周世扬', 'blocked JS home route must localize document.title to Chinese')
    await expect(blockedLangPage.getByRole('navigation', { name: '主导航', exact: true })).toBeVisible()
    await expect(blockedLangPage.getByRole('img', { name: '周世扬', exact: true })).toBeVisible()
    const blockedHomeLangGroup = blockedLangPage.getByRole('group', { name: '语言', exact: true })
    await expect(blockedHomeLangGroup).toBeVisible()
    const blockedHomeThemeToggle = blockedLangPage.getByRole('button', { name: '深色主题', exact: true })
    await expect(blockedHomeThemeToggle).toBeVisible()
    const blockedFallbackState = await blockedLangPage.evaluate(() => {
      const rootStyle = getComputedStyle(document.documentElement)
      const langThumb = document.querySelector('.lang-switch-thumb')
      const enBtn = document.querySelector('[data-language-switcher] button[lang="en"]')
      const zhBtn = document.querySelector('[data-language-switcher] button[lang="zh-CN"]')
      const themeBtn = document.querySelector('[data-theme-toggle]')
      const avatarImgs = Array.from(document.querySelectorAll('main img[src="/photo.webp"]'))
      const main = document.querySelector('main')
      const enElements = Array.from(document.querySelectorAll('main .lang-en'))
      const zhElements = Array.from(document.querySelectorAll('main .lang-zh'))
      return {
        lang: document.documentElement.lang,
        hasPending: document.documentElement.hasAttribute('data-lang-pending'),
        trackingBody: rootStyle.getPropertyValue('--tracking-body').trim(),
        leadingBody: rootStyle.getPropertyValue('--leading-body').trim(),
        thumbX: langThumb ? new DOMMatrixReadOnly(getComputedStyle(langThumb).transform).m41 : null,
        thumbWidth: langThumb ? langThumb.getBoundingClientRect().width : null,
        enColor: enBtn ? getComputedStyle(enBtn).color : null,
        zhColor: zhBtn ? getComputedStyle(zhBtn).color : null,
        enPressed: enBtn ? enBtn.getAttribute('aria-pressed') : 'missing',
        zhPressed: zhBtn ? zhBtn.getAttribute('aria-pressed') : 'missing',
        enDisabled: enBtn ? enBtn.getAttribute('aria-disabled') : null,
        zhDisabled: zhBtn ? zhBtn.getAttribute('aria-disabled') : null,
        themePressed: themeBtn ? themeBtn.getAttribute('aria-pressed') : 'missing',
        themeDisabled: themeBtn ? themeBtn.getAttribute('aria-disabled') : null,
        avatarImgCount: avatarImgs.length,
        avatarAlt: avatarImgs[0] ? avatarImgs[0].getAttribute('alt') : null,
        avatarRole: avatarImgs[0] ? avatarImgs[0].getAttribute('role') : null,
        avatarLabelledBy: avatarImgs[0] ? avatarImgs[0].getAttribute('aria-labelledby') : null,
        mainVisibility: main ? getComputedStyle(main).visibility : null,
        visibleMainText: main ? main.innerText : '',
        allEnHidden: enElements.length > 0 && enElements.every((el) => getComputedStyle(el).display === 'none'),
        allZhVisible: zhElements.length > 0 && zhElements.every((el) => getComputedStyle(el).display !== 'none'),
        allEnHaveLang: enElements.length > 0 && enElements.every((el) => el.getAttribute('lang') === 'en'),
        allZhHaveLang: zhElements.length > 0 && zhElements.every((el) => el.getAttribute('lang') === 'zh-CN'),
      }
    })
    assert.equal(blockedFallbackState.avatarImgCount, 1, `home avatar must render a single /photo.webp <img> without duplicating image requests: ${JSON.stringify(blockedFallbackState)}`)
    assert.equal(blockedFallbackState.avatarAlt, '', `home avatar must not expose untagged English alt before hydration: ${JSON.stringify(blockedFallbackState)}`)
    assert.equal(blockedFallbackState.avatarRole, 'img', `home avatar must keep role="img" while labelled by Bilingual sr-only span: ${JSON.stringify(blockedFallbackState)}`)
    assert.ok(blockedFallbackState.avatarLabelledBy, `home avatar must use aria-labelledby before hydration: ${JSON.stringify(blockedFallbackState)}`)
    assert.equal(blockedFallbackState.lang, 'zh-CN', `blocked client JS must keep html[lang='zh-CN'] without reverting: ${JSON.stringify(blockedFallbackState)}`)
    assert.equal(blockedFallbackState.hasPending, false, `data-lang-pending must never be set: ${JSON.stringify(blockedFallbackState)}`)
    assert.equal(blockedFallbackState.mainVisibility, 'visible', `content must stay visible when client JS is blocked: ${JSON.stringify(blockedFallbackState)}`)
    assert.equal(blockedFallbackState.allEnHidden, true, `English variants must stay display:none when client JS is blocked: ${JSON.stringify(blockedFallbackState)}`)
    assert.equal(blockedFallbackState.allZhVisible, true, `Chinese variants must stay visible when client JS is blocked: ${JSON.stringify(blockedFallbackState)}`)
    assert.equal(blockedFallbackState.allEnHaveLang, true, `English variants must carry explicit lang='en': ${JSON.stringify(blockedFallbackState)}`)
    assert.equal(blockedFallbackState.allZhHaveLang, true, `Chinese variants must carry explicit lang='zh-CN': ${JSON.stringify(blockedFallbackState)}`)
    assert.notEqual(blockedFallbackState.zhColor, blockedFallbackState.enColor, `中文 button must have distinct selected text color from EN before hydration: ${JSON.stringify(blockedFallbackState)}`)
    assert.equal(blockedFallbackState.enPressed, null, `EN button must defer aria-pressed before hydration: ${JSON.stringify(blockedFallbackState)}`)
    assert.equal(blockedFallbackState.zhPressed, null, `中文 button must defer aria-pressed before hydration: ${JSON.stringify(blockedFallbackState)}`)
    assert.equal(blockedFallbackState.enDisabled, 'true', `EN button must set aria-disabled='true' before hydration: ${JSON.stringify(blockedFallbackState)}`)
    assert.equal(blockedFallbackState.zhDisabled, 'true', `中文 button must set aria-disabled='true' before hydration: ${JSON.stringify(blockedFallbackState)}`)
    assert.equal(blockedFallbackState.themePressed, null, `ThemeToggle must defer aria-pressed before hydration: ${JSON.stringify(blockedFallbackState)}`)
    assert.equal(blockedFallbackState.themeDisabled, 'true', `ThemeToggle must set aria-disabled='true' before hydration: ${JSON.stringify(blockedFallbackState)}`)
    assert.ok(blockedFallbackState.visibleMainText.includes('复旦大学'), `Chinese bio must remain readable with blocked JS: ${blockedFallbackState.visibleMainText}`)
    assert.equal(blockedFallbackState.visibleMainText.includes('I am currently pursuing'), false, `English bio must stay hidden with blocked JS: ${blockedFallbackState.visibleMainText}`)
    assert.equal(blockedFallbackState.trackingBody, '0em', `zh-CN tracking token persists with blocked JS: ${JSON.stringify(blockedFallbackState)}`)
    assert.equal(blockedFallbackState.leadingBody, '1.84', `zh-CN leading token persists with blocked JS: ${JSON.stringify(blockedFallbackState)}`)
    assert.ok(
      blockedFallbackState.thumbWidth > 0 && Math.abs(blockedFallbackState.thumbX - blockedFallbackState.thumbWidth) < 0.5,
      `LanguageSwitcher thumb stays on 中文 with blocked JS: ${JSON.stringify(blockedFallbackState)}`,
    )
    await blockedLangPage.goto(`${baseURL}/publications`, { waitUntil: 'domcontentloaded' })
    assert.equal(await blockedLangPage.title(), '出版物 · 周世扬', 'blocked JS publications route must localize document.title to Chinese')
    const blockedPubsState = await blockedLangPage.evaluate(() => {
      const citations = Array.from(document.querySelectorAll('main ol > li p'))
      const doiLinks = citations.flatMap((p) => Array.from(p.querySelectorAll('a[href^="https://doi.org/"]')))
      const firstCitationStyle = citations[0] ? getComputedStyle(citations[0]) : null
      const fontSize = firstCitationStyle ? parseFloat(firstCitationStyle.fontSize) : 0
      return {
        lang: document.documentElement.lang,
        h1Text: document.querySelector('main h1')?.innerText?.trim() ?? null,
        citationCount: citations.length,
        allCitationsLangEn: citations.length > 0 && citations.every((p) => p.getAttribute('lang') === 'en'),
        firstCitationLetterSpacing: firstCitationStyle ? parseFloat(firstCitationStyle.letterSpacing) : null,
        expectedLatinTracking: fontSize * -0.011,
        firstCitationLineHeight: firstCitationStyle ? parseFloat(firstCitationStyle.lineHeight) : null,
        expectedLatinLineHeight: fontSize * 1.72,
        doiCount: doiLinks.length,
        oneDoiPerCitation: citations.every((p) => p.querySelectorAll('a[href^="https://doi.org/"]').length === 1),
        allDoiVisible: doiLinks.every((el) => el.getClientRects().length > 0 && el.innerText.trim() === el.getAttribute('href')),
        allDoiLangEn: doiLinks.every((el) => el.closest('[lang]')?.getAttribute('lang') === 'en'),
        extraActions: document.querySelectorAll('main ol > li button, main [data-publication-actions], main ol > li [role="status"]').length,
      }
    })
    assert.equal(blockedPubsState.lang, 'zh-CN', `blocked publications route must keep html[lang='zh-CN']: ${JSON.stringify(blockedPubsState)}`)
    assert.equal(blockedPubsState.h1Text, '出版物', `blocked publications heading must be Chinese: ${JSON.stringify(blockedPubsState)}`)
    assert.equal(blockedPubsState.allCitationsLangEn, true, `English-only publication citations must carry explicit lang='en' before hydration: ${JSON.stringify(blockedPubsState)}`)
    assert.ok(
      Math.abs(blockedPubsState.firstCitationLetterSpacing - blockedPubsState.expectedLatinTracking) < 0.02,
      `English citation must keep -0.011em Latin tracking before hydration: ${JSON.stringify(blockedPubsState)}`,
    )
    assert.ok(
      Math.abs(blockedPubsState.firstCitationLineHeight - blockedPubsState.expectedLatinLineHeight) < 0.05,
      `English citation must keep 1.72 Latin line-height before hydration: ${JSON.stringify(blockedPubsState)}`,
    )
    assert.equal(blockedPubsState.citationCount, 3, 'blocked publications shows all three citations')
    assert.equal(blockedPubsState.doiCount, 3, 'blocked publications includes all DOI links')
    assert.equal(blockedPubsState.oneDoiPerCitation, true, 'blocked publications includes one DOI per citation')
    assert.equal(blockedPubsState.allDoiVisible, true, 'full inline DOI URLs must remain visible before hydration')
    assert.equal(blockedPubsState.allDoiLangEn, true, 'DOI links inherit English citation language')
    assert.equal(blockedPubsState.extraActions, 0, 'compact citations contain no supplemental action rows')
    await blockedLangPage.goto(`${baseURL}/blogs/codex-remote-guide`, { waitUntil: 'domcontentloaded' })
    assert.equal(await blockedLangPage.title(), 'Codex APP 远程连接HPC指南 · 周世扬', 'blocked JS blog route must localize document.title to Chinese')
    const blockedBlogState = await blockedLangPage.evaluate(() => ({
      lang: document.documentElement.lang,
      noteCount: document.querySelectorAll('article aside[role="note"]').length,
      tocCount: document.querySelectorAll('article nav').length,
      headingIconCount: document.querySelectorAll('article div.group > a[href^="#"]').length,
      contentBoundaryLang: document.querySelector('article > div')?.getAttribute('lang') ?? null,
      headingCount: document.querySelectorAll('article h2[id], article h3[id]').length,
    }))
    assert.equal(blockedBlogState.lang, 'zh-CN', `blocked blog route must keep html[lang='zh-CN']: ${JSON.stringify(blockedBlogState)}`)
    assert.equal(blockedBlogState.noteCount, 0, `mismatch notice must be absent before hydration: ${JSON.stringify(blockedBlogState)}`)
    assert.equal(blockedBlogState.tocCount, 0, `TOC must be absent before hydration: ${JSON.stringify(blockedBlogState)}`)
    assert.equal(blockedBlogState.headingIconCount, 0, 'heading icons must be absent before hydration')
    assert.equal(blockedBlogState.contentBoundaryLang, 'zh-CN', `Chinese article body must carry explicit lang before hydration: ${JSON.stringify(blockedBlogState)}`)
    assert.ok(blockedBlogState.headingCount >= 12, 'blocked article preserves heading targets')
    pass('blocked client bundles keep Chinese SSR content, document.title, explicit lang boundaries, and accessible names aligned with zero 350ms revert')
    await blockedLangContext.close()

    const returningZhDarkContext = await browser.newContext({ colorScheme: 'light' })
    await returningZhDarkContext.addInitScript(() => {
      localStorage.setItem('language', 'zh')
      localStorage.setItem('theme', 'dark')
      window.__mountTransitionEvents = []
      document.addEventListener('transitionrun', (event) => {
        const target = event.target
        if (target instanceof HTMLElement && event.propertyName === 'transform') {
          window.__mountTransitionEvents.push(target.className)
        }
      }, true)
    })
    const returningZhDarkPage = await newPage(returningZhDarkContext)
    collectBrowserErrors(returningZhDarkPage, errors)
    const hydrationWarnings = []
    returningZhDarkPage.on('console', (msg) => {
      if (msg.type() === 'error' || msg.type() === 'warning') {
        const text = msg.text()
        if (/hydrat/i.test(text)) hydrationWarnings.push(text)
      }
    })
    for (const checkRoute of ['/', '/blogs/codex-remote-guide']) {
      await returningZhDarkPage.goto(`${baseURL}${checkRoute}`, { waitUntil: 'networkidle' })
      await expect(returningZhDarkPage.locator('html')).toHaveAttribute('lang', 'zh-CN')
      await expect(returningZhDarkPage.locator('html')).toHaveClass(/dark/)
      await expect(returningZhDarkPage.locator('html')).not.toHaveAttribute('data-lang-pending', /.*/)
      const zhLangControls = languageControls(returningZhDarkPage)
      await expect(zhLangControls.zh).toHaveAttribute('aria-pressed', 'true')
      await expect(returningZhDarkPage.getByRole('button', { name: '深色主题', exact: true })).toHaveAttribute('aria-pressed', 'true')
      if (checkRoute === '/') {
        assert.equal(await returningZhDarkPage.title(), '周世扬')
      } else {
        assert.match(await returningZhDarkPage.title(), /周世扬$/)
      }
      const mountState = await returningZhDarkPage.evaluate(() => {
        const themeThumb = document.querySelector('button[aria-label="深色主题"] [aria-hidden="true"] > span')
        const langThumb = document.querySelector('.lang-switch-thumb')
        return {
          themeX: themeThumb ? new DOMMatrixReadOnly(getComputedStyle(themeThumb).transform).m41 : null,
          langX: langThumb ? new DOMMatrixReadOnly(getComputedStyle(langThumb).transform).m41 : null,
          langThumbWidth: langThumb ? langThumb.getBoundingClientRect().width : null,
          mountTransitions: window.__mountTransitionEvents,
        }
      })
      assert.ok(Math.abs(mountState.themeX) < 0.01, `${checkRoute}: ThemeToggle thumb stays at Moon on mount: ${JSON.stringify(mountState)}`)
      assert.ok(
        mountState.langThumbWidth > 0 && Math.abs(mountState.langX - mountState.langThumbWidth) < 0.5,
        `${checkRoute}: LanguageSwitcher thumb stays on 中文 (x=100% of thumb width) on mount: ${JSON.stringify(mountState)}`,
      )
      assert.deepEqual(mountState.mountTransitions, [], `${checkRoute}: toggles must not animate transform on initial mount`)
    }
    assert.deepEqual(hydrationWarnings, [], `expected zero hydration warnings for returning zh+dark visitor: ${JSON.stringify(hydrationWarnings)}`)
    pass('returning Chinese dark-mode visitor hydrates cleanly with zero mount slide transitions or hydration warnings')
    await returningZhDarkContext.close()

    // Hold the client bundles past the old 350ms window and verify Chinese SSR
    // stays painted continuously with zero flash, mount slide, or focus loss once hydrated.
    for (const routePath of ['/', '/publications', '/blogs/codex-remote-guide']) {
      const delayedContext = await browser.newContext({ colorScheme: 'light' })
      await delayedContext.addInitScript(() => {
        localStorage.setItem('language', 'zh')
        localStorage.setItem('theme', 'dark')
        window.__sawPendingLanguage = false
        window.__sawZhLang = false
        window.__sawEnglishRevert = false
        window.__mountTransitionEvents = []
        const observer = new MutationObserver(() => {
          const root = document.documentElement
          if (root?.hasAttribute('data-lang-pending')) {
            window.__sawPendingLanguage = true
          }
          if (root?.lang === 'zh-CN') {
            window.__sawZhLang = true
          } else if (window.__sawZhLang && root?.lang === 'en') {
            window.__sawEnglishRevert = true
          }
        })
        observer.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['lang', 'data-lang-pending'] })
        document.addEventListener('transitionrun', (event) => {
          if (event.target instanceof HTMLElement && event.propertyName === 'transform') {
            window.__mountTransitionEvents.push(event.target.className)
          }
        }, true)
      })
      const delayedPage = await newPage(delayedContext)
      collectBrowserErrors(delayedPage, errors)
      const delayedWarnings = []
      delayedPage.on('console', (msg) => {
        if ((msg.type() === 'error' || msg.type() === 'warning') && /hydrat/i.test(msg.text())) {
          delayedWarnings.push(msg.text())
        }
      })
      let releaseBundles
      const bundlesReady = new Promise((resolve) => { releaseBundles = resolve })
      await delayedPage.route(/\/_next\/.*\.js(?:\?.*)?$/, async (route) => {
        await bundlesReady
        await route.continue()
      })
      try {
        await delayedPage.goto(`${baseURL}${routePath}`, { waitUntil: 'domcontentloaded' })
        await delayedPage.waitForTimeout(400)
        if (routePath === '/') {
          // Focus a link inside the active .lang-zh Bilingual span before hydration removes .lang-en.
          await delayedPage.evaluate(() => {
            const zhBioLink = document.querySelector('main p .lang-zh a[href*="aos.fudan.edu.cn"]')
            if (!(zhBioLink instanceof HTMLElement)) {
              throw new Error('Expected visible Chinese bio link before hydration')
            }
            zhBioLink.focus()
            window.__preHydrationFocusedNode = zhBioLink
          })
        } else if (routePath === '/publications') {
          await delayedPage.evaluate(() => {
            const doiLink = document.querySelector('main ol > li p a[href^="https://doi.org/"]')
            if (!(doiLink instanceof HTMLElement)) {
              throw new Error('Expected visible inline DOI link before hydration')
            }
            doiLink.focus()
            window.__preHydrationFocusedNode = doiLink
          })
        } else if (routePath === '/blogs/codex-remote-guide') {
          // Focus an actual persistent code-copy button before hydration; the
          // formerly focusable heading icons and article notice are removed.
          const copyButton = delayedPage.getByRole('button', { name: /^复制 .* 代码$/ }).first()
          await expect(copyButton).toHaveAttribute('aria-disabled', 'true')
          await copyButton.focus()
          await delayedPage.evaluate(() => {
            window.__preHydrationFocusedNode = document.activeElement
          })
        }
        const preReleaseState = await delayedPage.evaluate(() => {
          const thumb = document.querySelector('.lang-switch-thumb')
          const main = document.querySelector('main')
          const citations = Array.from(document.querySelectorAll('main ol > li p'))
          return {
            lang: document.documentElement.lang,
            title: document.title,
            hasPending: document.documentElement.hasAttribute('data-lang-pending'),
            sawPending: window.__sawPendingLanguage,
            sawEnglishRevert: window.__sawEnglishRevert,
            mainVisibility: main ? getComputedStyle(main).visibility : null,
            thumbX: thumb ? new DOMMatrixReadOnly(getComputedStyle(thumb).transform).m41 : null,
            thumbWidth: thumb ? thumb.getBoundingClientRect().width : null,
            articleNoteCount: document.querySelectorAll('article aside[role="note"]').length,
            articleTocCount: document.querySelectorAll('article nav').length,
            articleBodyLang: document.querySelector('article > div')?.getAttribute('lang') ?? null,
            allCitationsLangEn: citations.length === 0 || citations.every((p) => p.getAttribute('lang') === 'en'),
          }
        })
        assert.equal(preReleaseState.lang, 'zh-CN', `${routePath}: html[lang] must stay zh-CN while bundles are delayed`)
        assert.equal(preReleaseState.hasPending, false, `${routePath}: data-lang-pending must not be set`)
        assert.equal(preReleaseState.sawPending, false, `${routePath}: data-lang-pending must never be observed`)
        assert.equal(preReleaseState.sawEnglishRevert, false, `${routePath}: html[lang] must never revert to en`)
        assert.equal(preReleaseState.mainVisibility, 'visible', `${routePath}: main must remain visible while bundles are delayed`)
        assert.ok(preReleaseState.thumbWidth > 0 && Math.abs(preReleaseState.thumbX - preReleaseState.thumbWidth) < 0.5, `${routePath}: thumb stays on 中文 while bundles are delayed`)
        if (routePath === '/') {
          assert.equal(preReleaseState.title, '周世扬', `${routePath}: title must be Chinese while bundles are delayed`)
        } else if (routePath === '/publications') {
          assert.equal(preReleaseState.title, '出版物 · 周世扬', `${routePath}: title must be Chinese while bundles are delayed`)
          assert.equal(preReleaseState.allCitationsLangEn, true, `${routePath}: English citations must keep explicit lang='en' while bundles are delayed`)
        } else if (routePath === '/blogs/codex-remote-guide') {
          assert.equal(preReleaseState.title, 'Codex APP 远程连接HPC指南 · 周世扬', `${routePath}: title must be Chinese while bundles are delayed`)
          assert.equal(preReleaseState.articleNoteCount, 0, `${routePath}: mismatch notice absent while bundles are delayed`)
          assert.equal(preReleaseState.articleTocCount, 0, `${routePath}: TOC absent while bundles are delayed`)
          assert.equal(preReleaseState.articleBodyLang, 'zh-CN', `${routePath}: Chinese article must keep explicit lang while bundles are delayed`)
        }
      } finally {
        releaseBundles()
      }
      await delayedPage.waitForLoadState('networkidle')
      const delayedLang = languageControls(delayedPage)
      await expect(delayedPage.locator('html')).toHaveAttribute('lang', 'zh-CN')
      await expect(delayedPage.locator('html')).not.toHaveAttribute('data-lang-pending', /.*/)
      await expect(delayedLang.zh).toHaveAttribute('aria-pressed', 'true')
      await expect(delayedPage.getByRole('button', { name: '深色主题', exact: true })).toHaveAttribute('aria-pressed', 'true')
      await expect(delayedPage.locator('.lang-switch-thumb')).toHaveCSS('transition-property', 'transform')
      await expect.poll(() => delayedPage.evaluate(() => document.querySelectorAll('.lang-en').length)).toBe(0)
      const restoredState = await delayedPage.evaluate(() => {
        const thumb = document.querySelector('.lang-switch-thumb')
        const focusedNode = window.__preHydrationFocusedNode
        return {
          x: new DOMMatrixReadOnly(getComputedStyle(thumb).transform).m41,
          width: thumb.getBoundingClientRect().width,
          events: window.__mountTransitionEvents,
          sawEnglishRevert: window.__sawEnglishRevert,
          remainingInactiveEnCount: document.querySelectorAll('.lang-en').length,
          focusPreserved: focusedNode ? document.activeElement === focusedNode && focusedNode.isConnected : null,
        }
      })
      assert.ok(restoredState.width > 0 && Math.abs(restoredState.x - restoredState.width) < 0.5, `${routePath}: delayed hydration must keep Chinese thumb position`)
      assert.deepEqual(restoredState.events, [], `${routePath}: delayed hydration must not animate either toggle`)
      assert.equal(restoredState.sawEnglishRevert, false, `${routePath}: delayed hydration must not revert html[lang] to en`)
      assert.equal(restoredState.remainingInactiveEnCount, 0, `${routePath}: inactive .lang-en markup must be removed after hydration`)
      assert.equal(restoredState.focusPreserved, true, `${routePath}: keyboard focus must remain on the exact active DOM node when inactive markup is removed on hydration`)
      if (routePath === '/blogs/codex-remote-guide') {
        await expect(delayedPage.locator('article aside[role="note"], article nav')).toHaveCount(0)
        await expect(delayedPage.locator('article div.group > a[href^="#"]')).toHaveCount(0)
        await expect(delayedPage.locator('article > div')).toHaveCount(1)
        assert.equal(await delayedPage.locator('article > div').getAttribute('lang'), null, 'hydrated Chinese body may inherit matching root language')
      }
      assert.deepEqual(delayedWarnings, [], `${routePath}: delayed hydration must not produce hydration warnings`)
      await delayedLang.en.click()
      await delayedPage.waitForFunction(() => window.__mountTransitionEvents.some((classes) => classes.includes('lang-switch-thumb')))
      await expect(delayedLang.en).toHaveAttribute('aria-pressed', 'true')
      if (routePath === '/publications') {
        await expect.poll(() => delayedPage.locator('main ol > li p').first().getAttribute('lang')).toBe(null)
      }
      await delayedContext.close()
    }
    pass('delayed client bundles preserve saved Chinese and dark preferences, document.title, explicit lang boundaries, and active keyboard focus without flash or mount slide')

    // Targeted delayed-hydration regression: clicking aria-disabled controls (ThemeToggle,
    // LanguageSwitcher) before hydration must not act on stale SSR state or overwrite saved
    // preferences once bundles hydrate, and HomePage avatar must transition cleanly to alt="周世扬".
    {
      const guardedContext = await browser.newContext({ colorScheme: 'light' })
      await guardedContext.addInitScript(() => {
        localStorage.setItem('language', 'zh')
        localStorage.setItem('theme', 'dark')
      })
      const guardedPage = await newPage(guardedContext)
      collectBrowserErrors(guardedPage, errors)
      let photoRequests = 0
      guardedPage.on('request', (req) => {
        if (new URL(req.url()).pathname === '/photo.webp') {
          photoRequests += 1
        }
      })
      let releaseGuardedBundles
      const guardedBundlesReady = new Promise((resolve) => { releaseGuardedBundles = resolve })
      await guardedPage.route(/\/_next\/.*\.js(?:\?.*)?$/, async (route) => {
        await guardedBundlesReady
        await route.continue()
      })
      try {
        await guardedPage.goto(`${baseURL}/`, { waitUntil: 'domcontentloaded' })
        await guardedPage.waitForTimeout(200)
        await expect(guardedPage.getByRole('img', { name: '周世扬', exact: true })).toBeVisible()
        const preThemeBtn = guardedPage.getByRole('button', { name: '深色主题', exact: true })
        const preEnBtn = guardedPage.locator('[data-language-switcher] button[lang="en"]')
        await expect(preThemeBtn).toHaveAttribute('aria-disabled', 'true')
        await expect(preEnBtn).toHaveAttribute('aria-disabled', 'true')
        await preThemeBtn.click({ force: true })
        await preEnBtn.click({ force: true })
      } finally {
        releaseGuardedBundles()
      }
      await guardedPage.waitForLoadState('networkidle')
      const postThemeBtn = guardedPage.getByRole('button', { name: '深色主题', exact: true })
      const postLangControls = languageControls(guardedPage)
      await expect(postThemeBtn).toHaveAttribute('aria-pressed', 'true')
      await expect(postThemeBtn).not.toHaveAttribute('aria-disabled', /.*/)
      await expect(postLangControls.zh).toHaveAttribute('aria-pressed', 'true')
      await expect(postLangControls.en).not.toHaveAttribute('aria-disabled', /.*/)
      await expect(guardedPage.getByRole('img', { name: '周世扬', exact: true })).toBeVisible()
      const guardedPostState = await guardedPage.evaluate(() => {
        const avatarImg = document.querySelector('main img[src="/photo.webp"]')
        return {
          lang: document.documentElement.lang,
          isDark: document.documentElement.classList.contains('dark'),
          storedLang: localStorage.getItem('language'),
          storedTheme: localStorage.getItem('theme'),
          avatarAlt: avatarImg ? avatarImg.getAttribute('alt') : null,
          avatarRole: avatarImg ? avatarImg.getAttribute('role') : null,
          avatarLabelledBy: avatarImg ? avatarImg.getAttribute('aria-labelledby') : null,
        }
      })
      assert.equal(guardedPostState.lang, 'zh-CN', `pre-hydration EN click must not overwrite saved zh language: ${JSON.stringify(guardedPostState)}`)
      assert.equal(guardedPostState.storedLang, 'zh', `pre-hydration EN click must not overwrite localStorage language: ${JSON.stringify(guardedPostState)}`)
      assert.equal(guardedPostState.isDark, true, `pre-hydration ThemeToggle click must not flip saved dark theme: ${JSON.stringify(guardedPostState)}`)
      assert.equal(guardedPostState.storedTheme, 'dark', `pre-hydration ThemeToggle click must not overwrite localStorage theme: ${JSON.stringify(guardedPostState)}`)
      assert.equal(guardedPostState.avatarAlt, '周世扬', `hydrated home avatar must set localized alt="周世扬": ${JSON.stringify(guardedPostState)}`)
      assert.equal(guardedPostState.avatarRole, null, `hydrated home avatar must remove redundant pre-hydration role="img": ${JSON.stringify(guardedPostState)}`)
      assert.equal(guardedPostState.avatarLabelledBy, null, `hydrated home avatar must remove pre-hydration aria-labelledby: ${JSON.stringify(guardedPostState)}`)
      assert.equal(photoRequests, 1, `home avatar must issue only a single /photo.webp request, got ${photoRequests}`)
      await postThemeBtn.click()
      await expect(guardedPage.locator('html')).not.toHaveClass(/dark/)
      await postLangControls.en.click()
      await expect(guardedPage.locator('html')).toHaveAttribute('lang', 'en')
      await expect(guardedPage.getByRole('img', { name: 'Shiyang Zhou', exact: true })).toBeVisible()
      await guardedContext.close()
    }
    pass('pre-hydration aria-disabled controls ignore clicks before readiness and HomePage avatar keeps a single localized image request across hydration')

    // Real browser test for multi-post distinct-tag BlogsPage under saved zh with JS blocked and delayed hydration
    const multiTagBlogsFixture = await buildMultiTagBlogsFixture()
    const multiTagContext = await browser.newContext({ colorScheme: 'light' })
    await multiTagContext.addInitScript(() => localStorage.setItem('language', 'zh'))
    const multiTagPage = await newPage(multiTagContext)
    collectBrowserErrors(multiTagPage, errors)
    const multiTagHydrationWarnings = []
    multiTagPage.on('console', (msg) => {
      if ((msg.type() === 'error' || msg.type() === 'warning') && /hydrat/i.test(msg.text())) {
        multiTagHydrationWarnings.push(msg.text())
      }
    })
    await multiTagPage.route(`${baseURL}/blogs`, async (route) => {
      await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: multiTagBlogsFixture.html })
    })
    await multiTagPage.goto(`${baseURL}/blogs`, { waitUntil: 'domcontentloaded' })
    await expect(multiTagPage.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await expect(multiTagPage.getByRole('group', { name: '按标签筛选文章', exact: true })).toBeVisible()
    const preMultiTagGroupAttrs = await multiTagPage.evaluate(() => {
      const group = document.querySelector('main [role="group"]')
      return {
        ariaLabel: group ? group.getAttribute('aria-label') : 'missing',
        ariaLabelledBy: group ? group.getAttribute('aria-labelledby') : null,
      }
    })
    assert.equal(preMultiTagGroupAttrs.ariaLabel, null, `multi-post tag filter group must not emit hardcoded English aria-label before hydration: ${JSON.stringify(preMultiTagGroupAttrs)}`)
    assert.ok(preMultiTagGroupAttrs.ariaLabelledBy, `multi-post tag filter group must use localized aria-labelledby before hydration: ${JSON.stringify(preMultiTagGroupAttrs)}`)
    await multiTagPage.addScriptTag({ content: multiTagBlogsFixture.clientScript })
    await expect(languageControls(multiTagPage).zh).toHaveAttribute('aria-pressed', 'true')
    await expect(multiTagPage.getByRole('group', { name: '按标签筛选文章', exact: true })).toBeVisible()
    const postMultiTagGroupAttrs = await multiTagPage.evaluate(() => {
      const group = document.querySelector('main [role="group"]')
      return {
        ariaLabel: group ? group.getAttribute('aria-label') : null,
        ariaLabelledBy: group ? group.getAttribute('aria-labelledby') : 'missing',
      }
    })
    assert.equal(postMultiTagGroupAttrs.ariaLabel, '按标签筛选文章', `hydrated multi-post tag filter group must restore localized aria-label: ${JSON.stringify(postMultiTagGroupAttrs)}`)
    assert.equal(postMultiTagGroupAttrs.ariaLabelledBy, null, `hydrated multi-post tag filter group must clear aria-labelledby: ${JSON.stringify(postMultiTagGroupAttrs)}`)
    assert.deepEqual(multiTagHydrationWarnings, [], `multi-post BlogsPage delayed hydration must not produce hydration warnings: ${JSON.stringify(multiTagHydrationWarnings)}`)
    await multiTagContext.close()
    pass('multi-post BlogsPage tag filter group localizes its accessible name via aria-labelledby before hydration and restores aria-label after hydration')

    // Real browser test for an English-only blog post under saved zh with JS blocked and delayed hydration
    const englishBlogFixture = await buildEnglishBlogFixture()
    const enBlogContext = await browser.newContext({ colorScheme: 'light' })
    await enBlogContext.addInitScript(() => localStorage.setItem('language', 'zh'))
    const enBlogPage = await newPage(enBlogContext)
    collectBrowserErrors(enBlogPage, errors)
    const enBlogHydrationWarnings = []
    enBlogPage.on('console', (msg) => {
      if ((msg.type() === 'error' || msg.type() === 'warning') && /hydrat/i.test(msg.text())) {
        enBlogHydrationWarnings.push(msg.text())
      }
    })
    await enBlogPage.route(`${baseURL}/blogs/english-only-fixture`, async (route) => {
      await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: englishBlogFixture.html })
    })
    await enBlogPage.goto(`${baseURL}/blogs/english-only-fixture`, { waitUntil: 'domcontentloaded' })
    await expect(enBlogPage.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await expect(enBlogPage.getByRole('navigation', { name: '主导航', exact: true })).toBeVisible()
    await expect(enBlogPage.getByRole('group', { name: '语言', exact: true })).toBeVisible()
    await expect(enBlogPage.getByRole('button', { name: '深色主题', exact: true })).toBeVisible()
    await expect(enBlogPage.getByRole('button', { name: '换行：bash 代码', exact: true })).toBeVisible()
    await expect(enBlogPage.getByRole('button', { name: '复制 bash 代码', exact: true })).toBeVisible()
    await expect(enBlogPage.getByRole('group', { name: 'bash 代码块', exact: true })).toBeVisible()
    await expect(enBlogPage.getByRole('button', { name: '放大查看图片：English diagram', exact: true })).toBeVisible()

    const enBlogCopyButton = enBlogPage.getByRole('button', { name: '复制 bash 代码', exact: true })
    await expect(enBlogCopyButton).toHaveAttribute('aria-disabled', 'true')
    await enBlogCopyButton.focus()
    const preHydrationEnBlogState = await enBlogPage.evaluate(() => {
      const contentBoundary = document.querySelector('article > div[lang]')
      const codeBlockZhSpans = Array.from(document.querySelectorAll('article button .lang-zh'))
      const lightboxFigure = document.querySelector('article figure')
      const lightboxTrigger = lightboxFigure?.querySelector('button')
      const lightboxFigcaption = lightboxFigure?.querySelector('figcaption')
      const lightboxSourceCaption = lightboxFigcaption?.querySelector(':scope > span')
      const captionRect = lightboxSourceCaption?.getBoundingClientRect()
      const figureStyle = lightboxFigure ? getComputedStyle(lightboxFigure) : null
      const triggerStyle = lightboxTrigger ? getComputedStyle(lightboxTrigger) : null
      const hiddenEnSpans = Array.from(document.querySelectorAll('article .lang-en'))
      window.__preHydrationCopyButton = document.activeElement
      return {
        lang: document.documentElement.lang,
        noteCount: document.querySelectorAll('article aside[role="note"]').length,
        tocCount: document.querySelectorAll('article nav').length,
        contentBoundaryLang: contentBoundary ? contentBoundary.getAttribute('lang') : null,
        codeBlockZhCount: codeBlockZhSpans.length,
        codeBlockZhAllVisible: codeBlockZhSpans.length > 0 && codeBlockZhSpans.every((el) => getComputedStyle(el).display !== 'none'),
        codeBlockZhAllLangZh: codeBlockZhSpans.length > 0 && codeBlockZhSpans.every((el) => el.closest('[lang]')?.getAttribute('lang') === 'zh-CN'),
        codeBlockZhParentNotLangEn: codeBlockZhSpans.length > 0 && codeBlockZhSpans.every((el) => el.closest('button')?.getAttribute('lang') !== 'en'),
        lightboxCaptionVisible: Boolean(lightboxSourceCaption && captionRect && captionRect.width > 0 && captionRect.height > 0 && getComputedStyle(lightboxSourceCaption).display !== 'none' && getComputedStyle(lightboxSourceCaption).visibility !== 'hidden'),
        lightboxCaptionText: lightboxFigcaption?.textContent?.trim() ?? null,
        lightboxCaptionLang: lightboxSourceCaption?.closest('[lang]')?.getAttribute('lang') ?? null,
        lightboxCaptionAttrLang: lightboxSourceCaption ? lightboxSourceCaption.getAttribute('lang') : 'missing',
        lightboxFigcaptionAttrLang: lightboxFigcaption ? lightboxFigcaption.getAttribute('lang') : 'missing',
        lightboxCaptionHasCue: Boolean(lightboxFigcaption?.querySelector('svg, .lang-en, .lang-zh') || /Click to zoom|点击放大/.test(lightboxFigcaption?.textContent || '')),
        lightboxImageAlt: lightboxTrigger?.querySelector('img')?.getAttribute('alt') ?? null,
        lightboxFigureBorders: figureStyle ? [figureStyle.borderTopWidth, figureStyle.borderRightWidth, figureStyle.borderBottomWidth, figureStyle.borderLeftWidth] : null,
        lightboxFigureShadow: figureStyle?.boxShadow ?? null,
        lightboxFigureBackground: figureStyle?.backgroundColor ?? null,
        lightboxTriggerPadding: triggerStyle ? [triggerStyle.paddingTop, triggerStyle.paddingRight, triggerStyle.paddingBottom, triggerStyle.paddingLeft] : null,
        allEnHidden: hiddenEnSpans.length > 0 && hiddenEnSpans.every((el) => getComputedStyle(el).display === 'none'),
      }
    })
    assert.equal(preHydrationEnBlogState.lang, 'zh-CN', `English-only blog pre-hydration root lang must be zh-CN: ${JSON.stringify(preHydrationEnBlogState)}`)
    assert.equal(preHydrationEnBlogState.noteCount, 0, 'mismatch notice absent on English-only blog before hydration')
    assert.equal(preHydrationEnBlogState.tocCount, 0, 'TOC absent on English-only blog before hydration')
    assert.equal(preHydrationEnBlogState.contentBoundaryLang, 'en', `English Markdown body must carry explicit lang='en' before hydration: ${JSON.stringify(preHydrationEnBlogState)}`)
    assert.equal(preHydrationEnBlogState.codeBlockZhAllVisible, true, `CodeBlock/Lightbox Chinese labels must be visible before hydration: ${JSON.stringify(preHydrationEnBlogState)}`)
    assert.equal(preHydrationEnBlogState.codeBlockZhAllLangZh, true, `CodeBlock/Lightbox Chinese labels must resolve lang='zh-CN': ${JSON.stringify(preHydrationEnBlogState)}`)
    assert.equal(preHydrationEnBlogState.codeBlockZhParentNotLangEn, true, `CodeBlock/Lightbox buttons must not wrap Bilingual Chinese labels in lang='en' before hydration: ${JSON.stringify(preHydrationEnBlogState)}`)
    assert.equal(preHydrationEnBlogState.lightboxCaptionVisible, true, `English source figcaption must remain visible before hydration with zh UI: ${JSON.stringify(preHydrationEnBlogState)}`)
    assert.equal(preHydrationEnBlogState.lightboxCaptionText, 'English diagram', `Figcaption must contain only the original source caption: ${JSON.stringify(preHydrationEnBlogState)}`)
    assert.equal(preHydrationEnBlogState.lightboxImageAlt, 'English diagram', `Lightbox image must preserve the source alt text: ${JSON.stringify(preHydrationEnBlogState)}`)
    assert.equal(preHydrationEnBlogState.lightboxCaptionLang, 'en', `English source caption must inherit the English article language in zh UI: ${JSON.stringify(preHydrationEnBlogState)}`)
    assert.equal(preHydrationEnBlogState.lightboxCaptionAttrLang, null, `Source caption must not override article language: ${JSON.stringify(preHydrationEnBlogState)}`)
    assert.equal(preHydrationEnBlogState.lightboxFigcaptionAttrLang, null, `Lightbox figcaption must not override article language before hydration: ${JSON.stringify(preHydrationEnBlogState)}`)
    assert.equal(preHydrationEnBlogState.lightboxCaptionHasCue, false, `No localized zoom cue or icon may be rendered in the source figcaption: ${JSON.stringify(preHydrationEnBlogState)}`)
    assert.deepEqual(preHydrationEnBlogState.lightboxFigureBorders, ['0px', '0px', '0px', '0px'], `Lightbox figure must not have an outer border: ${JSON.stringify(preHydrationEnBlogState)}`)
    assert.equal(preHydrationEnBlogState.lightboxFigureShadow, 'none', `Lightbox figure must not have an outer shadow: ${JSON.stringify(preHydrationEnBlogState)}`)
    assert.equal(preHydrationEnBlogState.lightboxFigureBackground, 'rgba(0, 0, 0, 0)', `Lightbox figure must not have an outer background frame: ${JSON.stringify(preHydrationEnBlogState)}`)
    assert.deepEqual(preHydrationEnBlogState.lightboxTriggerPadding, ['0px', '0px', '0px', '0px'], `Lightbox trigger must not introduce image inset padding: ${JSON.stringify(preHydrationEnBlogState)}`)
    assert.equal(preHydrationEnBlogState.allEnHidden, true, `English bilingual UI variants must be display:none before hydration: ${JSON.stringify(preHydrationEnBlogState)}`)

    // Hydrate the English-only blog fixture and verify focus preservation, explicit lang='en', and zero warnings.
    await enBlogPage.addScriptTag({ content: englishBlogFixture.clientScript })
    const enBlogLangControls = languageControls(enBlogPage)
    await expect(enBlogLangControls.zh).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => enBlogPage.evaluate(() => document.querySelectorAll('.lang-en').length)).toBe(0)
    const postHydrationEnBlogState = await enBlogPage.evaluate(() => {
      const copyBtn = window.__preHydrationCopyButton
      const contentBoundary = document.querySelector('article > div[lang]')
      const figcaption = document.querySelector('article figure figcaption')
      const figcaptionSpans = figcaption ? Array.from(figcaption.querySelectorAll(':scope > span')) : []
      const sourceCaptionSpan = figcaptionSpans.find((el) => (el.textContent || '').includes('English diagram')) || null
      const zoomCueSpan = figcaptionSpans.find((el) => /Click to zoom|点击放大/.test(el.textContent || '')) || null
      return {
        focusPreserved: document.activeElement === copyBtn && Boolean(copyBtn?.isConnected),
        copyBtnDisabled: copyBtn ? copyBtn.getAttribute('aria-disabled') : 'missing',
        noteCount: document.querySelectorAll('article aside[role="note"]').length,
        tocCount: document.querySelectorAll('article nav').length,
        contentBoundaryLang: contentBoundary ? contentBoundary.getAttribute('lang') : null,
        remainingEnSpans: document.querySelectorAll('.lang-en').length,
        figcaptionAttrLang: figcaption ? figcaption.getAttribute('lang') : 'missing',
        sourceCaptionAttrLang: sourceCaptionSpan ? sourceCaptionSpan.getAttribute('lang') : 'missing',
        sourceCaptionEffectiveLang: sourceCaptionSpan ? sourceCaptionSpan.closest('[lang]')?.getAttribute('lang') ?? null : 'missing',
        hasZoomCue: Boolean(zoomCueSpan),
      }
    })
    assert.equal(postHydrationEnBlogState.focusPreserved, true, `English-only blog hydration must preserve focus on the code copy button: ${JSON.stringify(postHydrationEnBlogState)}`)
    assert.equal(postHydrationEnBlogState.copyBtnDisabled, null, 'Copy button must become interactive after hydration')
    assert.equal(postHydrationEnBlogState.noteCount, 0, 'mismatch notice must remain absent after hydration')
    assert.equal(postHydrationEnBlogState.tocCount, 0, 'TOC must remain absent after hydration')
    assert.equal(postHydrationEnBlogState.contentBoundaryLang, 'en', `English Markdown body must keep lang='en' after hydration in zh mode`)
    assert.equal(postHydrationEnBlogState.remainingEnSpans, 0, `Inactive .lang-en spans must be removed after hydration`)
    assert.equal(postHydrationEnBlogState.figcaptionAttrLang, null, `figcaption must not carry UI lang='zh-CN' on English-source image: ${JSON.stringify(postHydrationEnBlogState)}`)
    assert.equal(postHydrationEnBlogState.sourceCaptionAttrLang, null, `source caption span must omit lang attribute: ${JSON.stringify(postHydrationEnBlogState)}`)
    assert.equal(postHydrationEnBlogState.sourceCaptionEffectiveLang, 'en', `English source caption must inherit lang='en' in zh UI mode: ${JSON.stringify(postHydrationEnBlogState)}`)
    assert.equal(postHydrationEnBlogState.hasZoomCue, false, `zoom cue must be absent in zh UI mode: ${JSON.stringify(postHydrationEnBlogState)}`)
    assert.deepEqual(enBlogHydrationWarnings, [], `English-only blog delayed hydration must not produce hydration warnings: ${JSON.stringify(enBlogHydrationWarnings)}`)
    await enBlogLangControls.en.click()
    await expect(enBlogPage.locator('html')).toHaveAttribute('lang', 'en')
    await expect(enBlogPage.locator('article aside[role="note"], article nav')).toHaveCount(0)
    await expect(enBlogPage.locator('article > div')).toHaveCount(1)
    assert.equal(await enBlogPage.locator('article > div').getAttribute('lang'), null, 'English body may inherit matching root language')
    const enModeCaptionLangState = await enBlogPage.evaluate(() => {
      const figcaption = document.querySelector('article figure figcaption')
      const figcaptionSpans = figcaption ? Array.from(figcaption.querySelectorAll(':scope > span')) : []
      const sourceCaptionSpan = figcaptionSpans.find((el) => (el.textContent || '').includes('English diagram')) || null
      const zoomCueSpan = figcaptionSpans.find((el) => /Click to zoom|点击放大/.test(el.textContent || '')) || null
      return {
        figcaptionAttrLang: figcaption ? figcaption.getAttribute('lang') : 'missing',
        sourceCaptionEffectiveLang: sourceCaptionSpan ? sourceCaptionSpan.closest('[lang]')?.getAttribute('lang') ?? null : 'missing',
        hasZoomCue: Boolean(zoomCueSpan),
      }
    })
    assert.equal(enModeCaptionLangState.figcaptionAttrLang, null, `figcaption must remain without lang in en UI mode: ${JSON.stringify(enModeCaptionLangState)}`)
    assert.equal(enModeCaptionLangState.sourceCaptionEffectiveLang, 'en', `English source caption must resolve lang='en' in en UI mode: ${JSON.stringify(enModeCaptionLangState)}`)
    assert.equal(enModeCaptionLangState.hasZoomCue, false, `zoom cue must be absent in en UI mode: ${JSON.stringify(enModeCaptionLangState)}`)
    pass('English-only blog preserves explicit lang="en" body, Chinese CodeBlock/Lightbox labels, and keyboard focus across blocked-JS and delayed hydration, without notice or TOC')
    await enBlogContext.close()

    // Regression check: Bilingual pruning runs in a deferred transition after
    // interactive readiness, keeps active span attributes stable, and prunes
    // immediately if the user switches language before idle pruning runs.
    {
      const installIdleQueue = () => {
        let nextId = 1
        window.__deferredIdleQueue = new Map()
        window.requestIdleCallback = (cb) => {
          const id = nextId++
          window.__deferredIdleQueue.set(id, cb)
          return id
        }
        window.cancelIdleCallback = (id) => {
          window.__deferredIdleQueue.delete(id)
        }
        window.__flushIdleQueue = () => {
          const callbacks = Array.from(window.__deferredIdleQueue.values())
          window.__deferredIdleQueue.clear()
          for (const cb of callbacks) {
            cb({ didTimeout: false, timeRemaining: () => 50 })
          }
        }
      }

      // 1) Deferred pruning stays queued while interactive controls are already ready.
      const deferContext = await browser.newContext({ colorScheme: 'light' })
      await deferContext.addInitScript(() => localStorage.setItem('language', 'zh'))
      await deferContext.addInitScript(installIdleQueue)
      const deferPage = await newPage(deferContext)
      collectBrowserErrors(deferPage, errors)
      await deferPage.goto(`${baseURL}/blogs/codex-remote-guide`, { waitUntil: 'networkidle' })
      const deferLang = languageControls(deferPage)
      await expect(deferLang.zh).toHaveAttribute('aria-pressed', 'true')
      await expect(deferLang.zh).not.toHaveAttribute('aria-disabled', 'true')
      const prePruneState = await deferPage.evaluate(() => {
        const copyBtn = document.querySelector('article button[aria-label*="复制"]')
        if (copyBtn instanceof HTMLElement) {
          copyBtn.focus()
          window.__focusedBeforePrune = copyBtn
        }
        return {
          queuedCount: window.__deferredIdleQueue.size,
          inactiveEnCount: document.querySelectorAll('.lang-en').length,
          activeZhCount: document.querySelectorAll('.lang-zh').length,
          copyBtnDisabled: copyBtn ? copyBtn.getAttribute('aria-disabled') : 'missing',
        }
      })
      assert.ok(prePruneState.queuedCount > 0, `deferred pruning callback must be queued after readiness commit: ${JSON.stringify(prePruneState)}`)
      assert.ok(prePruneState.inactiveEnCount > 0, `inactive .lang-en spans must remain until deferred pruning runs: ${JSON.stringify(prePruneState)}`)
      assert.equal(prePruneState.copyBtnDisabled, null, 'interactive controls must enable before deferred pruning runs')

      await deferPage.evaluate(() => window.__flushIdleQueue())
      await expect.poll(() => deferPage.evaluate(() => document.querySelectorAll('.lang-en').length)).toBe(0)
      const postPruneState = await deferPage.evaluate(() => {
        const zhSpans = Array.from(document.querySelectorAll('.lang-zh'))
        const focused = window.__focusedBeforePrune
        return {
          activeZhCount: zhSpans.length,
          allZhHaveLangAttr: zhSpans.length > 0 && zhSpans.every((el) => el.getAttribute('lang') === 'zh-CN'),
          focusPreserved: focused ? document.activeElement === focused && focused.isConnected : false,
        }
      })
      assert.ok(postPruneState.activeZhCount > 0, 'active .lang-zh spans must remain mounted after deferred pruning')
      assert.equal(postPruneState.allZhHaveLangAttr, true, 'active .lang-zh spans must keep stable lang="zh-CN" after deferred pruning')
      assert.equal(postPruneState.focusPreserved, true, 'deferred pruning must preserve keyboard focus on the active node')
      await deferContext.close()

      // 2) Switching language before deferred pruning finishes immediately prunes stale spans.
      const earlySwitchContext = await browser.newContext({ colorScheme: 'light' })
      await earlySwitchContext.addInitScript(() => localStorage.setItem('language', 'zh'))
      await earlySwitchContext.addInitScript(installIdleQueue)
      const earlySwitchPage = await newPage(earlySwitchContext)
      collectBrowserErrors(earlySwitchPage, errors)
      await earlySwitchPage.goto(`${baseURL}/projects`, { waitUntil: 'networkidle' })
      const earlyLang = languageControls(earlySwitchPage)
      await expect(earlyLang.zh).toHaveAttribute('aria-pressed', 'true')
      const beforeSwitchEnCount = await earlySwitchPage.evaluate(() => document.querySelectorAll('.lang-en').length)
      assert.ok(beforeSwitchEnCount > 0, 'expected unpruned .lang-en spans while idle callback is pending')
      await earlyLang.en.click()
      await expect(earlySwitchPage.locator('html')).toHaveAttribute('lang', 'en')
      await expect(earlyLang.en).toHaveAttribute('aria-pressed', 'true')
      await expect.poll(() => earlySwitchPage.evaluate(() => document.querySelectorAll('.lang-zh').length)).toBe(0)
      const afterSwitchState = await earlySwitchPage.evaluate(() => {
        const enSpans = Array.from(document.querySelectorAll('.lang-en'))
        return {
          activeEnCount: enSpans.length,
          allEnHaveLangAttr: enSpans.length > 0 && enSpans.every((el) => el.getAttribute('lang') === 'en'),
        }
      })
      assert.ok(afterSwitchState.activeEnCount > 0, 'switching to English before idle pruning must render active .lang-en spans')
      assert.equal(afterSwitchState.allEnHaveLangAttr, true, 'active .lang-en spans must keep stable lang="en"')
      await earlySwitchContext.close()
    }
    pass('Bilingual pruning runs in a deferred transition without blocking readiness, keeps active span attributes stable, and prunes immediately on early language switch')

    // Cold and slow-hydration regression for reduced-motion users: data-motion
    // must initialize to "reduced" pre-paint and never temporarily become "full"
    // during hydration, including with saved zh and blocked localStorage.
    for (const scenario of [
      { label: 'cold reduced-motion load', routePath: '/', savedLanguage: null, blockStorage: false },
      { label: 'saved zh reduced-motion slow hydration', routePath: '/blogs/codex-remote-guide', savedLanguage: 'zh', blockStorage: false },
      { label: 'blocked storage reduced-motion slow hydration', routePath: '/', savedLanguage: null, blockStorage: true },
    ]) {
      const reducedContext = await browser.newContext({ colorScheme: 'light', reducedMotion: 'reduce' })
      await reducedContext.addInitScript(({ savedLanguage, blockStorage }) => {
        if (savedLanguage) {
          localStorage.setItem('language', savedLanguage)
        }
        if (blockStorage) {
          Object.defineProperty(window, 'localStorage', {
            configurable: true,
            get() {
              throw new DOMException('Storage blocked', 'SecurityError')
            },
          })
        }
        window.__sawPendingLanguage = false
        window.__motionHistory = []
        const recordMotion = (value) => {
          if (value !== null && value !== undefined) {
            window.__motionHistory.push(value)
          }
        }
        const observer = new MutationObserver((records) => {
          const root = document.documentElement
          if (root?.hasAttribute('data-lang-pending')) {
            window.__sawPendingLanguage = true
          }
          for (const record of records) {
            if (record.type === 'attributes' && record.attributeName === 'data-motion') {
              recordMotion(record.oldValue)
              recordMotion(record.target.getAttribute('data-motion'))
            }
          }
        })
        observer.observe(document, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeOldValue: true,
          attributeFilter: ['lang', 'data-lang-pending', 'data-motion'],
        })
      }, { savedLanguage: scenario.savedLanguage, blockStorage: scenario.blockStorage })

      const reducedPage = await newPage(reducedContext)
      collectBrowserErrors(reducedPage, errors)
      const reducedWarnings = []
      reducedPage.on('console', (msg) => {
        if ((msg.type() === 'error' || msg.type() === 'warning') && /hydrat/i.test(msg.text())) {
          reducedWarnings.push(msg.text())
        }
      })

      let releaseReducedBundles
      const reducedBundlesReady = new Promise((resolve) => { releaseReducedBundles = resolve })
      await reducedPage.route(/\/_next\/.*\.js(?:\?.*)?$/, async (route) => {
        await reducedBundlesReady
        await route.continue()
      })

      try {
        await reducedPage.goto(`${baseURL}${scenario.routePath}`, { waitUntil: 'commit' })
        if (scenario.savedLanguage === 'zh') {
          await reducedPage.waitForFunction(() =>
            window.__sawPendingLanguage === false &&
            document.documentElement.lang === 'zh-CN' &&
            !document.documentElement.hasAttribute('data-lang-pending') &&
            document.documentElement.getAttribute('data-motion') === 'reduced' &&
            !!document.querySelector('main')
          )
          await reducedPage.waitForTimeout(100)
        } else {
          await reducedPage.waitForFunction(() =>
            document.documentElement.getAttribute('data-motion') === 'reduced' &&
            !!document.querySelector('main')
          )
          await reducedPage.waitForTimeout(100)
        }
      } finally {
        releaseReducedBundles()
      }

      await reducedPage.waitForLoadState('networkidle')
      if (scenario.savedLanguage === 'zh') {
        await expect(reducedPage.locator('html')).toHaveAttribute('lang', 'zh-CN')
        await expect(languageControls(reducedPage).zh).toHaveAttribute('aria-pressed', 'true')
      } else {
        await expect(reducedPage.locator('html')).toHaveAttribute('lang', 'en')
        const themeBtn = reducedPage.getByRole('button', { name: THEME_TOGGLE_NAME })
        const beforePressed = await themeBtn.getAttribute('aria-pressed')
        await themeBtn.click()
        await expect(themeBtn).toHaveAttribute('aria-pressed', String(beforePressed !== 'true'))
      }

      const motionTrace = await reducedPage.evaluate(() => ({
        current: document.documentElement.getAttribute('data-motion'),
        history: window.__motionHistory,
      }))
      assert.equal(motionTrace.current, 'reduced', `${scenario.label}: data-motion must remain "reduced" after hydration`)
      assert.ok(
        motionTrace.history.length > 0 && motionTrace.history.every((value) => value === 'reduced'),
        `${scenario.label}: data-motion must never temporarily become "full": ${JSON.stringify(motionTrace)}`,
      )
      assert.deepEqual(reducedWarnings, [], `${scenario.label}: must not emit hydration warnings`)

      // Verify live OS preference changes still synchronize after hydration.
      await reducedPage.emulateMedia({ reducedMotion: 'no-preference' })
      await expect(reducedPage.locator('html')).toHaveAttribute('data-motion', 'full')
      await reducedPage.emulateMedia({ reducedMotion: 'reduce' })
      await expect(reducedPage.locator('html')).toHaveAttribute('data-motion', 'reduced')

      await reducedContext.close()
    }
    pass('reduced-motion users never temporarily receive data-motion="full" during cold or slow hydration (including saved zh and blocked storage)')

    const osSyncContext = await browser.newContext({ colorScheme: 'light' })
    const osSyncPage = await newPage(osSyncContext)
    collectBrowserErrors(osSyncPage, errors)
    await osSyncPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    const osThemeBtn = osSyncPage.getByRole('button', { name: /Dark theme|深色主题/ })
    await expect(osSyncPage.locator('html')).not.toHaveClass(/dark/)
    await expect(osThemeBtn).toHaveAttribute('aria-pressed', 'false')

    await osSyncPage.emulateMedia({ colorScheme: 'dark' })
    await expect(osSyncPage.locator('html')).toHaveClass(/dark/)
    await expect(osThemeBtn).toHaveAttribute('aria-pressed', 'true')
    assert.equal(await osSyncPage.evaluate(() => localStorage.getItem('theme')), null, 'OS sync must not write localStorage.theme')

    await osSyncPage.emulateMedia({ colorScheme: 'light' })
    await expect(osSyncPage.locator('html')).not.toHaveClass(/dark/)
    await expect(osThemeBtn).toHaveAttribute('aria-pressed', 'false')

    await osThemeBtn.click()
    await expect(osSyncPage.locator('html')).toHaveClass(/dark/)
    await expect(osThemeBtn).toHaveAttribute('aria-pressed', 'true')
    assert.equal(await osSyncPage.evaluate(() => localStorage.getItem('theme')), 'dark')
    await osSyncPage.emulateMedia({ colorScheme: 'light' })
    await expect(osSyncPage.locator('html')).toHaveClass(/dark/)
    await expect(osThemeBtn).toHaveAttribute('aria-pressed', 'true')

    // A real storage event from another same-origin tab clears the manual override.
    const clearThemePage = await newPage(osSyncContext)
    await clearThemePage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    await clearThemePage.evaluate(() => localStorage.removeItem('theme'))
    await expect.poll(() => osSyncPage.evaluate(() => localStorage.getItem('theme'))).toBe(null)
    await expect(osSyncPage.locator('html')).not.toHaveClass(/dark/)
    await expect(osThemeBtn).toHaveAttribute('aria-pressed', 'false')
    await clearThemePage.close()

    await osSyncPage.emulateMedia({ colorScheme: 'dark' })
    await expect(osSyncPage.locator('html')).toHaveClass(/dark/)
    await expect(osThemeBtn).toHaveAttribute('aria-pressed', 'true')
    assert.equal(await osSyncPage.evaluate(() => localStorage.getItem('theme')), null, 'OS sync must not recreate the cleared theme override')
    await osSyncPage.emulateMedia({ colorScheme: 'light' })
    await expect(osSyncPage.locator('html')).not.toHaveClass(/dark/)
    await expect(osThemeBtn).toHaveAttribute('aria-pressed', 'false')
    assert.equal(await osSyncPage.evaluate(() => localStorage.getItem('theme')), null, 'OS sync must not recreate the cleared theme override')
    pass('ThemeProvider follows live OS prefers-color-scheme changes unless overridden in localStorage')
    await osSyncContext.close()

    const noJsContext = await browser.newContext({ javaScriptEnabled: false })
    const noJsPage = await newPage(noJsContext)
    await noJsPage.goto(`${baseURL}/`, { waitUntil: 'domcontentloaded' })
    await expect(noJsPage.locator('html')).toHaveAttribute('lang', 'en')
    await expect(noJsPage.locator('html')).not.toHaveAttribute('data-lang-pending', /.*/)
    assert.equal(await noJsPage.locator('main').evaluate((el) => getComputedStyle(el).visibility), 'visible')
    await expect(noJsPage.locator('main')).toContainText('I am currently pursuing')
    pass('site remains readable with JavaScript disabled')
    await noJsContext.close()

    const pdf = await page.request.get(`${baseURL}/${encodeURIComponent('周世扬_复旦大学_简历.pdf')}`)
    assert.equal(pdf.status(), 200)
    assert.equal((await pdf.body()).subarray(0, 4).toString(), '%PDF')
    pass('resume PDF download')

    const resumeContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
    const resumePage = await newPage(resumeContext)
    collectBrowserErrors(resumePage, errors)
    const resume404s = []
    resumePage.on('response', (res) => {
      if (res.status() === 404) resume404s.push(res.url())
    })
    const directResume = await resumePage.goto(`${baseURL}/resume`, { waitUntil: 'networkidle' })
    assert.equal(directResume.status(), 200)
    assert.deepEqual(resume404s, [], 'direct /resume load should emit zero 404 responses')

    await resumePage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    await resumePage.locator('header nav:visible a[href="/resume"]').click()
    await resumePage.waitForURL('**/resume')
    await resumePage.waitForLoadState('networkidle')
    assert.deepEqual(resume404s, [], 'client-side navigation to /resume should emit zero 404 responses')

    const downloadLink = resumePage.locator('main a[download]')
    await expect(downloadLink).toHaveAttribute('href', '/周世扬_复旦大学_简历.pdf')
    const [download] = await Promise.all([
      resumePage.waitForEvent('download'),
      downloadLink.click(),
    ])
    assert.equal(download.url(), `${baseURL}/${encodeURIComponent('周世扬_复旦大学_简历.pdf')}`)
    assert.equal(await download.failure(), null)
    assert.deepEqual(resume404s, [], 'clicking resume download should emit zero 404 responses')
    pass('resume page emits zero 404s and triggers native PDF download')
    await resumeContext.close()

    const missing = await page.goto(`${baseURL}/blogs/does-not-exist`, { waitUntil: 'networkidle' })
    assert.equal(missing.status(), 404)
    pass('unknown article returns 404')

    for (const lang of ['en', 'zh']) {
      const notFoundContext = await browser.newContext({ viewport: { width: 1280, height: 800 } })
      await notFoundContext.addInitScript((savedLang) => {
        window.localStorage.setItem('language', savedLang)
      }, lang)
      const notFoundPage = await newPage(notFoundContext)
      collectBrowserErrors(notFoundPage, errors)

      const blogMissing = await notFoundPage.goto(`${baseURL}/blogs/does-not-exist`, { waitUntil: 'networkidle' })
      assert.equal(blogMissing.status(), 404, `[${lang}] /blogs/does-not-exist must return HTTP 404`)
      const blogRecoveryLinks = await notFoundPage.locator('main a').evaluateAll((els) =>
        els.map((a) => ({ href: a.getAttribute('href'), text: a.innerText.trim() })),
      )
      assert.deepEqual(blogRecoveryLinks, [
        { href: '/blogs', text: lang === 'en' ? 'Back to all posts' : '返回所有文章' },
        { href: '/', text: lang === 'en' ? 'Back to home' : '返回首页' },
      ])
      await notFoundPage.locator('main a[href="/blogs"]').click()
      await notFoundPage.waitForURL('**/blogs')

      const genericMissing = await notFoundPage.goto(`${baseURL}/unknown-page`, { waitUntil: 'networkidle' })
      assert.equal(genericMissing.status(), 404, `[${lang}] /unknown-page must return HTTP 404`)
      const genericRecoveryLinks = await notFoundPage.locator('main a').evaluateAll((els) =>
        els.map((a) => ({ href: a.getAttribute('href'), text: a.innerText.trim() })),
      )
      assert.deepEqual(genericRecoveryLinks, [
        { href: '/', text: lang === 'en' ? 'Back to home' : '返回首页' },
      ])
      await notFoundPage.locator('main a[href="/"]').click()
      await notFoundPage.waitForURL(`${baseURL}/`)

      await notFoundContext.close()
    }
    pass('bilingual blog-specific and generic 404 pages return HTTP 404 with contextual recovery links')

    const blockedStorage = await browser.newContext({ colorScheme: 'light' })
    await blockedStorage.addInitScript(() => {
      for (const method of ['getItem', 'setItem']) {
        Object.defineProperty(Storage.prototype, method, {
          value() { throw new DOMException('Storage is disabled', 'SecurityError') },
        })
      }
    })
    const blockedPage = await newPage(blockedStorage)
    collectBrowserErrors(blockedPage, errors)
    await blockedPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    const blockedLang = languageControls(blockedPage)
    await blockedLang.zh.click()
    await expect(blockedLang.zh).toHaveAttribute('aria-pressed', 'true')
    await expect(blockedLang.en).toHaveAttribute('aria-pressed', 'false')
    await blockedPage.getByRole('button', { name: /Dark theme|深色主题/ }).click()
    await blockedPage.waitForFunction(() => document.documentElement.classList.contains('dark'))
    pass('language and theme work when browser storage is disabled')
    await blockedStorage.close()

    const invalidStorage = await browser.newContext({ colorScheme: 'dark' })
    await invalidStorage.addInitScript(() => {
      localStorage.setItem('language', 'invalid-language')
      localStorage.setItem('theme', 'invalid-theme')
    })
    const invalidPage = await newPage(invalidStorage)
    collectBrowserErrors(invalidPage, errors)
    await invalidPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    const invalidLang = languageControls(invalidPage)
    await expect(invalidLang.en).toHaveAttribute('aria-pressed', 'true')
    await expect(invalidLang.zh).toHaveAttribute('aria-pressed', 'false')
    await expect(invalidPage.locator('main')).toContainText('I am currently pursuing')
    await expect.poll(() => invalidPage.locator('html').evaluate((html) => html.classList.contains('dark'))).toBe(true)
    pass('invalid saved values fall back to English and system theme')
    await invalidStorage.close()

    const sharedStorage = await browser.newContext({ colorScheme: 'light' })
    const firstTab = await newPage(sharedStorage)
    const secondTab = await newPage(sharedStorage)
    for (const tab of [firstTab, secondTab]) {
      collectBrowserErrors(tab, errors)
      await tab.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    }
    const firstLang = languageControls(firstTab)
    const secondLang = languageControls(secondTab)
    const secondTheme = secondTab.getByRole('button', { name: /Dark theme|深色主题/ })
    // Wait for deferred bilingual pruning to complete on secondTab so cross-tab
    // locale transitions commit only the newly selected language span.
    await expect.poll(() => secondTab.evaluate(() => document.querySelectorAll('.lang-zh').length)).toBe(0)
    await secondTab.bringToFront()
    await secondTab.evaluate(() => {
      const main = document.querySelector('main')
      const inspectVisibleBilingualState = (source) => {
        if (!main) return
        const enSpans = Array.from(main.querySelectorAll('.lang-en'))
        const zhSpans = Array.from(main.querySelectorAll('.lang-zh'))
        const allSpans = enSpans.concat(zhSpans)
        if (allSpans.length === 0) return
        const visibleSpans = allSpans.filter((el) => {
          const style = window.getComputedStyle(el)
          return style.display !== 'none' && el.getClientRects().length > 0
        })
        const htmlLang = document.documentElement.lang
        const soleLangMismatch =
          (enSpans.length > 0 && zhSpans.length === 0 && htmlLang !== 'en') ||
          (zhSpans.length > 0 && enSpans.length === 0 && htmlLang !== 'zh-CN')
        const visibleText = main.innerText.trim()
        if (visibleSpans.length === 0 || visibleText.length === 0 || soleLangMismatch) {
          window.__crossTabPaintAnomalies.push({
            source,
            htmlLang,
            enCount: enSpans.length,
            zhCount: zhSpans.length,
            visibleSpanCount: visibleSpans.length,
            textLength: visibleText.length,
          })
        }
      }
      window.__crossTabPaintAnomalies = []
      window.__crossTabObservedMutations = 0
      window.__crossTabObservedFrames = 0
      window.__crossTabObserver = new MutationObserver(() => {
        window.__crossTabObservedMutations += 1
        inspectVisibleBilingualState('mutation')
      })
      if (main) {
        window.__crossTabObserver.observe(main, { childList: true, subtree: true })
      }
      window.__crossTabObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
      window.__crossTabRafActive = true
      const tick = () => {
        if (!window.__crossTabRafActive) return
        window.__crossTabObservedFrames += 1
        inspectVisibleBilingualState('raf')
        window.requestAnimationFrame(tick)
      }
      window.requestAnimationFrame(tick)
    })

    // Trigger real cross-tab localStorage updates from firstTab while secondTab
    // is in the foreground painting frames, testing both en -> zh and zh -> en.
    for (let round = 0; round < 3; round += 1) {
      await firstTab.evaluate(() => localStorage.setItem('language', 'zh'))
      await expect(secondLang.zh).toHaveAttribute('aria-pressed', 'true')
      await expect(secondTab.locator('html')).toHaveAttribute('lang', 'zh-CN')
      await expect.poll(() => secondTab.evaluate(() => document.querySelectorAll('.lang-en').length)).toBe(0)
      await secondTab.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))

      await firstTab.evaluate(() => localStorage.setItem('language', 'en'))
      await expect(secondLang.en).toHaveAttribute('aria-pressed', 'true')
      await expect(secondTab.locator('html')).toHaveAttribute('lang', 'en')
      await expect.poll(() => secondTab.evaluate(() => document.querySelectorAll('.lang-zh').length)).toBe(0)
      await secondTab.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    }

    await firstLang.zh.click()
    await expect(secondLang.zh).toHaveAttribute('aria-pressed', 'true')
    await expect(secondLang.en).toHaveAttribute('aria-pressed', 'false')
    await expect(secondTheme).toHaveAttribute('aria-label', '深色主题')
    await expect(secondTheme).toHaveAttribute('aria-pressed', 'false')
    await firstTab.getByRole('button', { name: /Dark theme|深色主题/ }).click()
    await secondTab.waitForFunction(() => document.documentElement.classList.contains('dark'))
    await expect(secondTheme).toHaveAttribute('aria-label', '深色主题')
    await expect(secondTheme).toHaveAttribute('aria-pressed', 'true')
    await firstTab.evaluate(() => localStorage.clear())
    await expect(secondLang.en).toHaveAttribute('aria-pressed', 'true')
    await expect(secondLang.zh).toHaveAttribute('aria-pressed', 'false')
    await secondTab.waitForFunction(() => !document.documentElement.classList.contains('dark'))
    await expect(secondTheme).toHaveAttribute('aria-label', 'Dark theme')
    await expect(secondTheme).toHaveAttribute('aria-pressed', 'false')
    const crossTabPaintReport = await secondTab.evaluate(() => {
      window.__crossTabRafActive = false
      window.__crossTabObserver?.disconnect()
      return {
        anomalies: window.__crossTabPaintAnomalies,
        mutations: window.__crossTabObservedMutations,
        frames: window.__crossTabObservedFrames,
      }
    })
    assert.ok(crossTabPaintReport.mutations > 0, 'cross-tab paint check must observe DOM mutations during locale transitions')
    assert.ok(crossTabPaintReport.frames > 0, 'cross-tab paint check must observe animation frames during locale transitions')
    assert.deepEqual(
      crossTabPaintReport.anomalies,
      [],
      `cross-tab locale transitions must keep html.lang synchronized before paint with visible text: ${JSON.stringify(crossTabPaintReport.anomalies)}`,
    )
    pass('preferences synchronize across tabs, including storage clearing, with synchronized html.lang and visible text at paint')
    await sharedStorage.close()

    await assertNoEagerInternalPrefetch(browser, errors)
    const homepageCjkChars = await assertRouteCjkFontUsage(browser, errors)
    await assertControlledFullNativeCjkSkipsWebfontDownloads(homepageCjkChars, errors)
    await assertNoCjkSystemFontRendering(errors)
    await assertPartialCjkSystemFontRendering(errors)

    async function assertCopyButtonLabelInName(button, expectedVisibleText, context) {
      await expect(button).toHaveText(expectedVisibleText)
      const ariaLabel = await button.getAttribute('aria-label')
      assert.ok(ariaLabel, `${context}: copy button must have an aria-label`)
      const visible = (await button.innerText()).trim().replace(/\s+/g, ' ').toLowerCase()
      const accessibleName = ariaLabel.trim().replace(/\s+/g, ' ').toLowerCase()
      assert.ok(
        accessibleName.startsWith(visible),
        `${context}: aria-label "${ariaLabel}" must start with visible text "${visible}" (WCAG 2.5.3 Label in Name)`,
      )
    }

    const codeCopyContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
    await codeCopyContext.addInitScript(() => {
      const copiedTexts = []
      window.__copiedTexts = copiedTexts
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: (text) => {
            copiedTexts.push(text)
            return Promise.resolve()
          },
        },
      })
    })
    const codeCopyPage = await newPage(codeCopyContext)
    collectBrowserErrors(codeCopyPage, errors)
    await codeCopyPage.goto(`${baseURL}/blogs/codex-remote-guide`, { waitUntil: 'networkidle' })
    const codeBlock = codeCopyPage.locator('main div:has(> pre)').first()
    const codeCopyButton = codeBlock.locator('button[data-copy-status]')
    const statusRegion = codeBlock.locator('[role="status"]')
    await expect(statusRegion).toHaveCount(1)
    await expect(statusRegion).toHaveAttribute('aria-live', 'polite')
    await expect(statusRegion).toHaveAttribute('aria-atomic', 'true')
    await expect(statusRegion).toHaveText('')
    await expect(codeBlock.locator('[data-copy-feedback]')).toHaveCount(0)
    await expect(codeCopyButton).toHaveAttribute('data-copy-status', 'idle')
    const copyActionLabel = await codeCopyButton.getAttribute('aria-label')
    assert.ok(copyActionLabel, 'code block copy button has an aria-label')
    await assertCopyButtonLabelInName(codeCopyButton, 'Copy', 'en idle')
    await codeCopyButton.click()
    await expect(statusRegion).toHaveText('Code copied to clipboard')
    await expect(codeCopyButton).toBeFocused()
    await expect(codeCopyButton).toHaveAttribute('data-copy-status', 'copied')
    await expect(codeBlock.locator('[data-copy-feedback]')).toHaveCount(0)
    await assertCopyButtonLabelInName(codeCopyButton, 'Copied', 'en copied')
    assert.equal(
      await codeCopyPage.evaluate(() => window.__copiedTexts[window.__copiedTexts.length - 1]),
      'ssh-keygen -t ed25519 -C "my-pc"',
      'single-line code block copies exact normalized text',
    )
    await expect(statusRegion).toHaveText('')
    await expect(codeCopyButton).toHaveAttribute('data-copy-status', 'idle')
    await expect(codeCopyButton).toHaveAttribute('aria-label', copyActionLabel)
    await assertCopyButtonLabelInName(codeCopyButton, 'Copy', 'en reset')

    const multiLineCodeBlock = codeCopyPage.locator('main div:has(> pre)').nth(1)
    const multiLineCopyButton = multiLineCodeBlock.locator('button[data-copy-status]')
    await multiLineCopyButton.click()
    await expect(multiLineCopyButton).toHaveAttribute('data-copy-status', 'copied')
    await expect(multiLineCopyButton).toHaveText('Copied')
    assert.equal(
      await codeCopyPage.evaluate(() => window.__copiedTexts[window.__copiedTexts.length - 1]),
      [
        'Get-Service ssh-agent | Set-Service -StartupType Automatic',
        'Start-Service ssh-agent',
        'ssh-add $env:USERPROFILE\\.ssh\\id_ed25519',
      ].join('\n'),
      'multi-line code block copies exact normalized text including newlines',
    )
    await expect(multiLineCopyButton).toHaveAttribute('data-copy-status', 'idle')
    await expect(multiLineCopyButton).toHaveText('Copy')

    await languageControls(codeCopyPage).zh.click()
    const zhCodeCopyButton = codeBlock.locator('button[data-copy-status]')
    const zhCopyActionLabel = await zhCodeCopyButton.getAttribute('aria-label')
    assert.ok(zhCopyActionLabel, 'Chinese code block copy button has an aria-label')
    await assertCopyButtonLabelInName(zhCodeCopyButton, '复制', 'zh idle')
    await zhCodeCopyButton.click()
    await expect(statusRegion).toHaveText('代码已复制到剪贴板')
    await expect(zhCodeCopyButton).toBeFocused()
    await expect(zhCodeCopyButton).toHaveAttribute('data-copy-status', 'copied')
    await expect(codeBlock.locator('[data-copy-feedback]')).toHaveCount(0)
    await assertCopyButtonLabelInName(zhCodeCopyButton, '已复制', 'zh copied')
    await expect(statusRegion).toHaveText('')
    await expect(zhCodeCopyButton).toHaveAttribute('data-copy-status', 'idle')
    await expect(zhCodeCopyButton).toHaveAttribute('aria-label', zhCopyActionLabel)
    await assertCopyButtonLabelInName(zhCodeCopyButton, '复制', 'zh reset')

    await languageControls(codeCopyPage).en.click()
    await codeCopyPage.setViewportSize({ width: 390, height: 844 })
    await codeCopyButton.click()
    await expect(codeCopyButton).toHaveText('Copied')
    await assertNoNewMobileOverflow(codeCopyPage, '/blogs/codex-remote-guide (copy feedback visible)')
    pass('code block copy copies exact normalized text including newlines, announces status, swaps feedback in place in EN and ZH, preserves Label-in-Name and focus, and avoids mobile overflow')
    await codeCopyContext.close()

    for (const colorScheme of ['light', 'dark']) {
      const codeCopyFailContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme })
      await codeCopyFailContext.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: {
            writeText: () => Promise.reject(new DOMException('Clipboard access denied', 'NotAllowedError')),
          },
        })
        document.execCommand = () => false
      })
      const codeCopyFailPage = await newPage(codeCopyFailContext)
      collectBrowserErrors(codeCopyFailPage, errors)
      await codeCopyFailPage.goto(`${baseURL}/blogs/codex-remote-guide`, { waitUntil: 'networkidle' })
      await expect(codeCopyFailPage.locator('html')).toHaveClass(colorScheme === 'dark' ? /dark/ : /^(?!.*\bdark\b).*$/)
      const failCodeBlock = codeCopyFailPage.locator('main div:has(> pre)').first()
      const failCopyButton = failCodeBlock.locator('button[data-copy-status]')
      const failStatusRegion = failCodeBlock.locator('[role="status"]')
      await expect(failStatusRegion).toHaveAttribute('lang', 'en')
      const failActionLabel = await failCopyButton.getAttribute('aria-label')
      assert.ok(failActionLabel, `${colorScheme}: failing code block copy button has an aria-label`)
      await failCopyButton.click()
      await expect(failStatusRegion).toHaveText('Failed to copy code to clipboard')
      await expect(failCopyButton).toBeFocused()
      await expect(failCopyButton).toHaveAttribute('data-copy-status', 'error')
      await expect(failCodeBlock.locator('[data-copy-feedback]')).toHaveCount(0)
      await assertCopyButtonLabelInName(failCopyButton, 'Failed', `${colorScheme} en error`)
      await expect(failCopyButton).toHaveClass(/text-destructive-ink/)
      await failCopyButton.evaluate((el) => Promise.allSettled(el.getAnimations().map((animation) => animation.finished)))
      const colorSample = await failCopyButton.locator('span').first().evaluate((el) => {
        const bgColors = []
        for (let cur = el; cur; cur = cur.parentElement) {
          bgColors.push(getComputedStyle(cur).backgroundColor)
        }
        bgColors.reverse()
        return {
          fgColor: getComputedStyle(el).color,
          bgColors,
        }
      })
      const contrastInfo = computeCompositedContrast(colorSample.fgColor, colorSample.bgColors)
      assert.ok(
        contrastInfo.ratio >= 4.5,
        `${colorScheme}: Failed text contrast ${contrastInfo.ratio}:1 must be >= 4.5:1 (${JSON.stringify(contrastInfo)})`,
      )
      await expect(failStatusRegion).toHaveText('')
      await expect(failCopyButton).toHaveAttribute('data-copy-status', 'idle')
      await expect(failCopyButton).toHaveAttribute('aria-label', failActionLabel)
      await assertCopyButtonLabelInName(failCopyButton, 'Copy', `${colorScheme} en error reset`)

      await languageControls(codeCopyFailPage).zh.click()
      const zhFailCopyButton = failCodeBlock.locator('button[data-copy-status]')
      const zhFailActionLabel = await zhFailCopyButton.getAttribute('aria-label')
      assert.ok(zhFailActionLabel, `${colorScheme}: failing Chinese code block copy button has an aria-label`)
      await zhFailCopyButton.click()
      await expect(failStatusRegion).toHaveText('复制代码失败')
      await expect(zhFailCopyButton).toBeFocused()
      await expect(zhFailCopyButton).toHaveAttribute('data-copy-status', 'error')
      await assertCopyButtonLabelInName(zhFailCopyButton, '失败', `${colorScheme} zh error`)
      await expect(failStatusRegion).toHaveText('')
      await expect(zhFailCopyButton).toHaveAttribute('data-copy-status', 'idle')
      await expect(zhFailCopyButton).toHaveAttribute('aria-label', zhFailActionLabel)
      await codeCopyFailContext.close()
    }
    pass('code block copy failure announces error status, renders in-place error feedback in EN and ZH, meets 4.5:1 contrast in light and dark modes, and preserves focus')

    const codeCopyRaceContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
    await codeCopyRaceContext.addInitScript(() => {
      const pending = []
      window.__copyAttempts = pending
      window.__execCommandCalls = 0
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: () => new Promise((resolve, reject) => {
            pending.push({ resolve, reject })
          }),
        },
      })
      document.execCommand = () => {
        window.__execCommandCalls += 1
        return false
      }
    })
    const codeCopyRacePage = await newPage(codeCopyRaceContext)
    collectBrowserErrors(codeCopyRacePage, errors)
    await codeCopyRacePage.goto(`${baseURL}/blogs/codex-remote-guide`, { waitUntil: 'networkidle' })
    const raceCodeBlock = codeCopyRacePage.locator('main div:has(> pre)').first()
    const raceCopyButton = raceCodeBlock.locator('button[data-copy-status]')
    const raceStatusRegion = raceCodeBlock.locator('[role="status"]')

    // Second click succeeds first, then older first click fails: latest success must not be overwritten.
    await raceCopyButton.click()
    await raceCopyButton.click()
    await codeCopyRacePage.waitForFunction(() => window.__copyAttempts.length === 2)

    await codeCopyRacePage.evaluate(() => {
      window.__copyAttempts[1].resolve()
    })
    await expect(raceStatusRegion).toHaveText('Code copied to clipboard')
    await expect(raceCopyButton).toHaveAttribute('data-copy-status', 'copied')
    await expect(raceCopyButton).toHaveText('Copied')

    await codeCopyRacePage.evaluate(() => {
      window.__copyAttempts[0].reject(new DOMException('Stale clipboard failure', 'NotAllowedError'))
    })
    await codeCopyRacePage.evaluate(() => new Promise((resolve) => setTimeout(resolve, 100)))
    await expect(raceStatusRegion).toHaveText('Code copied to clipboard')
    await expect(raceCopyButton).toHaveAttribute('data-copy-status', 'copied')
    await expect(raceCopyButton).toHaveText('Copied')
    assert.equal(
      await codeCopyRacePage.evaluate(() => window.__execCommandCalls),
      0,
      'stale rejected copy attempt does not fall back to document.execCommand',
    )
    await expect(raceStatusRegion).toHaveText('')
    await expect(raceCopyButton).toHaveAttribute('data-copy-status', 'idle')
    await expect(raceCopyButton).toHaveText('Copy')

    // Reverse order: second click fails first, then older first click succeeds: latest failure must not be overwritten.
    await raceCopyButton.click()
    await raceCopyButton.click()
    await codeCopyRacePage.waitForFunction(() => window.__copyAttempts.length === 4)

    await codeCopyRacePage.evaluate(() => {
      window.__copyAttempts[3].reject(new DOMException('Latest clipboard failure', 'NotAllowedError'))
    })
    await expect(raceStatusRegion).toHaveText('Failed to copy code to clipboard')
    await expect(raceCopyButton).toHaveAttribute('data-copy-status', 'error')
    await expect(raceCopyButton).toHaveText('Failed')

    await codeCopyRacePage.evaluate(() => {
      window.__copyAttempts[2].resolve()
    })
    await codeCopyRacePage.evaluate(() => new Promise((resolve) => setTimeout(resolve, 100)))
    await expect(raceStatusRegion).toHaveText('Failed to copy code to clipboard')
    await expect(raceCopyButton).toHaveAttribute('data-copy-status', 'error')
    await expect(raceCopyButton).toHaveText('Failed')
    await expect(raceStatusRegion).toHaveText('')
    await expect(raceCopyButton).toHaveAttribute('data-copy-status', 'idle')
    await expect(raceCopyButton).toHaveText('Copy')

    pass('code block copy ignores stale out-of-order completions for live status, visible feedback, and reset timer')
    await codeCopyRaceContext.close()

    // Desktop Wrap button width parity (EN & ZH) and pressed hover feedback (light & dark)
    for (const colorScheme of ['light', 'dark']) {
      const wrapHoverContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme })
      const wrapHoverPage = await newPage(wrapHoverContext)
      collectBrowserErrors(wrapHoverPage, errors)
      await wrapHoverPage.goto(`${baseURL}/blogs/codex-remote-guide`, { waitUntil: 'networkidle' })
      await expect(wrapHoverPage.locator('html')).toHaveClass(colorScheme === 'dark' ? /dark/ : /^(?!.*\bdark\b).*$/)

      const block = wrapHoverPage.locator('main div:has(> pre)').first()
      const wrapBtn = block.locator('button[aria-pressed]')

      for (const lang of ['en', 'zh']) {
        if (lang === 'zh') {
          await languageControls(wrapHoverPage).zh.click()
        } else {
          await languageControls(wrapHoverPage).en.click()
        }
        const widths = await block.evaluate((el) => ({
          wrapWidth: el.querySelector('button[aria-pressed]').getBoundingClientRect().width,
          copyWidth: el.querySelector('button[data-copy-status]').getBoundingClientRect().width,
        }))
        assert.ok(
          widths.wrapWidth <= widths.copyWidth,
          `desktop ${colorScheme} ${lang}: Wrap button width (${widths.wrapWidth}px) must be <= Copy button width (${widths.copyWidth}px)`,
        )
      }

      await languageControls(wrapHoverPage).en.click()
      await wrapBtn.click()
      await expect(wrapBtn).toHaveAttribute('aria-pressed', 'true')

      // Move pointer away so we sample the resting pressed state before hovering
      await wrapHoverPage.mouse.move(0, 0)
      const beforeHover = await wrapBtn.evaluate(async (el) => {
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        await Promise.allSettled(el.getAnimations().map((animation) => animation.finished))
        const style = getComputedStyle(el)
        return {
          borderColor: style.borderColor,
          backgroundColor: style.backgroundColor,
        }
      })

      await wrapBtn.hover()
      const afterHover = await wrapBtn.evaluate(async (el) => {
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        await Promise.allSettled(el.getAnimations().map((animation) => animation.finished))
        const style = getComputedStyle(el)
        return {
          borderColor: style.borderColor,
          backgroundColor: style.backgroundColor,
        }
      })

      assert.ok(
        afterHover.borderColor !== beforeHover.borderColor || afterHover.backgroundColor !== beforeHover.backgroundColor,
        `desktop ${colorScheme}: hovering pressed Wrap button must change borderColor or backgroundColor (before=${JSON.stringify(beforeHover)}, after=${JSON.stringify(afterHover)})`,
      )
      await wrapHoverContext.close()
    }
    pass('code block Wrap button stays compact relative to Copy on desktop EN/ZH and shows hover feedback when pressed in light and dark themes')

    // Coarse-pointer (44px) touch targets and 320px toolbar stability checks
    {
      const touchContext = await browser.newContext({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      })
      await touchContext.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: { writeText: () => Promise.resolve() },
        })
      })
      const touchPage = await newPage(touchContext)
      collectBrowserErrors(touchPage, errors)

      for (const route of ['/projects', '/resume']) {
        await touchPage.goto(`${baseURL}${route}`, { waitUntil: 'networkidle' })
        const linkHeights = await touchPage.locator('footer ul a').evaluateAll((els) =>
          els.map((el) => ({ text: el.textContent?.trim(), height: el.getBoundingClientRect().height })),
        )
        assert.ok(linkHeights.length >= 5, `${route}: expected footer social links`)
        for (const item of linkHeights) {
          assert.ok(
            item.height >= 44,
            `${route} coarse-pointer footer link "${item.text}" height ${item.height}px must be >= 44px`,
          )
        }
      }

      await touchPage.goto(`${baseURL}/blogs/codex-remote-guide`, { waitUntil: 'networkidle' })
      const firstBlock = touchPage.locator('main div:has(> pre)').first()
      const toolbarMetrics = await firstBlock.locator('button').evaluateAll((els) =>
        els.map((el) => {
          const rect = el.getBoundingClientRect()
          return { text: el.textContent?.trim(), width: rect.width, height: rect.height }
        }),
      )
      assert.equal(toolbarMetrics.length, 2, 'CodeBlock has Wrap and Copy buttons')
      for (const btn of toolbarMetrics) {
        assert.ok(btn.height >= 44 && btn.width >= 44, `coarse-pointer CodeBlock button "${btn.text}" must be >= 44x44px (${JSON.stringify(btn)})`)
      }

      const lightboxTrigger = touchPage.locator('article figure button').first()
      await lightboxTrigger.scrollIntoViewIfNeeded()
      await lightboxTrigger.click()
      const openDialog = touchPage.locator('article figure dialog[open]').first()
      await expect(openDialog).toBeVisible()
      const lightboxButtons = await openDialog.locator('button').evaluateAll((els) =>
        els.map((el) => {
          const rect = el.getBoundingClientRect()
          return { text: el.textContent?.trim(), width: rect.width, height: rect.height }
        }),
      )
      assert.equal(lightboxButtons.length, 2, 'BlogImageLightbox has Zoom and Close buttons')
      for (const btn of lightboxButtons) {
        assert.ok(btn.height >= 44 && btn.width >= 44, `coarse-pointer Lightbox button "${btn.text}" must be >= 44x44px (${JSON.stringify(btn)})`)
      }
      await touchPage.keyboard.press('Escape')
      await expect(openDialog).toHaveCount(0)

      // 320px narrow mobile toolbar stability in EN and ZH
      await touchPage.setViewportSize({ width: 320, height: 568 })
      for (const lang of ['en', 'zh']) {
        if (lang === 'zh') {
          await languageControls(touchPage).zh.click()
        } else {
          await languageControls(touchPage).en.click()
        }
        const block = touchPage.locator('main div:has(> pre)').first()
        const langSpan = block.locator('> div > span').first()
        const wrapBtn = block.locator('button[aria-pressed]')
        const copyBtn = block.locator('button[data-copy-status]')
        await expect(copyBtn).toHaveAttribute('data-copy-status', 'idle')

        const beforeCopy = await block.evaluate((el) => {
          const span = el.querySelector(':scope > div > span')
          const wrap = el.querySelector('button[aria-pressed]')
          const copy = el.querySelector('button[data-copy-status]')
          const wrapRect = wrap.getBoundingClientRect()
          const copyRect = copy.getBoundingClientRect()
          return {
            labelWidth: span.getBoundingClientRect().width,
            labelScrollWidth: span.scrollWidth,
            wrapX: wrapRect.x,
            wrapWidth: wrapRect.width,
            copyX: copyRect.x,
            copyWidth: copyRect.width,
          }
        })
        assert.ok(
          beforeCopy.wrapWidth <= beforeCopy.copyWidth,
          `320px ${lang}: Wrap button width (${beforeCopy.wrapWidth}px) must be <= Copy button width (${beforeCopy.copyWidth}px)`,
        )

        await copyBtn.click()
        await expect(copyBtn).toHaveAttribute('data-copy-status', 'copied')
        const afterCopy = await block.evaluate((el) => {
          const span = el.querySelector(':scope > div > span')
          const wrap = el.querySelector('button[aria-pressed]')
          return {
            labelWidth: span.getBoundingClientRect().width,
            wrapX: wrap.getBoundingClientRect().x,
          }
        })
        assert.ok(
          Math.abs(afterCopy.labelWidth - beforeCopy.labelWidth) < 0.5,
          `320px ${lang}: powershell label width must not shrink on Copy (before=${beforeCopy.labelWidth}, after=${afterCopy.labelWidth})`,
        )
        assert.ok(
          afterCopy.labelWidth + 1 >= beforeCopy.labelScrollWidth,
          `320px ${lang}: powershell label must not truncate on Copy (width=${afterCopy.labelWidth}, scrollWidth=${beforeCopy.labelScrollWidth})`,
        )
        assert.ok(
          Math.abs(afterCopy.wrapX - beforeCopy.wrapX) < 0.5,
          `320px ${lang}: Wrap button must stay stationary on Copy (before=${beforeCopy.wrapX}, after=${afterCopy.wrapX})`,
        )

        // Toggle Wrap and verify it stays stationary
        await wrapBtn.click()
        await expect(wrapBtn).toHaveAttribute('aria-pressed', 'true')
        const afterWrap = await wrapBtn.evaluate((el) => el.getBoundingClientRect().x)
        assert.ok(
          Math.abs(afterWrap - beforeCopy.wrapX) < 0.5,
          `320px ${lang}: Wrap button must stay stationary on Wrap toggle (before=${beforeCopy.wrapX}, after=${afterWrap})`,
        )
        await wrapBtn.click()
        await expect(wrapBtn).toHaveAttribute('aria-pressed', 'false')
        await expect(copyBtn).toHaveAttribute('data-copy-status', 'idle')
      }
      await touchContext.close()

      // 320px narrow-touch copy-failure layout stability in EN and ZH
      const touchFailContext = await browser.newContext({
        viewport: { width: 320, height: 568 },
        hasTouch: true,
        isMobile: true,
      })
      await touchFailContext.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: {
            writeText: () => Promise.reject(new DOMException('Clipboard access denied', 'NotAllowedError')),
          },
        })
        document.execCommand = () => false
      })
      const touchFailPage = await newPage(touchFailContext)
      collectBrowserErrors(touchFailPage, errors)
      await touchFailPage.goto(`${baseURL}/blogs/codex-remote-guide`, { waitUntil: 'networkidle' })
      for (const lang of ['en', 'zh']) {
        if (lang === 'zh') {
          await languageControls(touchFailPage).zh.click()
        } else {
          await languageControls(touchFailPage).en.click()
        }
        const block = touchFailPage.locator('main div:has(> pre)').first()
        const copyBtn = block.locator('button[data-copy-status]')
        const statusRegion = block.locator('[role="status"]')
        await expect(copyBtn).toHaveAttribute('data-copy-status', 'idle')

        const beforeError = await block.evaluate((el) => {
          const span = el.querySelector(':scope > div > span')
          const wrap = el.querySelector('button[aria-pressed]')
          const copy = el.querySelector('button[data-copy-status]')
          const copyRect = copy.getBoundingClientRect()
          return {
            labelWidth: span.getBoundingClientRect().width,
            labelScrollWidth: span.scrollWidth,
            wrapX: wrap.getBoundingClientRect().x,
            copyWidth: copyRect.width,
            copyHeight: copyRect.height,
          }
        })

        await copyBtn.click()
        await expect(copyBtn).toHaveAttribute('data-copy-status', 'error')
        await assertCopyButtonLabelInName(copyBtn, lang === 'en' ? 'Failed' : '失败', `320px ${lang} error`)
        await expect(statusRegion).toHaveText(
          lang === 'en' ? 'Failed to copy code to clipboard' : '复制代码失败',
        )

        const afterError = await block.evaluate((el) => {
          const span = el.querySelector(':scope > div > span')
          const wrap = el.querySelector('button[aria-pressed]')
          const copy = el.querySelector('button[data-copy-status]')
          const copyRect = copy.getBoundingClientRect()
          return {
            labelWidth: span.getBoundingClientRect().width,
            wrapX: wrap.getBoundingClientRect().x,
            copyWidth: copyRect.width,
            copyHeight: copyRect.height,
          }
        })

        assert.ok(
          Math.abs(afterError.copyWidth - beforeError.copyWidth) < 0.5,
          `320px ${lang}: Copy button width must stay stable on Copy failure (before=${beforeError.copyWidth}, after=${afterError.copyWidth})`,
        )
        assert.ok(
          afterError.copyHeight >= 44 && afterError.copyWidth >= 44,
          `320px ${lang}: Copy button must stay >= 44x44px on Copy failure (${JSON.stringify(afterError)})`,
        )
        assert.ok(
          Math.abs(afterError.labelWidth - beforeError.labelWidth) < 0.5,
          `320px ${lang}: powershell label width must not shrink on Copy failure (before=${beforeError.labelWidth}, after=${afterError.labelWidth})`,
        )
        assert.ok(
          afterError.labelWidth + 1 >= beforeError.labelScrollWidth,
          `320px ${lang}: powershell label must not truncate on Copy failure (width=${afterError.labelWidth}, scrollWidth=${beforeError.labelScrollWidth})`,
        )
        assert.ok(
          Math.abs(afterError.wrapX - beforeError.wrapX) < 0.5,
          `320px ${lang}: Wrap button must stay stationary on Copy failure (before=${beforeError.wrapX}, after=${afterError.wrapX})`,
        )
        await expect(copyBtn).toHaveAttribute('data-copy-status', 'idle')
      }
      await touchFailContext.close()

      // Desktop 1280x800 fine-pointer compact target verification
      const desktopContext = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        hasTouch: false,
      })
      const desktopPage = await newPage(desktopContext)
      collectBrowserErrors(desktopPage, errors)
      await desktopPage.goto(`${baseURL}/projects`, { waitUntil: 'networkidle' })
      const desktopFooterHeights = await desktopPage.locator('footer ul a').evaluateAll((els) =>
        els.map((el) => el.getBoundingClientRect().height),
      )
      for (const h of desktopFooterHeights) {
        assert.ok(Math.abs(h - 36) < 1, `desktop pointer:fine footer link height ${h}px must be 36px`)
      }
      await desktopPage.goto(`${baseURL}/blogs/codex-remote-guide`, { waitUntil: 'networkidle' })
      const desktopCodeBtnHeights = await desktopPage.locator('main div:has(> pre)').first().locator('button').evaluateAll((els) =>
        els.map((el) => el.getBoundingClientRect().height),
      )
      for (const h of desktopCodeBtnHeights) {
        assert.ok(h >= 24 && h <= 36, `desktop pointer:fine CodeBlock button height ${h}px must stay compact (24-36px)`)
      }
      await desktopPage.locator('article figure button').first().click()
      const desktopDialog = desktopPage.locator('article figure dialog[open]').first()
      await expect(desktopDialog).toBeVisible()
      const desktopLightboxHeights = await desktopDialog.locator('button').evaluateAll((els) =>
        els.map((el) => el.getBoundingClientRect().height),
      )
      for (const h of desktopLightboxHeights) {
        assert.ok(h >= 24 && h <= 36, `desktop pointer:fine Lightbox button height ${h}px must stay compact (24-36px)`)
      }
      await desktopContext.close()
      pass('coarse-pointer targets measure >= 44px on Footer, CodeBlock, and Lightbox, 320px toolbar stays stable in EN and ZH, and desktop pointer:fine controls remain compact')
    }

    async function assertKeyboardFocusOutline(targetPage, locator, label) {
      await targetPage.keyboard.press('Tab')
      await locator.focus()
      const style = await locator.evaluate((element) => {
        const computed = getComputedStyle(element)
        return {
          focusVisible: element.matches(':focus-visible'),
          outlineStyle: computed.outlineStyle,
          outlineWidth: computed.outlineWidth,
          outlineOffset: computed.outlineOffset,
          outlineColor: computed.outlineColor,
        }
      })
      assert.equal(style.focusVisible, true, `${label}: matches :focus-visible on keyboard focus`)
      assert.equal(style.outlineStyle, 'solid', `${label}: solid focus outline`)
      assert.equal(style.outlineWidth, '2px', `${label}: 2px focus outline`)
      assert.equal(style.outlineOffset, '3px', `${label}: 3px outline offset`)
      return style
    }

    async function assertPillFocusOutline(targetPage, buttonLocator, ringLocator, label, { forcedColors = false } = {}) {
      await targetPage.keyboard.press('Tab')
      await buttonLocator.focus()
      const metrics = await buttonLocator.evaluate((button, { forced }) => {
        const ring = button.querySelector(':scope > span')
        const header = button.closest('header')
        const btnStyle = getComputedStyle(button)
        const ringStyle = ring ? getComputedStyle(ring) : null
        const btnRect = button.getBoundingClientRect()
        const ringRect = ring ? ring.getBoundingClientRect() : null
        const headerRect = header ? header.getBoundingClientRect() : null
        let highlightColor = null
        if (forced) {
          const probe = document.createElement('span')
          probe.style.outline = '2px solid Highlight'
          document.body.appendChild(probe)
          highlightColor = getComputedStyle(probe).outlineColor
          probe.remove()
        }
        return {
          focusVisible: button.matches(':focus-visible'),
          btnOutlineStyle: btnStyle.outlineStyle,
          btnHeight: btnRect.height,
          btnWidth: btnRect.width,
          ringOutlineStyle: ringStyle ? ringStyle.outlineStyle : null,
          ringOutlineWidth: ringStyle ? ringStyle.outlineWidth : null,
          ringOutlineOffset: ringStyle ? ringStyle.outlineOffset : null,
          ringOutlineColor: ringStyle ? ringStyle.outlineColor : null,
          ringBorderRadius: ringStyle ? ringStyle.borderRadius : null,
          ringHeight: ringRect ? ringRect.height : null,
          ringTop: ringRect ? ringRect.top : null,
          ringBottom: ringRect ? ringRect.bottom : null,
          headerTop: headerRect ? headerRect.top : null,
          headerBottom: headerRect ? headerRect.bottom : null,
          highlightColor,
        }
      }, { forced: forcedColors })
      const innerCount = await ringLocator.count()
      assert.equal(innerCount, 1, `${label}: expected inner 28px pill ring element`)
      assert.equal(metrics.focusVisible, true, `${label}: button matches :focus-visible on keyboard focus`)
      assert.equal(metrics.btnOutlineStyle, 'none', `${label}: outer 44px button suppresses focus outline`)
      assert.ok(metrics.btnHeight >= 44, `${label}: button preserves >= 44px height (got ${metrics.btnHeight})`)
      assert.ok(metrics.btnWidth >= 44, `${label}: button preserves >= 44px width (got ${metrics.btnWidth})`)
      assert.equal(metrics.ringOutlineStyle, 'solid', `${label}: inner pill renders solid focus outline`)
      assert.equal(metrics.ringOutlineWidth, '2px', `${label}: inner pill renders 2px focus outline`)
      assert.equal(metrics.ringOutlineOffset, '2px', `${label}: inner pill renders 2px outline offset`)
      assert.ok(Math.abs(metrics.ringHeight - 28) <= 1, `${label}: inner pill ring height matches 28px track (got ${metrics.ringHeight})`)
      assert.ok(
        metrics.ringTop - 4 >= metrics.headerTop && metrics.ringBottom + 4 <= metrics.headerBottom,
        `${label}: pill focus ring (${metrics.ringTop - 4}..${metrics.ringBottom + 4}) stays clear of header border (${metrics.headerTop}..${metrics.headerBottom})`,
      )
      if (forcedColors) {
        assert.equal(metrics.ringOutlineColor, metrics.highlightColor, `${label}: forced-colors outline uses system Highlight color`)
      }
      return metrics
    }

    async function assertCodeBlockFocusOutline(targetPage, label) {
      await targetPage.goto(`${baseURL}/blogs/codex-remote-guide`, { waitUntil: 'networkidle' })
      const pre = targetPage.locator('main pre[tabindex="0"]').first()
      await pre.scrollIntoViewIfNeeded()
      const copyButton = pre.locator('xpath=..').locator('button').last()
      await copyButton.focus()
      await targetPage.keyboard.press('Tab')

      const metrics = await pre.evaluate((element) => {
        const wrapper = element.parentElement
        const header = wrapper ? wrapper.firstElementChild : null
        const computed = getComputedStyle(element)
        const wrapperComputed = wrapper ? getComputedStyle(wrapper) : null
        const preRect = element.getBoundingClientRect()
        const wrapperRect = wrapper ? wrapper.getBoundingClientRect() : null
        const headerRect = header ? header.getBoundingClientRect() : null
        const outlineWidth = parseFloat(computed.outlineWidth) || 0
        const outlineOffset = parseFloat(computed.outlineOffset) || 0
        const outerExpand = outlineOffset + outlineWidth
        const borderTop = wrapperComputed ? parseFloat(wrapperComputed.borderTopWidth) || 0 : 0
        const borderRight = wrapperComputed ? parseFloat(wrapperComputed.borderRightWidth) || 0 : 0
        const borderBottom = wrapperComputed ? parseFloat(wrapperComputed.borderBottomWidth) || 0 : 0
        const borderLeft = wrapperComputed ? parseFloat(wrapperComputed.borderLeftWidth) || 0 : 0
        return {
          isActive: document.activeElement === element,
          focusVisible: element.matches(':focus-visible'),
          outlineStyle: computed.outlineStyle,
          outlineWidth: computed.outlineWidth,
          outlineOffset: computed.outlineOffset,
          outlineBox: {
            top: preRect.top - outerExpand,
            right: preRect.right + outerExpand,
            bottom: preRect.bottom + outerExpand,
            left: preRect.left - outerExpand,
          },
          clipBox: wrapperRect
            ? {
                top: wrapperRect.top + borderTop,
                right: wrapperRect.right - borderRight,
                bottom: wrapperRect.bottom - borderBottom,
                left: wrapperRect.left + borderLeft,
              }
            : null,
          headerBottom: headerRect ? headerRect.bottom : null,
        }
      })

      assert.equal(metrics.isActive, true, `${label}: Tab from copy button focuses code block pre`)
      assert.equal(metrics.focusVisible, true, `${label}: matches :focus-visible on keyboard Tab`)
      assert.equal(metrics.outlineStyle, 'solid', `${label}: solid focus outline`)
      assert.equal(metrics.outlineWidth, '2px', `${label}: 2px focus outline`)
      assert.equal(metrics.outlineOffset, '-2px', `${label}: -2px inset outline offset`)
      assert.ok(metrics.clipBox, `${label}: parent wrapper clip box exists`)
      assert.ok(metrics.headerBottom !== null, `${label}: header bar exists`)
      const tolerance = 0.5
      assert.ok(
        metrics.outlineBox.top >= metrics.clipBox.top - tolerance,
        `${label}: top outline edge (${metrics.outlineBox.top}) stays inside wrapper clip top (${metrics.clipBox.top})`,
      )
      assert.ok(
        metrics.outlineBox.right <= metrics.clipBox.right + tolerance,
        `${label}: right outline edge (${metrics.outlineBox.right}) stays inside wrapper clip right (${metrics.clipBox.right})`,
      )
      assert.ok(
        metrics.outlineBox.bottom <= metrics.clipBox.bottom + tolerance,
        `${label}: bottom outline edge (${metrics.outlineBox.bottom}) stays inside wrapper clip bottom (${metrics.clipBox.bottom})`,
      )
      assert.ok(
        metrics.outlineBox.left >= metrics.clipBox.left - tolerance,
        `${label}: left outline edge (${metrics.outlineBox.left}) stays inside wrapper clip left (${metrics.clipBox.left})`,
      )
      assert.ok(
        metrics.outlineBox.top >= metrics.headerBottom - tolerance,
        `${label}: top outline edge (${metrics.outlineBox.top}) does not overlap header bar bottom (${metrics.headerBottom})`,
      )
      return metrics
    }

    for (const colorScheme of ['light', 'dark']) {
      const focusContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme })
      const focusPage = await newPage(focusContext)
      collectBrowserErrors(focusPage, errors)
      await focusPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
      const themeBtn = focusPage.getByRole('button', { name: /Dark theme|深色主题/ })
      const focusLang = languageControls(focusPage)
      // Pointer click on an unfocused button should not activate :focus-visible
      await focusLang.zh.click()
      await expect(focusLang.zh).toHaveAttribute('aria-pressed', 'true')
      const langAfterClick = await focusLang.zh.evaluate((el) => {
        const inner = el.querySelector(':scope > span')
        return {
          focusVisible: el.matches(':focus-visible'),
          outlineStyle: getComputedStyle(el).outlineStyle,
          innerOutlineStyle: inner ? getComputedStyle(inner).outlineStyle : null,
        }
      })
      assert.equal(langAfterClick.focusVisible, false, `${colorScheme} LanguageSwitcher: pointer click does not trigger :focus-visible`)
      assert.equal(langAfterClick.outlineStyle, 'none', `${colorScheme} LanguageSwitcher: no outline on pointer click`)
      assert.equal(langAfterClick.innerOutlineStyle, 'none', `${colorScheme} LanguageSwitcher: no inner pill outline on pointer click`)
      await assertPillFocusOutline(focusPage, themeBtn, themeBtn.locator('> span').first(), `${colorScheme} ThemeToggle`)
      await assertPillFocusOutline(focusPage, focusLang.en, focusLang.en.locator('> span').first(), `${colorScheme} LanguageSwitcher EN`)
      await assertPillFocusOutline(focusPage, focusLang.zh, focusLang.zh.locator('> span').first(), `${colorScheme} LanguageSwitcher ZH`)

      await focusPage.goto(`${baseURL}/blogs/codex-remote-guide`, { waitUntil: 'networkidle' })
      await assertKeyboardFocusOutline(focusPage, focusPage.locator('main a[href="/blogs"]').first(), `${colorScheme} blog back link`)

      await focusPage.goto(`${baseURL}/resume`, { waitUntil: 'networkidle' })
      await assertKeyboardFocusOutline(focusPage, focusPage.locator('main a[download]'), `${colorScheme} Button`)

      await assertCodeBlockFocusOutline(focusPage, `${colorScheme} CodeBlock pre`)
      await focusContext.close()
    }
    pass('Buttons and blog links use 2px solid 3px-offset .focus-ring, language and theme pills delegate 2px solid 2px-offset focus rings to their 28px tracks/segments, and CodeBlock pre uses unclipped 2px inset outline in light and dark modes')

    async function measureLinkUnderlineContrast(locator) {
      return locator.evaluate((el) => {
        function parseRgba(cssColor) {
          const match = cssColor.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/)
          if (!match) return null
          return [Number(match[1]), Number(match[2]), Number(match[3]), match[4] === undefined ? 1 : Number(match[4])]
        }
        function blendOver(fg, bg) {
          const a = fg[3]
          return [
            fg[0] * a + bg[0] * (1 - a),
            fg[1] * a + bg[1] * (1 - a),
            fg[2] * a + bg[2] * (1 - a),
          ]
        }
        function relativeLuminance([r, g, b]) {
          const toLin = (v) => {
            const c = v / 255
            return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
          }
          return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b)
        }
        const chain = []
        for (let cur = el; cur; cur = cur.parentElement) {
          chain.push(cur)
        }
        chain.reverse()
        let bg = [255, 255, 255]
        for (const node of chain) {
          const rgba = parseRgba(getComputedStyle(node).backgroundColor)
          if (rgba && rgba[3] > 0) {
            bg = blendOver(rgba, bg)
          }
        }
        const computed = getComputedStyle(el)
        const decRgba = parseRgba(computed.textDecorationColor)
        const dec = decRgba ? blendOver(decRgba, bg) : [0, 0, 0]
        const l1 = relativeLuminance(dec)
        const l2 = relativeLuminance(bg)
        const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
        return {
          text: (el.textContent || '').trim(),
          decorationLine: computed.textDecorationLine,
          decorationColor: computed.textDecorationColor,
          compositedBg: bg.map((v) => Math.round(v * 10) / 10),
          ratio: Math.round(ratio * 100) / 100,
        }
      })
    }

    for (const colorScheme of ['light', 'dark']) {
      const linkContrastContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme })
      const linkContrastPage = await newPage(linkContrastContext)
      collectBrowserErrors(linkContrastPage, errors)

      for (const { route, minLinks } of [
        { route: '/', minLinks: 2 },
        { route: '/publications', minLinks: 3 },
      ]) {
        await linkContrastPage.goto(`${baseURL}${route}`, { waitUntil: 'networkidle' })
        await expect(linkContrastPage.locator('html')).toHaveClass(colorScheme === 'dark' ? /dark/ : /^(?!.*\bdark\b).*$/)
        const links = linkContrastPage.locator('a.interactive-link')
        const count = await links.count()
        assert.ok(count >= minLinks, `${colorScheme} ${route}: expected at least ${minLinks} a.interactive-link elements, found ${count}`)

        for (let i = 0; i < count; i += 1) {
          const link = links.nth(i)
          const resting = await measureLinkUnderlineContrast(link)
          assert.ok(
            resting.decorationLine.includes('underline'),
            `${colorScheme} ${route} link #${i} (${resting.text}): expected underline, got ${resting.decorationLine}`,
          )
          assert.ok(
            resting.ratio >= 3.0,
            `${colorScheme} ${route} link #${i} (${resting.text}): resting underline contrast ${resting.ratio}:1 must be >= 3.0:1 (${JSON.stringify(resting)})`,
          )
        }

        const firstLink = links.first()
        const resting = await measureLinkUnderlineContrast(firstLink)
        await firstLink.hover()
        await firstLink.evaluate((el) => Promise.allSettled(el.getAnimations().map((animation) => animation.finished)))
        const hovered = await measureLinkUnderlineContrast(firstLink)
        assert.notEqual(
          hovered.decorationColor,
          resting.decorationColor,
          `${colorScheme} ${route}: hover underline color must differ from resting (${hovered.decorationColor})`,
        )
        assert.ok(
          hovered.ratio >= 7.0,
          `${colorScheme} ${route}: hover underline contrast ${hovered.ratio}:1 must be >= 7.0:1 (${JSON.stringify(hovered)})`,
        )

        await linkContrastPage.mouse.move(0, 0)
        await firstLink.evaluate((el) => Promise.allSettled(el.getAnimations().map((animation) => animation.finished)))
        await assertKeyboardFocusOutline(linkContrastPage, firstLink, `${colorScheme} ${route} a.interactive-link`)
        await firstLink.evaluate((el) => Promise.allSettled(el.getAnimations().map((animation) => animation.finished)))
        const focused = await measureLinkUnderlineContrast(firstLink)
        assert.notEqual(
          focused.decorationColor,
          resting.decorationColor,
          `${colorScheme} ${route}: focus-visible underline color must differ from resting (${focused.decorationColor})`,
        )
        assert.ok(
          focused.ratio >= 7.0,
          `${colorScheme} ${route}: focus-visible underline contrast ${focused.ratio}:1 must be >= 7.0:1 (${JSON.stringify(focused)})`,
        )
      }

      await linkContrastContext.close()
    }
    pass('inline .interactive-link underlines meet >= 3:1 resting contrast and strengthen on hover and keyboard focus in light and dark modes')

    function computeForcedColorsContrast(fgCss, bgCss, canvasCss) {
      const canvasRgba = (canvasCss && parseRgba(canvasCss)) || [255, 255, 255, 1]
      const base = [canvasRgba[0], canvasRgba[1], canvasRgba[2]]
      const bgRgba = bgCss ? parseRgba(bgCss) : null
      const bg = bgRgba && bgRgba[3] > 0 ? blendOver(bgRgba, base) : base
      const fgRgba = fgCss ? parseRgba(fgCss) : null
      assert.ok(fgRgba, `failed to parse foreground color: ${fgCss}`)
      const fg = blendOver(fgRgba, bg)
      return contrastRatio(fg, bg)
    }

    async function assertDesktopActiveNavIndicator(page, routePath, colorScheme) {
      const activeNavAfter = await page.locator('header .nav-link[aria-current="page"]').evaluate((el) => {
        const after = getComputedStyle(el, '::after')
        return {
          borderBottomWidth: after.borderBottomWidth,
          borderBottomStyle: after.borderBottomStyle,
          borderBottomColor: after.borderBottomColor,
          transform: after.transform,
        }
      })
      assert.equal(activeNavAfter.borderBottomWidth, '2px', `forced-colors ${colorScheme} ${routePath}: active desktop nav ::after has 2px border-bottom`)
      assert.equal(activeNavAfter.borderBottomStyle, 'solid', `forced-colors ${colorScheme} ${routePath}: active desktop nav ::after has solid border-bottom`)
      assert.notEqual(activeNavAfter.borderBottomColor, 'rgba(0, 0, 0, 0)', `forced-colors ${colorScheme} ${routePath}: active desktop nav ::after border-bottom is visible`)
      assert.notEqual(activeNavAfter.transform, 'matrix(0, 0, 0, 1, 0, 0)', `forced-colors ${colorScheme} ${routePath}: active desktop nav ::after is not collapsed`)
    }

    for (const colorScheme of ['light', 'dark']) {
      const forcedColorsContext = await browser.newContext({
        viewport: { width: 1440, height: 1000 },
        forcedColors: 'active',
        colorScheme,
      })
      const forcedColorsPage = await newPage(forcedColorsContext)
      collectBrowserErrors(forcedColorsPage, errors)

      await forcedColorsPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
      await assertDesktopActiveNavIndicator(forcedColorsPage, '/', colorScheme)

      const pageCanvasBg = await forcedColorsPage.evaluate(() => getComputedStyle(document.body).backgroundColor)

      const forcedThemeBtn = forcedColorsPage.getByRole('button', { name: /Dark theme|深色主题/ })
      const forcedThemeThumb = await forcedThemeBtn.locator('> span > span').evaluate((el) => {
        const computed = getComputedStyle(el)
        return {
          borderTopWidth: computed.borderTopWidth,
          borderTopStyle: computed.borderTopStyle,
          borderTopColor: computed.borderTopColor,
          backgroundColor: computed.backgroundColor,
          color: computed.color,
        }
      })
      assert.equal(forcedThemeThumb.borderTopWidth, '1px', `forced-colors ${colorScheme} ThemeToggle: SWITCH_THUMB has 1px border`)
      assert.equal(forcedThemeThumb.borderTopStyle, 'solid', `forced-colors ${colorScheme} ThemeToggle: SWITCH_THUMB has solid border`)
      const themeThumbContrast = computeForcedColorsContrast(forcedThemeThumb.color, forcedThemeThumb.backgroundColor, pageCanvasBg)
      assert.ok(
        themeThumbContrast >= 4.5,
        `forced-colors ${colorScheme} ThemeToggle: icon foreground (${forcedThemeThumb.color}) must contrast >= 4.5:1 against thumb background (${forcedThemeThumb.backgroundColor}), got ${themeThumbContrast.toFixed(2)}:1`,
      )

      const forcedLang = languageControls(forcedColorsPage)
      const langThumbLocator = forcedColorsPage
        .locator('[role="group"][aria-label="Language"], [role="group"][aria-label="语言"]')
        .locator('> span > span > span')

      async function assertLanguageSwitcherReadable(expectedActive, label) {
        const thumb = await langThumbLocator.evaluate((el) => {
          const computed = getComputedStyle(el)
          return {
            borderTopWidth: computed.borderTopWidth,
            borderTopStyle: computed.borderTopStyle,
            borderTopColor: computed.borderTopColor,
            backgroundColor: computed.backgroundColor,
            transform: computed.transform,
          }
        })
        assert.equal(thumb.borderTopWidth, '2px', `forced-colors ${colorScheme} LanguageSwitcher (${label}): thumb has 2px selection border`)
        assert.equal(thumb.borderTopStyle, 'solid', `forced-colors ${colorScheme} LanguageSwitcher (${label}): thumb has solid selection border`)
        assert.notEqual(thumb.borderTopColor, 'rgba(0, 0, 0, 0)', `forced-colors ${colorScheme} LanguageSwitcher (${label}): thumb border is visible`)

        const [enStyle, zhStyle] = await Promise.all([
          forcedLang.en.evaluate((el) => ({ pressed: el.getAttribute('aria-pressed'), color: getComputedStyle(el).color })),
          forcedLang.zh.evaluate((el) => ({ pressed: el.getAttribute('aria-pressed'), color: getComputedStyle(el).color })),
        ])
        const activeStyle = expectedActive === 'en' ? enStyle : zhStyle
        const inactiveStyle = expectedActive === 'en' ? zhStyle : enStyle
        assert.equal(activeStyle.pressed, 'true', `forced-colors ${colorScheme} LanguageSwitcher (${label}): ${expectedActive} is active`)
        assert.equal(inactiveStyle.pressed, 'false', `forced-colors ${colorScheme} LanguageSwitcher (${label}): inactive button is not pressed`)

        const activeContrast = computeForcedColorsContrast(activeStyle.color, thumb.backgroundColor, pageCanvasBg)
        assert.ok(
          activeContrast >= 4.5,
          `forced-colors ${colorScheme} LanguageSwitcher (${label}): active label (${activeStyle.color}) must contrast >= 4.5:1 against thumb surface (${thumb.backgroundColor}), got ${activeContrast.toFixed(2)}:1`,
        )
        const inactiveContrast = computeForcedColorsContrast(inactiveStyle.color, pageCanvasBg, pageCanvasBg)
        assert.ok(
          inactiveContrast >= 4.5,
          `forced-colors ${colorScheme} LanguageSwitcher (${label}): inactive label (${inactiveStyle.color}) must contrast >= 4.5:1 against canvas (${pageCanvasBg}), got ${inactiveContrast.toFixed(2)}:1`,
        )
        return thumb.transform
      }

      const enTransform = await assertLanguageSwitcherReadable('en', 'EN active')
      await forcedLang.zh.click()
      await expect(forcedLang.zh).toHaveAttribute('aria-pressed', 'true')
      const zhTransform = await assertLanguageSwitcherReadable('zh', 'ZH active')
      assert.notEqual(zhTransform, enTransform, `forced-colors ${colorScheme} LanguageSwitcher: selection thumb translates when switching language`)
      await forcedLang.en.click()
      await expect(forcedLang.en).toHaveAttribute('aria-pressed', 'true')

      await assertPillFocusOutline(forcedColorsPage, forcedThemeBtn, forcedThemeBtn.locator('> span').first(), `forced-colors ${colorScheme} ThemeToggle`, { forcedColors: true })
      await assertPillFocusOutline(forcedColorsPage, forcedLang.en, forcedLang.en.locator('> span').first(), `forced-colors ${colorScheme} LanguageSwitcher EN`, { forcedColors: true })
      await assertPillFocusOutline(forcedColorsPage, forcedLang.zh, forcedLang.zh.locator('> span').first(), `forced-colors ${colorScheme} LanguageSwitcher ZH`, { forcedColors: true })

      await forcedColorsPage.goto(`${baseURL}/blogs`, { waitUntil: 'networkidle' })
      await assertDesktopActiveNavIndicator(forcedColorsPage, '/blogs', colorScheme)
      await assertKeyboardFocusOutline(forcedColorsPage, forcedColorsPage.locator('#blogs-results a').first(), `forced-colors ${colorScheme} blog entry link`)

      await forcedColorsPage.goto(`${baseURL}/resume`, { waitUntil: 'networkidle' })
      await assertDesktopActiveNavIndicator(forcedColorsPage, '/resume', colorScheme)
      await assertKeyboardFocusOutline(forcedColorsPage, forcedColorsPage.locator('main a[download]'), `forced-colors ${colorScheme} Button`)
      await assertCodeBlockFocusOutline(forcedColorsPage, `forced-colors ${colorScheme} CodeBlock pre`)
      await forcedColorsContext.close()

      const mobileForcedContext = await browser.newContext({
        viewport: { width: 390, height: 844 },
        forcedColors: 'active',
        colorScheme,
      })
      const mobileForcedPage = await newPage(mobileForcedContext)
      collectBrowserErrors(mobileForcedPage, errors)
      await mobileForcedPage.goto(`${baseURL}/blogs`, { waitUntil: 'networkidle' })
      await mobileForcedPage.getByRole('button', { name: /Open menu|打开菜单/ }).click()
      await expect(mobileForcedPage.locator('#mobile-navigation')).toHaveAttribute('data-state', 'open')
      const mobileCanvasBg = await mobileForcedPage.evaluate(() => getComputedStyle(document.body).backgroundColor)
      const mobileActiveStyle = await mobileForcedPage.locator('#mobile-navigation a[aria-current="page"]').evaluate((el) => {
        const computed = getComputedStyle(el)
        const before = getComputedStyle(el, '::before')
        return {
          borderTopWidth: computed.borderTopWidth,
          borderTopStyle: computed.borderTopStyle,
          borderTopColor: computed.borderTopColor,
          backgroundColor: computed.backgroundColor,
          color: computed.color,
          cueBorderLeftWidth: before.borderLeftWidth,
          cueBorderLeftStyle: before.borderLeftStyle,
          cueBorderLeftColor: before.borderLeftColor,
        }
      })
      const mobileInactiveStyle = await mobileForcedPage.locator('#mobile-navigation a:not([aria-current="page"])').first().evaluate((el) => {
        const computed = getComputedStyle(el)
        return {
          borderTopWidth: computed.borderTopWidth,
          borderTopStyle: computed.borderTopStyle,
          borderTopColor: computed.borderTopColor,
          backgroundColor: computed.backgroundColor,
          color: computed.color,
        }
      })
      assert.equal(mobileActiveStyle.borderTopWidth, '2px', `forced-colors ${colorScheme} mobile nav: active link has 2px border`)
      assert.equal(mobileActiveStyle.borderTopStyle, 'solid', `forced-colors ${colorScheme} mobile nav: active link has solid border`)
      assert.notEqual(mobileActiveStyle.borderTopColor, mobileInactiveStyle.borderTopColor, `forced-colors ${colorScheme} mobile nav: active link border color differs from inactive link`)
      assert.equal(mobileActiveStyle.cueBorderLeftWidth, '2px', `forced-colors ${colorScheme} mobile nav: active cue has 2px left bar`)
      assert.equal(mobileActiveStyle.cueBorderLeftStyle, 'solid', `forced-colors ${colorScheme} mobile nav: active cue has solid left bar`)
      assert.equal(mobileActiveStyle.cueBorderLeftColor, mobileActiveStyle.borderTopColor, `forced-colors ${colorScheme} mobile nav: active cue maps to Highlight`)
      const mobileActiveContrast = computeForcedColorsContrast(mobileActiveStyle.color, mobileActiveStyle.backgroundColor, mobileCanvasBg)
      assert.ok(
        mobileActiveContrast >= 4.5,
        `forced-colors ${colorScheme} mobile nav: active link text (${mobileActiveStyle.color}) must contrast >= 4.5:1 against its background (${mobileActiveStyle.backgroundColor}), got ${mobileActiveContrast.toFixed(2)}:1`,
      )
      await mobileForcedContext.close()
    }
    pass('primitives and CodeBlock pre preserve visible unclipped CSS focus outline, active state indicators, and readable contrast in light and dark forced-colors modes')

    // Blog reading cues: build-time syntax highlighting contrast, scroll fade + wrap toggle, native dialog lightbox, deep-link navigation, and keyboard interactions
    for (const scenario of [
      { name: 'desktop light', viewport: { width: 1280, height: 800 }, colorScheme: 'light', forcedColors: 'none' },
      { name: 'desktop dark', viewport: { width: 1280, height: 800 }, colorScheme: 'dark', forcedColors: 'none' },
      { name: 'desktop forced-colors', viewport: { width: 1280, height: 800 }, colorScheme: 'dark', forcedColors: 'active' },
      { name: 'mobile 390px dark', viewport: { width: 390, height: 844 }, colorScheme: 'dark', forcedColors: 'none' },
    ]) {
      const { name: scenarioName, viewport, colorScheme, forcedColors } = scenario
      const blogCueContext = await browser.newContext({ viewport, colorScheme, forcedColors })
      const blogCuePage = await newPage(blogCueContext)
      collectBrowserErrors(blogCuePage, errors)
      await blogCuePage.addInitScript(() => {
        window.__copiedTexts = []
        const mockClipboard = {
          writeText: async (text) => {
            window.__copiedTexts.push(text)
          },
        }
        try {
          Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: mockClipboard,
          })
        } catch {
          // Ignore if non-configurable
        }
      })
      await blogCuePage.goto(`${baseURL}/blogs/codex-remote-guide`, { waitUntil: 'networkidle' })
      await expect(blogCuePage.locator('html')).toHaveClass(colorScheme === 'dark' ? /dark/ : /^(?!.*\bdark\b).*$/)

      // Verify zero horizontal overflow across desktop, forced-colors, and 390px narrow layouts
      const overflowCheck = await blogCuePage.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }))
      assert.ok(
        overflowCheck.scrollWidth <= overflowCheck.clientWidth,
        `${scenarioName}: expected no horizontal overflow (${overflowCheck.scrollWidth} <= ${overflowCheck.clientWidth})`,
      )

      if (forcedColors === 'none' && viewport.width >= 1280) {
        // Every code block has syntax tokens with distinct colors and >= 4.5:1 contrast
        const tokenCheck = await blogCuePage.evaluate(() => {
          const blocks = Array.from(document.querySelectorAll('article pre code'))
          const plainCodeColor = blocks[0] ? getComputedStyle(blocks[0]).color : null
          const samples = []
          for (const cls of ['tok-comment', 'tok-keyword', 'tok-flag', 'tok-string', 'tok-variable', 'tok-number']) {
            const el = document.querySelector(`article pre code .${cls}`)
            if (!el) continue
            const bgColors = []
            for (let cur = el; cur; cur = cur.parentElement) {
              bgColors.push(getComputedStyle(cur).backgroundColor)
            }
            bgColors.reverse()
            samples.push({ cls, fgColor: getComputedStyle(el).color, bgColors })
          }
          return {
            blockCount: blocks.length,
            highlightedBlockCount: blocks.filter((code) => code.querySelector('[class^="tok-"]')).length,
            plainCodeColor,
            samples,
          }
        })
        assert.ok(tokenCheck.blockCount >= 10, `${scenarioName}: expected >= 10 code blocks`)
        assert.equal(tokenCheck.highlightedBlockCount, tokenCheck.blockCount, `${scenarioName}: every fenced code block has syntax tokens`)
        assert.ok(tokenCheck.samples.length >= 5, `${scenarioName}: expected distinct syntax token classes`)
        const distinctTokenColors = new Set(tokenCheck.samples.map((s) => s.fgColor))
        assert.ok(
          distinctTokenColors.size >= 5,
          `${scenarioName}: expected >= 5 distinct syntax token colors, got ${JSON.stringify(Array.from(distinctTokenColors))}`,
        )
        for (const sample of tokenCheck.samples) {
          assert.notEqual(
            sample.fgColor,
            tokenCheck.plainCodeColor,
            `${scenarioName}: ${sample.cls} color must differ from plain code text color`,
          )
          const contrastInfo = computeCompositedContrast(sample.fgColor, sample.bgColors)
          assert.ok(
            contrastInfo.ratio >= 4.5,
            `${scenarioName}: ${sample.cls} contrast ${contrastInfo.ratio}:1 must be >= 4.5:1 (${JSON.stringify(contrastInfo)})`,
          )
        }
      }

      // Overflowing AGENTS.md block displays scroll fade that updates on scroll, clears on Wrap, and supports keyboard Copy
      const mdCard = blogCuePage.locator('main div:has(> pre)').last()
      const mdPre = mdCard.locator('> pre')
      const wrapButton = mdCard.locator('button[aria-pressed]')
      const copyButton = mdCard.locator('button').last()
      await mdPre.scrollIntoViewIfNeeded()
      await expect(mdPre).toHaveAttribute('data-scroll-fade', 'right')
      await mdPre.evaluate((el) => { el.scrollLeft = 100 })
      await expect(mdPre).toHaveAttribute('data-scroll-fade', 'both')
      await mdPre.evaluate((el) => { el.scrollLeft = el.scrollWidth })
      await expect(mdPre).toHaveAttribute('data-scroll-fade', 'left')

      const readToggleSnapshot = (locator) => locator.evaluate((el) => {
        const style = getComputedStyle(el)
        return {
          pressed: el.getAttribute('aria-pressed'),
          ariaLabel: el.getAttribute('aria-label'),
          visibleText: el.innerText.trim(),
          backgroundColor: style.backgroundColor,
          borderTopColor: style.borderTopColor,
          color: style.color,
        }
      })

      for (const locale of [
        { code: 'en', wrapVisible: 'Wrap', wrapName: 'Wrap md code lines', zoomName: 'Zoom' },
        { code: 'zh', wrapVisible: '换行', wrapName: '换行：md 代码', zoomName: '放大' },
      ]) {
        if (locale.code === 'zh') {
          await languageControls(blogCuePage).zh.click()
          await expect(languageControls(blogCuePage).zh).toHaveAttribute('aria-pressed', 'true')
        }

        await mdPre.scrollIntoViewIfNeeded()
        await expect(mdCard.getByRole('button', { name: locale.wrapName, exact: true })).toBeVisible()
        const wrapUnpressed = await readToggleSnapshot(wrapButton)
        assert.equal(wrapUnpressed.pressed, 'false', `${scenarioName} (${locale.code}): wrap starts unpressed`)
        assert.equal(wrapUnpressed.visibleText, locale.wrapVisible, `${scenarioName} (${locale.code}): wrap visible text`)
        assert.equal(wrapUnpressed.ariaLabel, locale.wrapName, `${scenarioName} (${locale.code}): wrap static aria-label`)
        assert.ok(
          wrapUnpressed.ariaLabel.startsWith(wrapUnpressed.visibleText),
          `${scenarioName} (${locale.code}): wrap aria-label must start with visible text`,
        )

        await wrapButton.focus()
        await blogCuePage.keyboard.press('Enter')
        await expect(wrapButton).toHaveAttribute('aria-pressed', 'true')
        await expect(mdPre).toHaveAttribute('data-wrapped', 'true')
        await expect(mdPre).toHaveAttribute('data-scroll-fade', 'none')
        await expect(mdCard.getByRole('button', { name: locale.wrapName, exact: true })).toBeVisible()
        const wrapPressed = await readToggleSnapshot(wrapButton)
        assert.equal(wrapPressed.visibleText, locale.wrapVisible, `${scenarioName} (${locale.code}): wrap visible text stays static when pressed`)
        assert.equal(wrapPressed.ariaLabel, locale.wrapName, `${scenarioName} (${locale.code}): wrap aria-label stays static when pressed`)
        assert.ok(
          wrapPressed.ariaLabel.startsWith(wrapPressed.visibleText),
          `${scenarioName} (${locale.code}): pressed wrap aria-label must start with visible text`,
        )
        await expect.poll(async () => {
          const current = await readToggleSnapshot(wrapButton)
          return (
            current.backgroundColor !== wrapUnpressed.backgroundColor ||
            current.borderTopColor !== wrapUnpressed.borderTopColor ||
            current.color !== wrapUnpressed.color
          )
        }, { message: `${scenarioName} (${locale.code}): wrap button must change visual styling when pressed` }).toBe(true)

        await blogCuePage.keyboard.press('Enter')
        await expect(wrapButton).toHaveAttribute('aria-pressed', 'false')
        await expect(mdPre).toHaveAttribute('data-wrapped', 'false')
        await expect(mdCard.getByRole('button', { name: locale.wrapName, exact: true })).toBeVisible()
      }
      await languageControls(blogCuePage).en.click()
      await expect(languageControls(blogCuePage).en).toHaveAttribute('aria-pressed', 'true')

      await copyButton.focus()
      await blogCuePage.keyboard.press('Enter')
      await expect(copyButton).toHaveAttribute('data-copy-status', 'copied')

      // Infographic lightbox opens via keyboard, locks scroll, blurs/darkens backdrop, toggles zoom via keyboard, closes on Escape & Close button with focus restore, shows alt + bilingual cue without floating badge, and dims in dark mode
      await expect(
        blogCuePage.locator('article p figure, article p dialog, article a figure, article a button, article a dialog'),
      ).toHaveCount(0)
      const figure = blogCuePage.locator('article figure').first()
      const figureImg = figure.locator('img[src="/blog/blog1.webp"]').first()
      if (colorScheme === 'dark' && forcedColors === 'none') {
        const imgFilter = await figureImg.evaluate((el) => getComputedStyle(el).filter)
        assert.match(imgFilter, /brightness/, `${scenarioName}: infographic applies brightness filter to prevent white-box glare`)
      }
      const lightboxTrigger = figure.locator('button').first()
      await expect(lightboxTrigger.locator('> span, > svg')).toHaveCount(0)
      const figcaption = figure.locator('figcaption').first()
      for (const locale of [
        { code: 'en', zoomName: 'Zoom', viewportLabelPattern: /^Scrollable zoomed image/ },
        { code: 'zh', zoomName: '放大', viewportLabelPattern: /^可滚动的放大图片/ },
      ]) {
        if (locale.code === 'zh') {
          await languageControls(blogCuePage).zh.click()
          await expect(languageControls(blogCuePage).zh).toHaveAttribute('aria-pressed', 'true')
        }
        await expect(figcaption).toBeVisible()
        await expect(figcaption).toContainText('Codex APP 远程连接HPC指南全文总结')
        await expect(figcaption).not.toContainText(/Click to zoom|点击放大/)
        await expect(figcaption.locator('svg[aria-hidden="true"]')).toHaveCount(0)
        const figcaptionLangState = await figcaption.evaluate((el) => {
          const spans = Array.from(el.querySelectorAll(':scope > span'))
          const sourceSpan = spans.find((s) => (s.textContent || '').includes('Codex APP 远程连接HPC指南全文总结')) || null
          const cueSpan = spans.find((s) => /Click to zoom|点击放大/.test(s.textContent || '')) || null
          return {
            uiLang: document.documentElement.lang,
            figcaptionAttrLang: el.getAttribute('lang'),
            sourceAttrLang: sourceSpan ? sourceSpan.getAttribute('lang') : 'missing',
            sourceEffectiveLang: sourceSpan ? sourceSpan.closest('[lang]')?.getAttribute('lang') ?? null : 'missing',
            hasZoomCue: Boolean(cueSpan),
          }
        })
        assert.equal(figcaptionLangState.figcaptionAttrLang, null, `${scenarioName} (${locale.code}): figcaption must not set lang={uiLanguage}: ${JSON.stringify(figcaptionLangState)}`)
        assert.equal(figcaptionLangState.sourceAttrLang, null, `${scenarioName} (${locale.code}): source image caption span must omit lang attribute: ${JSON.stringify(figcaptionLangState)}`)
        assert.equal(figcaptionLangState.sourceEffectiveLang, 'zh-CN', `${scenarioName} (${locale.code}): Chinese source image caption must inherit lang='zh-CN' even when UI is ${figcaptionLangState.uiLang}: ${JSON.stringify(figcaptionLangState)}`)
        assert.equal(figcaptionLangState.hasZoomCue, false, `${scenarioName} (${locale.code}): zoom cue must be absent: ${JSON.stringify(figcaptionLangState)}`)

        await lightboxTrigger.scrollIntoViewIfNeeded()
        await lightboxTrigger.focus()
        const scrollYBeforeOpen = await blogCuePage.evaluate(() => window.scrollY)
        await blogCuePage.keyboard.press('Enter')
        const dialog = blogCuePage.locator('article figure dialog[open]').first()
        await expect(dialog).toBeVisible()

        // Verify scroll lock, overscroll containment, and backdrop styling
        const openState = await dialog.evaluate((el) => {
          const backdropStyle = getComputedStyle(el, '::backdrop')
          const viewportEl = el.querySelector('img')?.parentElement
          return {
            htmlOverflow: document.documentElement.style.overflow,
            bodyOverflow: document.body.style.overflow,
            overscrollBehavior: viewportEl ? getComputedStyle(viewportEl).overscrollBehavior : null,
            backdropBg: backdropStyle.backgroundColor,
            backdropFilter: backdropStyle.backdropFilter,
          }
        })
        assert.equal(openState.htmlOverflow, 'hidden', `${scenarioName} (${locale.code}): html overflow must be locked while lightbox is open`)
        assert.equal(openState.bodyOverflow, 'hidden', `${scenarioName} (${locale.code}): body overflow must be locked while lightbox is open`)
        assert.equal(openState.overscrollBehavior, 'contain', `${scenarioName} (${locale.code}): dialog image viewport must set overscroll-behavior: contain`)
        assert.match(openState.backdropFilter, /blur\(/, `${scenarioName} (${locale.code}): dialog::backdrop must apply blur filter, got ${openState.backdropFilter}`)
        if (forcedColors === 'none') {
          const parsedBackdrop = parseRgba(openState.backdropBg)
          assert.ok(parsedBackdrop, `${scenarioName} (${locale.code}): failed to parse dialog::backdrop color ${openState.backdropBg}`)
          assert.ok(parsedBackdrop[3] >= 0.9, `${scenarioName} (${locale.code}): dialog::backdrop alpha ${parsedBackdrop[3]} must be >= 0.9`)
        }
        if (locale.code === 'en') {
          await blogCuePage.mouse.move(Math.floor(viewport.width / 2), Math.floor(viewport.height / 2))
          await blogCuePage.mouse.wheel(0, 600)
          await blogCuePage.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
          const scrollYWhileOpen = await blogCuePage.evaluate(() => window.scrollY)
          assert.equal(scrollYWhileOpen, scrollYBeforeOpen, `${scenarioName}: background window.scrollY must not move while lightbox is open`)
        }
        const dialogZoomBtn = dialog.locator('button[aria-pressed]')
        const dialogCloseBtn = dialog.locator('button:not([aria-pressed])')
        const dialogViewport = dialog.locator('> div > div').nth(1)
        await expect(dialogZoomBtn).toHaveAttribute('aria-pressed', 'false')
        await expect(dialog.getByRole('button', { name: locale.zoomName, exact: true })).toBeVisible()
        await expect(dialogViewport).not.toHaveAttribute('tabindex', '0')
        await expect(dialogViewport).not.toHaveAttribute('role', 'region')
        const zoomUnpressed = await readToggleSnapshot(dialogZoomBtn)
        assert.equal(zoomUnpressed.ariaLabel, null, `${scenarioName} (${locale.code}): lightbox zoom button must not override aria-label`)
        assert.equal(zoomUnpressed.visibleText, locale.zoomName, `${scenarioName} (${locale.code}): lightbox zoom static visible label`)

        await dialogZoomBtn.focus()
        await blogCuePage.keyboard.press('Enter')
        await expect(dialogZoomBtn).toHaveAttribute('aria-pressed', 'true')
        await expect(dialog.getByRole('button', { name: locale.zoomName, exact: true })).toBeVisible()
        await expect(dialogViewport).toHaveAttribute('tabindex', '0')
        await expect(dialogViewport).toHaveAttribute('role', 'region')
        const zoomedAriaLabel = await dialogViewport.getAttribute('aria-label')
        assert.ok(
          zoomedAriaLabel && locale.viewportLabelPattern.test(zoomedAriaLabel),
          `${scenarioName} (${locale.code}): zoomed lightbox viewport must have a localized aria-label, got ${JSON.stringify(zoomedAriaLabel)}`,
        )
        await expect(dialogViewport).toHaveClass(/\bfocus-ring\b/)
        await expect(dialogViewport).toHaveClass(/\bfocus-ring-inset\b/)
        const zoomPressed = await readToggleSnapshot(dialogZoomBtn)
        assert.equal(zoomPressed.ariaLabel, null, `${scenarioName} (${locale.code}): pressed lightbox zoom button must not override aria-label`)
        assert.equal(zoomPressed.visibleText, locale.zoomName, `${scenarioName} (${locale.code}): lightbox zoom visible label stays static when pressed`)
        await expect.poll(async () => {
          const current = await readToggleSnapshot(dialogZoomBtn)
          return (
            current.backgroundColor !== zoomUnpressed.backgroundColor ||
            current.borderTopColor !== zoomUnpressed.borderTopColor ||
            current.color !== zoomUnpressed.color
          )
        }, { message: `${scenarioName} (${locale.code}): lightbox zoom button must change visual styling when pressed` }).toBe(true)

        if (locale.code === 'en' && colorScheme === 'dark' && forcedColors === 'none') {
          const expandedImgShadow = await dialog.locator('img').evaluate((el) => getComputedStyle(el).boxShadow)
          const shadowColors = expandedImgShadow.match(/rgba?\([^)]+\)/g) || []
          assert.ok(shadowColors.length > 0, `${scenarioName}: expanded lightbox image expected semantic box-shadow`)
          for (const color of shadowColors) {
            const parsed = parseRgba(color)
            assert.ok(parsed, `${scenarioName}: failed to parse expanded image shadow color ${color}`)
            const [r, g, b, a] = parsed
            if (a === 0) continue
            const lum = relativeLuminance([r, g, b])
            assert.ok(lum < 0.1, `${scenarioName}: expanded lightbox image shadow ${color} has luminance ${lum.toFixed(3)} >= 0.1`)
          }
        }

        if (locale.code === 'en') {
          // Tab from Zoom button -> Close button -> zoomed viewport and pan via keyboard arrows
          await blogCuePage.keyboard.press('Tab')
          await expect(dialogCloseBtn).toBeFocused()
          await blogCuePage.keyboard.press('Tab')
          await expect(dialogViewport).toBeFocused()
          if (forcedColors === 'none') {
            const viewportFocusStyle = await dialogViewport.evaluate((el) => {
              const style = getComputedStyle(el)
              return { outlineStyle: style.outlineStyle, outlineOffset: style.outlineOffset }
            })
            assert.notEqual(
              viewportFocusStyle.outlineStyle,
              'none',
              `${scenarioName}: zoomed lightbox viewport must show a visible focus ring`,
            )
            assert.equal(
              viewportFocusStyle.outlineOffset,
              '-2px',
              `${scenarioName}: zoomed lightbox viewport focus ring should be inset (-2px)`,
            )
          }
          await blogCuePage.keyboard.press('ArrowDown')
          await blogCuePage.keyboard.press('ArrowRight')
          await expect.poll(async () => dialogViewport.evaluate((el) => el.scrollTop > 0 || el.scrollLeft > 0)).toBe(true)
          await dialogZoomBtn.focus()
        }

        // Toggling zoom off resets scroll position and removes region/tabindex attributes
        await blogCuePage.keyboard.press('Enter')
        await expect(dialogZoomBtn).toHaveAttribute('aria-pressed', 'false')
        await expect(dialog.getByRole('button', { name: locale.zoomName, exact: true })).toBeVisible()
        await expect(dialogViewport).not.toHaveAttribute('tabindex', '0')
        await expect(dialogViewport).not.toHaveAttribute('role', 'region')
        const resetScroll = await dialogViewport.evaluate((el) => ({ scrollTop: el.scrollTop, scrollLeft: el.scrollLeft }))
        assert.deepEqual(resetScroll, { scrollTop: 0, scrollLeft: 0 }, `${scenarioName} (${locale.code}): toggling zoom off resets viewport scroll`)

        if (locale.code === 'en') {
          // Spy on trigger.focus() to verify dialog.open is already false when focus restoration runs
          await blogCuePage.evaluate(() => {
            const trigger = document.querySelector('article figure button')
            const dlg = document.querySelector('article figure dialog')
            if (!trigger || !dlg) return
            const origFocus = trigger.focus.bind(trigger)
            window.__lightboxFocusCalls = []
            trigger.focus = function (options) {
              const dialogOpenDuringCall = dlg.open
              origFocus(options)
              window.__lightboxFocusCalls.push({
                dialogOpenDuringCall,
                afterActiveIsTrigger: document.activeElement === trigger,
              })
            }
          })
          await blogCuePage.keyboard.press('Escape')
          await expect(dialog).toHaveCount(0)
          await expect(lightboxTrigger).toBeFocused()
          const escapeFocusCalls = await blogCuePage.evaluate(() => window.__lightboxFocusCalls)
          assert.ok(escapeFocusCalls && escapeFocusCalls.length >= 1, `${scenarioName}: expected trigger.focus() call on Escape close`)
          assert.equal(
            escapeFocusCalls[escapeFocusCalls.length - 1].dialogOpenDuringCall,
            false,
            `${scenarioName}: dialog.open must be false before trigger.focus() runs on Escape`,
          )
          assert.equal(
            escapeFocusCalls[escapeFocusCalls.length - 1].afterActiveIsTrigger,
            true,
            `${scenarioName}: trigger.focus() must succeed immediately on Escape`,
          )
          const overflowAfterEscape = await blogCuePage.evaluate(() => ({
            htmlOverflow: document.documentElement.style.overflow,
            bodyOverflow: document.body.style.overflow,
          }))
          assert.equal(overflowAfterEscape.htmlOverflow, '', `${scenarioName}: html overflow must be restored after Escape`)
          assert.equal(overflowAfterEscape.bodyOverflow, '', `${scenarioName}: body overflow must be restored after Escape`)

          // Reopen lightbox and verify Close button dismissal closes dialog before restoring focus and cleans up overflow
          await blogCuePage.keyboard.press('Enter')
          await expect(dialog).toBeVisible()
          await dialogCloseBtn.focus()
          await blogCuePage.keyboard.press('Enter')
          await expect(dialog).toHaveCount(0)
          await expect(lightboxTrigger).toBeFocused()
          const closeBtnFocusCalls = await blogCuePage.evaluate(() => window.__lightboxFocusCalls)
          assert.ok(closeBtnFocusCalls && closeBtnFocusCalls.length >= 2, `${scenarioName}: expected trigger.focus() call on Close button dismissal`)
          assert.equal(
            closeBtnFocusCalls[closeBtnFocusCalls.length - 1].dialogOpenDuringCall,
            false,
            `${scenarioName}: dialog.open must be false before trigger.focus() runs on Close button`,
          )
          assert.equal(
            closeBtnFocusCalls[closeBtnFocusCalls.length - 1].afterActiveIsTrigger,
            true,
            `${scenarioName}: trigger.focus() must succeed immediately on Close button`,
          )
          const overflowAfterCloseBtn = await blogCuePage.evaluate(() => ({
            htmlOverflow: document.documentElement.style.overflow,
            bodyOverflow: document.body.style.overflow,
          }))
          assert.equal(overflowAfterCloseBtn.htmlOverflow, '', `${scenarioName}: html overflow must be restored after Close button`)
          assert.equal(overflowAfterCloseBtn.bodyOverflow, '', `${scenarioName}: body overflow must be restored after Close button`)
          await blogCuePage.evaluate(() => {
            const trigger = document.querySelector('article figure button')
            if (trigger) delete trigger.focus
          })
        } else {
          await blogCuePage.keyboard.press('Escape')
          await expect(dialog).toHaveCount(0)
          await expect(lightboxTrigger).toBeFocused()
          const overflowAfterZhEscape = await blogCuePage.evaluate(() => ({
            htmlOverflow: document.documentElement.style.overflow,
            bodyOverflow: document.body.style.overflow,
          }))
          assert.equal(overflowAfterZhEscape.htmlOverflow, '', `${scenarioName} (zh): html overflow must be restored after Escape`)
          assert.equal(overflowAfterZhEscape.bodyOverflow, '', `${scenarioName} (zh): body overflow must be restored after Escape`)
        }
      }
      await languageControls(blogCuePage).en.click()
      await expect(languageControls(blogCuePage).en).toHaveAttribute('aria-pressed', 'true')

      // The TOC and icon controls are intentionally absent; original heading
      // IDs remain valid incoming fragment targets with the same scroll margin.
      await expect(blogCuePage.locator('article nav, article aside[role="note"], article div.group > a[href^="#"]')).toHaveCount(0)
      await expect(blogCuePage.getByRole('link', { name: /Copy link to section:|复制章节链接：/ })).toHaveCount(0)
      const headingIds = await blogCuePage.locator('article h2[id], article h3[id], article h4[id]').evaluateAll((els) =>
        els.map((el) => el.id),
      )
      assert.ok(headingIds.length >= 12, `${scenarioName}: expected heading IDs`)
      assert.equal(new Set(headingIds).size, headingIds.length, `${scenarioName}: heading IDs must be unique`)
      const targetId = headingIds[Math.min(5, headingIds.length - 1)]
      const target = blogCuePage.locator(`[id="${targetId}"]`)
      await expect(target).toHaveCount(1)
      await blogCuePage.evaluate((id) => { window.location.hash = id }, targetId)
      await expect(blogCuePage).toHaveURL(new RegExp(`#${encodeURIComponent(targetId)}$`))
      await expect.poll(async () => target.evaluate((el) => {
        const top = el.getBoundingClientRect().top
        return top >= -4 && top < window.innerHeight
      })).toBe(true)
      await blogCuePage.goBack()
      assert.equal(new URL(blogCuePage.url()).hash, '', `${scenarioName}: fragment navigation preserves browser history`)
      await blogCuePage.goForward()
      await expect(blogCuePage).toHaveURL(new RegExp(`#${encodeURIComponent(targetId)}$`))
      await expect(target).toHaveCount(1)

      await blogCueContext.close()
    }
    pass('blog syntax highlighting contrast, scroll fade + wrap toggle, keyboard copy/lightbox/Escape/focus restoration, deep-link navigation/history, and dark image framing work across light, dark, forced-colors, and 390px narrow layouts')

    // Browser HTML5 parsing regression: inline and linked markdown images stay phrasing-safe without p/figure repair or interactive-in-link nesting
    {
      const renderScript = [
        'import React from "react";',
        'import { renderToStaticMarkup } from "react-dom/server";',
        'import { BlogPostBody } from "./components/blog-posts/blog-post-body";',
        'import { LanguageProvider } from "./context/language-context";',
        'globalThis.React = React;',
        'const md = [',
        '  "Before ![inline example](/blog/blog1.webp) after",',
        '  "",',
        '  "[![linked example](/blog/blog1.webp)](https://example.com/docs)",',
        '  "",',
        '  "![standalone example](/blog/blog1.webp)",',
        '].join("\\n");',
        'process.stdout.write(renderToStaticMarkup(React.createElement(LanguageProvider, null, React.createElement(BlogPostBody, { markdown: md }))));',
      ].join('\n')
      const ssrFragment = execFileSync(
        process.execPath,
        ['--import', 'tsx', '--input-type=module', '-e', renderScript],
        { cwd: path.join(__dirname, '..'), encoding: 'utf8' },
      )
      const imageNestingContext = await browser.newContext({ viewport: { width: 1280, height: 800 } })
      const imageNestingPage = await newPage(imageNestingContext)
      collectBrowserErrors(imageNestingPage, errors)
      await imageNestingPage.setContent(
        `<!doctype html><html><head><base href="${baseURL}/"></head><body><article id="fixture">${ssrFragment}</article></body></html>`,
        { waitUntil: 'networkidle' },
      )

      const parsedDom = await imageNestingPage.evaluate(() => {
        const root = document.getElementById('fixture')
        const paragraphs = Array.from(root.querySelectorAll('p'))
        const figures = Array.from(root.querySelectorAll('figure'))
        return {
          invalidNestingCount: root.querySelectorAll('p figure, p dialog, a figure, a button, a dialog').length,
          paragraphSummaries: paragraphs.map((p) => ({
            text: (p.textContent || '').replace(/\s+/g, ' ').trim(),
            imgAlts: Array.from(p.querySelectorAll('img')).map((img) => img.getAttribute('alt')),
            linkHrefs: Array.from(p.querySelectorAll('a')).map((a) => a.getAttribute('href')),
            linkedImgAlts: Array.from(p.querySelectorAll('a img')).map((img) => img.getAttribute('alt')),
          })),
          figureCount: figures.length,
          figureImgAlts: figures.map((f) => f.querySelector('img')?.getAttribute('alt')),
          figureButtonCount: figures.filter((f) => f.querySelector('button')).length,
          figureDialogCount: figures.filter((f) => f.querySelector('dialog')).length,
        }
      })

      assert.equal(parsedDom.invalidNestingCount, 0, `expected zero invalid p/a image nesting: ${JSON.stringify(parsedDom)}`)
      assert.equal(parsedDom.paragraphSummaries.length, 2, `expected 2 phrasing paragraphs (inline + linked): ${JSON.stringify(parsedDom)}`)
      assert.equal(parsedDom.paragraphSummaries[0].text, 'Before after', `inline image paragraph must not be split by HTML parser: ${JSON.stringify(parsedDom.paragraphSummaries[0])}`)
      assert.deepEqual(parsedDom.paragraphSummaries[0].imgAlts, ['inline example'])
      assert.deepEqual(parsedDom.paragraphSummaries[1].linkHrefs, ['https://example.com/docs'])
      assert.deepEqual(parsedDom.paragraphSummaries[1].linkedImgAlts, ['linked example'])
      assert.equal(parsedDom.figureCount, 1, `expected only standalone image to render figure lightbox: ${JSON.stringify(parsedDom)}`)
      assert.deepEqual(parsedDom.figureImgAlts, ['standalone example'])
      assert.equal(parsedDom.figureButtonCount, 1)
      assert.equal(parsedDom.figureDialogCount, 1)

      await imageNestingContext.close()
    }
    pass('inline and linked markdown images remain phrasing-safe in Chromium without p/figure DOM repair or button/dialog inside links')

    // Contact links, inline social SVGs, static resume rows, and compact publications.
    for (const colorScheme of ['light', 'dark']) {
      const harmonyContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme })
      const harmonyPage = await newPage(harmonyContext)
      collectBrowserErrors(harmonyPage, errors)

      // 1. Home page: mailto omits target/rel, external links keep target="_blank" rel="noopener noreferrer",
      //    and all 5 social icons render inline SVGs inheriting hover accent color.
      await harmonyPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
      const homeSocialList = harmonyPage.locator('main ul')
      const homeMailLink = homeSocialList.locator('a[href^="mailto:"]')
      await expect(homeMailLink).toHaveCount(1)
      await expect(homeMailLink).toContainText('Email')
      assert.equal(await homeMailLink.getAttribute('target'), null, `${colorScheme} home mailto omits target`)
      assert.equal(await homeMailLink.getAttribute('rel'), null, `${colorScheme} home mailto omits rel`)

      await languageControls(harmonyPage).zh.click()
      await expect(homeMailLink).toContainText('邮箱')
      assert.equal(await homeMailLink.getAttribute('target'), null, `${colorScheme} home zh mailto omits target`)
      assert.equal(await homeMailLink.getAttribute('rel'), null, `${colorScheme} home zh mailto omits rel`)
      await languageControls(harmonyPage).en.click()
      await expect(homeMailLink).toContainText('Email')

      const homeExternalSocials = homeSocialList.locator('a[href^="http"]')
      assert.equal(await homeExternalSocials.count(), 4, `${colorScheme} home has 4 external social links`)
      for (let i = 0; i < 4; i += 1) {
        await expect(homeExternalSocials.nth(i)).toHaveAttribute('target', '_blank')
        await expect(homeExternalSocials.nth(i)).toHaveAttribute('rel', 'noopener noreferrer')
      }

      assert.equal(await homeSocialList.locator('img').count(), 0, `${colorScheme} home social icons render no img tags`)
      assert.equal(await homeSocialList.locator('svg').count(), 5, `${colorScheme} home social icons render 5 inline SVGs`)

      const scholarLink = homeSocialList.locator('a', { hasText: 'Google Scholar' })
      const githubLink = homeSocialList.locator('a', { hasText: 'GitHub' })
      const scholarSvg = scholarLink.locator('svg')
      const githubSvg = githubLink.locator('svg')
      const restingScholarColor = await scholarSvg.evaluate((el) => getComputedStyle(el).color)
      await scholarLink.hover()
      await scholarLink.evaluate((el) => Promise.allSettled(el.getAnimations().map((a) => a.finished)))
      const hoveredScholarColor = await scholarSvg.evaluate((el) => getComputedStyle(el).color)
      await githubLink.hover()
      await githubLink.evaluate((el) => Promise.allSettled(el.getAnimations().map((a) => a.finished)))
      const hoveredGithubColor = await githubSvg.evaluate((el) => getComputedStyle(el).color)
      assert.notEqual(hoveredScholarColor, restingScholarColor, `${colorScheme} Google Scholar SVG changes color on hover`)
      assert.equal(hoveredScholarColor, hoveredGithubColor, `${colorScheme} Google Scholar SVG matches GitHub SVG hover accent color`)

      // 2. Footer on non-home route: mailto omits target/rel, external links keep target="_blank".
      await harmonyPage.goto(`${baseURL}/publications`, { waitUntil: 'networkidle' })
      const footerMailLink = harmonyPage.locator('footer a[href^="mailto:"]')
      await expect(footerMailLink).toHaveCount(1)
      assert.equal(await footerMailLink.getAttribute('target'), null, `${colorScheme} footer mailto omits target`)
      assert.equal(await footerMailLink.getAttribute('rel'), null, `${colorScheme} footer mailto omits rel`)
      const footerExternalSocials = harmonyPage.locator('footer a[href^="http"]')
      assert.equal(await footerExternalSocials.count(), 4, `${colorScheme} footer has 4 external social links`)
      for (let i = 0; i < 4; i += 1) {
        await expect(footerExternalSocials.nth(i)).toHaveAttribute('target', '_blank')
        await expect(footerExternalSocials.nth(i)).toHaveAttribute('rel', 'noopener noreferrer')
      }

      // 3. Publications keep compact, numbered citations with full inline DOI links.
      const pubRows = harmonyPage.locator('main ol > li')
      const firstPubRow = pubRows.first()
      await expect(pubRows).toHaveCount(3)
      await harmonyPage.mouse.move(0, 0)
      const pubRowBgBefore = await firstPubRow.evaluate((el) => getComputedStyle(el).backgroundColor)
      await firstPubRow.hover()
      await firstPubRow.evaluate((el) => Promise.allSettled(el.getAnimations().map((animation) => animation.finished)))
      const pubRowBgAfter = await firstPubRow.evaluate((el) => getComputedStyle(el).backgroundColor)
      assert.notEqual(pubRowBgAfter, pubRowBgBefore, `${colorScheme} compact publication row restores hover fill`)

      const expectedDoiUrls = [
        'https://doi.org/10.1007/s00376-026-6125-2',
        'https://doi.org/10.1016/j.atmosres.2026.108949',
        'https://doi.org/10.3390/atmos17050486',
      ]
      const expectedMetadata = ['43(11), 2484–2499.', '338, 108949.', '17(5), 486.']
      const verifyPublicationRows = async (language) => {
        for (let i = 0; i < 3; i += 1) {
          const row = pubRows.nth(i)
          const citation = row.locator('p')
          const doiLink = citation.locator('a[href^="https://doi.org/"]')
          await expect(row.locator(':scope > span')).toHaveText(`[${i + 1}]`)
          await expect(citation).toHaveCount(1)
          await expect(citation).toContainText(expectedMetadata[i])
          await expect(citation.locator('strong')).toHaveText('Zhou, S.')
          await expect(doiLink).toHaveCount(1)
          await expect(doiLink).toBeVisible()
          await expect(doiLink).toHaveText(expectedDoiUrls[i])
          await expect(doiLink).toHaveAttribute('href', expectedDoiUrls[i])
          await expect(doiLink).toHaveAttribute('target', '_blank')
          await expect(doiLink).toHaveAttribute('rel', 'noopener noreferrer')
          assert.equal(await doiLink.evaluate((el) => el.closest('[lang]')?.getAttribute('lang')), 'en', `${colorScheme}/${language} DOI inherits English citation language`)
          assert.ok((await citation.innerText()).endsWith(expectedDoiUrls[i]), `${colorScheme}/${language} full DOI appears at the end of the citation`)
          await expect(row.locator('button, [data-publication-actions], [role="status"]')).toHaveCount(0)
        }
      }
      await verifyPublicationRows('en')

      await languageControls(harmonyPage).zh.click()
      await expect(harmonyPage.locator('html')).toHaveAttribute('lang', 'zh-CN')
      await expect(harmonyPage.locator('main h1')).toHaveText('出版物')
      await expect(footerMailLink).toContainText('邮箱')
      await verifyPublicationRows('zh')

      // 4. Resume Honors rows omit hover fill.
      await harmonyPage.goto(`${baseURL}/resume`, { waitUntil: 'networkidle' })
      const honorsSection = harmonyPage.locator('main section').filter({ has: harmonyPage.locator('h2', { hasText: /^(Honors & Awards|荣誉获奖)$/ }) })
      const firstHonorRow = honorsSection.locator('ul > li').first()
      const honorBgBefore = await firstHonorRow.evaluate((el) => getComputedStyle(el).backgroundColor)
      await firstHonorRow.hover()
      const honorBgAfter = await firstHonorRow.evaluate((el) => getComputedStyle(el).backgroundColor)
      assert.equal(honorBgAfter, honorBgBefore, `${colorScheme} Honors row does not gain hover background fill`)

      // 5. Clickable ListEntry rows on /blogs still preserve hover fill.
      await harmonyPage.goto(`${baseURL}/blogs`, { waitUntil: 'networkidle' })
      const firstBlogEntry = harmonyPage.locator('main ul > li > a').first()
      const blogBgBefore = await firstBlogEntry.evaluate((el) => getComputedStyle(el).backgroundColor)
      await firstBlogEntry.hover()
      await firstBlogEntry.evaluate((el) => Promise.allSettled(el.getAnimations().map((a) => a.finished)))
      const blogBgAfter = await firstBlogEntry.evaluate((el) => getComputedStyle(el).backgroundColor)
      assert.notEqual(blogBgAfter, blogBgBefore, `${colorScheme} clickable ListEntry on /blogs preserves hover background fill`)

      await harmonyContext.close()

    }
    pass('mailto links omit target="_blank", social icons render inline SVGs with accent hover, resume rows omit hover fill, and compact publications show full inline DOI links in both languages and themes')

    {
      const darkShadowContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
      const darkShadowPage = await newPage(darkShadowContext)
      collectBrowserErrors(darkShadowPage, errors)
      await darkShadowPage.addInitScript(() => localStorage.setItem('theme', 'dark'))

      const extractVisibleShadows = () => {
        const results = []
        for (const el of document.querySelectorAll('*')) {
          const style = getComputedStyle(el)
          if (!style.boxShadow || style.boxShadow === 'none') continue
          if (style.display === 'none' || style.visibility === 'hidden' || Number.parseFloat(style.opacity) === 0) continue
          const rect = el.getBoundingClientRect()
          if (rect.width === 0 || rect.height === 0) continue
          const colors = style.boxShadow.match(/rgba?\([^)]+\)/g) || []
          if (colors.length > 0) {
            results.push({
              tag: el.tagName,
              className: typeof el.className === 'string' ? el.className.slice(0, 120) : '',
              boxShadow: style.boxShadow,
              colors,
            })
          }
        }
        return results
      }

      const darkShadowRoutes = ['/', '/resume', '/blogs/codex-remote-guide', '/404']
      let totalShadowElementsChecked = 0
      for (const route of darkShadowRoutes) {
        const response = await darkShadowPage.goto(`${baseURL}${route}`, { waitUntil: 'networkidle' })
        if (route !== '/404') {
          assert.equal(response.status(), 200, `dark shadows ${route}: response status`)
        }
        await expect(darkShadowPage.locator('html')).toHaveClass(/\bdark\b/)
        if (route === '/blogs/codex-remote-guide') {
          await darkShadowPage.evaluate(() => window.scrollTo(0, 200))
          await darkShadowPage.waitForTimeout(100)
        }
        const entries = await darkShadowPage.evaluate(extractVisibleShadows)
        assert.ok(entries.length > 0, `dark shadows ${route}: expected at least one visible element with box-shadow`)
        totalShadowElementsChecked += entries.length
        for (const entry of entries) {
          for (const color of entry.colors) {
            const parsed = parseRgba(color)
            assert.ok(parsed, `dark shadows ${route}: failed to parse shadow color ${color} on ${entry.tag}`)
            const [r, g, b, a] = parsed
            if (a === 0) continue
            const lum = relativeLuminance([r, g, b])
            assert.ok(
              lum < 0.1,
              `dark shadows ${route}: ${entry.tag} (${entry.className}) has light shadow ${color} (luminance ${lum.toFixed(3)} >= 0.1) in "${entry.boxShadow}"`,
            )
          }
        }
      }
      await darkShadowContext.close()

      const mobileDarkShadowContext = await browser.newContext({ viewport: { width: 390, height: 844 } })
      const mobileDarkShadowPage = await newPage(mobileDarkShadowContext)
      collectBrowserErrors(mobileDarkShadowPage, errors)
      await mobileDarkShadowPage.addInitScript(() => localStorage.setItem('theme', 'dark'))
      await mobileDarkShadowPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
      await expect(mobileDarkShadowPage.locator('html')).toHaveClass(/\bdark\b/)
      await mobileDarkShadowPage.getByRole('button', { name: /Open menu|打开菜单/ }).click()
      await expect(mobileDarkShadowPage.locator('#mobile-navigation')).toHaveAttribute('data-state', 'open')
      const drawerShadow = await mobileDarkShadowPage.locator('#mobile-navigation').evaluate((el) => getComputedStyle(el).boxShadow)
      const drawerColors = drawerShadow.match(/rgba?\([^)]+\)/g) || []
      assert.ok(drawerColors.length > 0, `dark mobile drawer expected box-shadow, got: ${drawerShadow}`)
      for (const color of drawerColors) {
        const parsed = parseRgba(color)
        assert.ok(parsed, `dark mobile drawer: failed to parse shadow color ${color}`)
        const [r, g, b, a] = parsed
        if (a === 0) continue
        const lum = relativeLuminance([r, g, b])
        assert.ok(lum < 0.1, `dark mobile drawer shadow ${color} has luminance ${lum.toFixed(3)} >= 0.1`)
      }
      await mobileDarkShadowContext.close()
      pass(`dark-mode computed box-shadows resolve to dark RGB values (luminance < 0.1) across ${darkShadowRoutes.join(', ')} and mobile drawer (${totalShadowElementsChecked} elements checked)`)
    }

    for (const theme of ['light', 'dark']) {
      const printContext = await browser.newContext({ viewport: { width: 1280, height: 900 } })
      await printContext.addInitScript((savedTheme) => {
        localStorage.setItem('theme', savedTheme)
      }, theme)
      const printPage = await newPage(printContext)
      collectBrowserErrors(printPage, errors)

      for (const language of ['en', 'zh']) {
        await printPage.addInitScript((savedLang) => {
          localStorage.setItem('language', savedLang)
        }, language)
        await printPage.emulateMedia({ media: 'screen' })
        await printPage.goto(`${baseURL}/resume`, { waitUntil: 'networkidle' })
        await expect(printPage.locator('html')).toHaveAttribute('lang', language === 'zh' ? 'zh-CN' : 'en')
        if (theme === 'dark') {
          await expect(printPage.locator('html')).toHaveClass(/\bdark\b/)
        } else {
          await expect(printPage.locator('html')).not.toHaveClass(/\bdark\b/)
        }

        const expectedPeriod = language === 'en' ? 'Sep 2025 - Present' : '2025年09月 - 至今'
        await expect(printPage.locator('main')).toContainText(expectedPeriod)
        const screenHeaderDisplay = await printPage.locator('[data-testid="resume-print-header"]').evaluate(
          (el) => getComputedStyle(el).display,
        )
        assert.equal(screenHeaderDisplay, 'none', `screen /resume (${theme}/${language}): print identity header must be hidden`)

        await printPage.emulateMedia({ media: 'print' })
        const resumePrintMetrics = await printPage.evaluate(() => {
          const rootStyle = getComputedStyle(document.documentElement)
          const bodyStyle = getComputedStyle(document.body)
          const skipLink = document.querySelector('.skip-link')
          const header = document.querySelector('header')
          const footer = document.querySelector('footer')
          const downloadBtn = document.querySelector('main a[download]')
          const printHeader = document.querySelector('[data-testid="resume-print-header"]')
          const firstSection = document.querySelector('main section')
          const bodyForegroundColors = Array.from(document.querySelectorAll('main .text-body-foreground')).map(
            (el) => getComputedStyle(el).color,
          )
          const sectionHeadings = Array.from(document.querySelectorAll('main section > h2')).map((h2) => ({
            text: h2.textContent,
            position: getComputedStyle(h2).position,
            breakAfter: getComputedStyle(h2).breakAfter,
          }))
          const resumeEntries = Array.from(document.querySelectorAll('main section > div > div.break-inside-avoid')).map(
            (el) => getComputedStyle(el).breakInside,
          )
          const honorRows = Array.from(document.querySelectorAll('main section > div > ul > li')).map(
            (el) => getComputedStyle(el).breakInside,
          )
          const skillRows = Array.from(document.querySelectorAll('main section dl > div')).map(
            (el) => getComputedStyle(el).breakInside,
          )
          return {
            bodyBg: bodyStyle.backgroundColor,
            bodyColor: bodyStyle.color,
            bodyBgImage: bodyStyle.backgroundImage,
            tokens: {
              bodyForeground: rootStyle.getPropertyValue('--body-foreground').trim(),
              ruleSubtle: rootStyle.getPropertyValue('--rule-subtle').trim(),
              rule: rootStyle.getPropertyValue('--rule').trim(),
              ruleStrong: rootStyle.getPropertyValue('--rule-strong').trim(),
            },
            bodyForegroundColors,
            printHeaderBorderColor: printHeader ? getComputedStyle(printHeader).borderBottomColor : null,
            sectionRuleColor: firstSection ? getComputedStyle(firstSection).borderTopColor : null,
            skipLinkDisplay: skipLink ? getComputedStyle(skipLink).display : null,
            headerDisplay: header ? getComputedStyle(header).display : null,
            footerDisplay: footer ? getComputedStyle(footer).display : null,
            downloadBtnDisplay: downloadBtn ? getComputedStyle(downloadBtn).display : null,
            printHeaderDisplay: printHeader ? getComputedStyle(printHeader).display : null,
            printHeaderText: printHeader ? printHeader.innerText : '',
            sectionHeadings,
            resumeEntries,
            honorRows,
            skillRows,
          }
        })

        assert.equal(resumePrintMetrics.bodyBg, 'rgb(255, 255, 255)', `print /resume (${theme}/${language}): body background must be white`)
        assert.equal(resumePrintMetrics.bodyBgImage, 'none', `print /resume (${theme}/${language}): body must have no radial gradient`)
        const printInkContrast = contrastRatio(parseRgba(resumePrintMetrics.bodyColor), parseRgba(resumePrintMetrics.bodyBg))
        assert.ok(printInkContrast >= 10, `print /resume (${theme}/${language}): foreground text must be dark ink on white, got ${printInkContrast.toFixed(2)}:1`)
        assert.deepEqual(
          resumePrintMetrics.tokens,
          {
            bodyForeground: '220 16% 26%',
            ruleSubtle: '216 14% 93.5%',
            rule: '216 14% 91.5%',
            ruleStrong: '216 14% 87%',
          },
          `print /resume (${theme}/${language}): semantic ink and rule tokens must reset to light print values`,
        )
        assert.ok(
          resumePrintMetrics.bodyForegroundColors.length >= 5,
          `print /resume (${theme}/${language}): expected semantic .text-body-foreground elements`,
        )
        for (const color of resumePrintMetrics.bodyForegroundColors) {
          const ratio = contrastRatio(parseRgba(color), parseRgba(resumePrintMetrics.bodyBg))
          assert.ok(
            ratio >= 10,
            `print /resume (${theme}/${language}): .text-body-foreground (${color}) must have dark-ink contrast on white, got ${ratio.toFixed(2)}:1`,
          )
        }
        for (const [label, borderColor] of [
          ['print header border-rule', resumePrintMetrics.printHeaderBorderColor],
          ['section border-rule', resumePrintMetrics.sectionRuleColor],
        ]) {
          assert.ok(borderColor, `print /resume (${theme}/${language}): expected ${label} color`)
          const [r, g, b] = parseRgba(borderColor)
          assert.ok(
            r >= 200 && g >= 200 && b >= 200,
            `print /resume (${theme}/${language}): ${label} (${borderColor}) must resolve to a light hairline color`,
          )
        }
        assert.equal(resumePrintMetrics.skipLinkDisplay, 'none', `print /resume (${theme}/${language}): skip link hidden`)
        assert.equal(resumePrintMetrics.headerDisplay, 'none', `print /resume (${theme}/${language}): header hidden`)
        assert.equal(resumePrintMetrics.footerDisplay, 'none', `print /resume (${theme}/${language}): footer hidden`)
        assert.equal(resumePrintMetrics.downloadBtnDisplay, 'none', `print /resume (${theme}/${language}): Download PDF button hidden`)
        assert.equal(resumePrintMetrics.printHeaderDisplay, 'block', `print /resume (${theme}/${language}): candidate identity header visible`)
        assert.ok(
          resumePrintMetrics.printHeaderText.includes(language === 'en' ? 'Shiyang (Zephyr) Zhou' : '周世扬'),
          `print /resume (${theme}/${language}): identity header includes localized candidate name`,
        )
        assert.ok(
          resumePrintMetrics.printHeaderText.includes(language === 'en' ? 'Fudan University' : '复旦大学'),
          `print /resume (${theme}/${language}): identity header includes Fudan University affiliation`,
        )
        assert.ok(
          resumePrintMetrics.printHeaderText.includes(language === 'en' ? 'Email: zhoushiyang1207@outlook.com' : '邮箱: zhoushiyang1207@outlook.com'),
          `print /resume (${theme}/${language}): identity header includes localized Email label and plain-text email`,
        )
        assert.ok(
          resumePrintMetrics.printHeaderText.includes('https://github.com/zsy1207'),
          `print /resume (${theme}/${language}): identity header includes plain-text GitHub URL`,
        )
        assert.ok(resumePrintMetrics.sectionHeadings.length >= 4, `print /resume (${theme}/${language}): expected >= 4 section headings`)
        for (const heading of resumePrintMetrics.sectionHeadings) {
          assert.equal(heading.position, 'static', `print /resume (${theme}/${language}): section heading "${heading.text}" must compute to position: static`)
          assert.equal(heading.breakAfter, 'avoid', `print /resume (${theme}/${language}): section heading "${heading.text}" must compute to break-after: avoid`)
        }
        assert.ok(resumePrintMetrics.resumeEntries.length >= 4, `print /resume (${theme}/${language}): expected >= 4 resume entries`)
        assert.ok(resumePrintMetrics.resumeEntries.every((v) => v === 'avoid'), `print /resume (${theme}/${language}): resume entries must use break-inside: avoid`)
        assert.ok(resumePrintMetrics.honorRows.length >= 1, `print /resume (${theme}/${language}): expected honor rows`)
        assert.ok(resumePrintMetrics.honorRows.every((v) => v === 'avoid'), `print /resume (${theme}/${language}): honor rows must use break-inside: avoid`)
        assert.ok(resumePrintMetrics.skillRows.length >= 1, `print /resume (${theme}/${language}): expected skill rows`)
        assert.ok(resumePrintMetrics.skillRows.every((v) => v === 'avoid'), `print /resume (${theme}/${language}): skill rows must use break-inside: avoid`)
      }

      await printPage.emulateMedia({ media: 'print' })
      await printPage.goto(`${baseURL}/publications`, { waitUntil: 'networkidle' })
      const pubPrintMetrics = await printPage.evaluate(() => {
        const bodyStyle = getComputedStyle(document.body)
        const extraActions = document.querySelectorAll('main ol > li button, main [data-publication-actions], main ol > li [role="status"]').length
        const doiEntries = Array.from(document.querySelectorAll('main ol > li p a[href^="https://doi.org/"]')).map(
          (anchor) => ({
            href: anchor.getAttribute('href'),
            display: getComputedStyle(anchor).display,
            color: getComputedStyle(anchor).color,
            visibleText: anchor.innerText.trim(),
          }),
        )
        return {
          bodyBg: bodyStyle.backgroundColor,
          bodyColor: bodyStyle.color,
          bodyBgImage: bodyStyle.backgroundImage,
          headerDisplay: getComputedStyle(document.querySelector('header')).display,
          footerDisplay: getComputedStyle(document.querySelector('footer')).display,
          items: Array.from(document.querySelectorAll('main ol > li')).map((el) => ({
            breakInside: getComputedStyle(el).breakInside,
            color: getComputedStyle(el).color,
          })),
          extraActions,
          doiEntries,
        }
      })
      assert.equal(pubPrintMetrics.bodyBg, 'rgb(255, 255, 255)', `print /publications (${theme}): white background`)
      assert.equal(pubPrintMetrics.bodyBgImage, 'none', `print /publications (${theme}): no radial gradient`)
      assert.ok(contrastRatio(parseRgba(pubPrintMetrics.bodyColor), parseRgba(pubPrintMetrics.bodyBg)) >= 10, `print /publications (${theme}): dark ink on white`)
      assert.equal(pubPrintMetrics.headerDisplay, 'none', `print /publications (${theme}): header hidden`)
      assert.equal(pubPrintMetrics.footerDisplay, 'none', `print /publications (${theme}): footer hidden`)
      assert.ok(pubPrintMetrics.items.length >= 1, `print /publications (${theme}): expected publication items`)
      assert.ok(pubPrintMetrics.items.every((item) => item.breakInside === 'avoid'), `print /publications (${theme}): publication items must use break-inside: avoid`)
      for (const item of pubPrintMetrics.items) {
        const ratio = contrastRatio(parseRgba(item.color), parseRgba(pubPrintMetrics.bodyBg))
        assert.ok(
          ratio >= 10,
          `print /publications (${theme}): citation .text-body-foreground (${item.color}) must contrast >= 10:1 on white, got ${ratio.toFixed(2)}:1`,
        )
      }
      assert.equal(pubPrintMetrics.extraActions, 0, `print /publications (${theme}): no supplemental action rows`)
      assert.equal(pubPrintMetrics.doiEntries.length, 3, `print /publications (${theme}): expected 3 DOI links`)
      for (const entry of pubPrintMetrics.doiEntries) {
        assert.notEqual(entry.display, 'none', `print /publications (${theme}): full inline DOI URL visible in print`)
        assert.ok(contrastRatio(parseRgba(entry.color), parseRgba(pubPrintMetrics.bodyBg)) >= 4.5, `print /publications (${theme}): readable DOI contrast`)
        assert.equal(entry.visibleText, entry.href, `print /publications (${theme}): visible printed anchor text is full DOI URL`)
      }

      await printPage.goto(`${baseURL}/news`, { waitUntil: 'networkidle' })
      const newsItems = await printPage.evaluate(() =>
        Array.from(document.querySelectorAll('main ol > li')).map((el) => getComputedStyle(el).breakInside),
      )
      assert.ok(newsItems.length >= 1, `print /news (${theme}): expected timeline items`)
      assert.ok(newsItems.every((v) => v === 'avoid'), `print /news (${theme}): timeline items must use break-inside: avoid`)

      await printPage.setViewportSize({ width: 816, height: 1056 })
      await printPage.emulateMedia({ media: 'screen' })
      await printPage.goto(`${baseURL}/blogs/codex-remote-guide`, { waitUntil: 'networkidle' })
      if (theme === 'dark') {
        await expect(printPage.locator('html')).toHaveClass(/\bdark\b/)
      } else {
        await expect(printPage.locator('html')).not.toHaveClass(/\bdark\b/)
      }

      await printPage.emulateMedia({ media: 'print' })
      const blogPrintMetrics = await printPage.evaluate(() => {
        const bodyStyle = getComputedStyle(document.body)
        const tokenClasses = ['tok-comment', 'tok-keyword', 'tok-flag', 'tok-string', 'tok-variable', 'tok-number']
        const tokens = Object.fromEntries(
          tokenClasses.map((cls) => {
            const els = Array.from(document.querySelectorAll(`article .${cls}`))
            return [cls, els.map((el) => getComputedStyle(el).color)]
          }),
        )
        const codeBlocks = Array.from(document.querySelectorAll('article pre[data-wrapped]')).map((pre) => {
          const style = getComputedStyle(pre)
          return {
            scrollWidth: pre.scrollWidth,
            clientWidth: pre.clientWidth,
            whiteSpace: style.whiteSpace,
            overflowX: style.overflowX,
            maskImage: style.maskImage,
          }
        })
        const scrollFadeMasks = Array.from(document.querySelectorAll('[data-scroll-fade]')).map(
          (el) => getComputedStyle(el).maskImage,
        )
        const wrapButtons = Array.from(document.querySelectorAll('article button')).filter((btn) =>
          /Wrap|Unwrap|换行/.test(btn.textContent || ''),
        )
        const copyButtons = Array.from(document.querySelectorAll('article button')).filter((btn) =>
          /Copy|复制/.test(btn.textContent || ''),
        )
        const codeActionGroups = Array.from(document.querySelectorAll('article button'))
          .filter((btn) => /Wrap|Unwrap|换行/.test(btn.textContent || ''))
          .map((btn) => btn.parentElement)
          .filter(Boolean)
        const zoomPills = Array.from(document.querySelectorAll('article figure button > span[aria-hidden="true"]'))
        const zoomCues = Array.from(document.querySelectorAll('article figure figcaption > span')).filter((el) =>
          /Click to zoom|点击放大/.test(el.textContent || ''),
        )
        const dialogs = Array.from(document.querySelectorAll('article figure dialog'))
        const backLinks = Array.from(document.querySelectorAll('main a[href="/blogs"]'))
        const images = Array.from(document.querySelectorAll('article img')).map((img) => ({
          src: img.getAttribute('src'),
          filter: getComputedStyle(img).filter,
        }))
        const figures = Array.from(document.querySelectorAll('article figure')).map(
          (fig) => getComputedStyle(fig).breakInside,
        )
        const headings = Array.from(document.querySelectorAll('article h1, article h2, article h3, article h4'))
          .filter((el) => !el.classList.contains('sr-only'))
          .map((el) => ({
            tag: el.tagName,
            text: el.textContent?.trim(),
            breakAfter: getComputedStyle(el).breakAfter,
          }))
        const htmlLang = document.documentElement.getAttribute('lang')
        const hiddenLangSpans = Array.from(
          document.querySelectorAll(htmlLang === 'zh-CN' ? 'article .lang-en' : 'article .lang-zh'),
        ).map((el) => getComputedStyle(el).display)

        return {
          bodyBg: bodyStyle.backgroundColor,
          bodyColor: bodyStyle.color,
          bodyBgImage: bodyStyle.backgroundImage,
          tokens,
          codeBlocks,
          scrollFadeMasks,
          wrapButtonDisplays: wrapButtons.map((el) => getComputedStyle(el).display),
          copyButtonDisplays: copyButtons.map((el) => getComputedStyle(el).display),
          codeActionGroupDisplays: codeActionGroups.map((el) => getComputedStyle(el).display),
          zoomPillDisplays: zoomPills.map((el) => getComputedStyle(el).display),
          zoomCueDisplays: zoomCues.map((el) => getComputedStyle(el).display),
          dialogDisplays: dialogs.map((el) => getComputedStyle(el).display),
          backLinkDisplays: backLinks.map((el) => getComputedStyle(el).display),
          backLinkParentDisplays: backLinks.map((el) => (el.parentElement ? getComputedStyle(el.parentElement).display : null)),
          images,
          figures,
          headings,
          hiddenLangSpans,
        }
      })

      assert.equal(blogPrintMetrics.bodyBg, 'rgb(255, 255, 255)', `print /blogs/codex-remote-guide (${theme}): white background`)
      assert.equal(blogPrintMetrics.bodyBgImage, 'none', `print /blogs/codex-remote-guide (${theme}): no background gradient`)
      assert.ok(
        contrastRatio(parseRgba(blogPrintMetrics.bodyColor), parseRgba(blogPrintMetrics.bodyBg)) >= 10,
        `print /blogs/codex-remote-guide (${theme}): dark ink on white`,
      )
      for (const [cls, colors] of Object.entries(blogPrintMetrics.tokens)) {
        assert.ok(colors.length >= 1, `print /blogs/codex-remote-guide (${theme}): expected at least one .${cls} token`)
        for (const color of colors) {
          const ratio = contrastRatio(parseRgba(color), [255, 255, 255])
          assert.ok(
            ratio >= 4.5,
            `print /blogs/codex-remote-guide (${theme}): .${cls} (${color}) must contrast >= 4.5:1 against #ffffff, got ${ratio.toFixed(2)}:1`,
          )
        }
      }
      assert.ok(blogPrintMetrics.codeBlocks.length >= 1, `print /blogs/codex-remote-guide (${theme}): expected code blocks`)
      for (const [idx, block] of blogPrintMetrics.codeBlocks.entries()) {
        assert.ok(
          block.scrollWidth <= block.clientWidth,
          `print /blogs/codex-remote-guide (${theme}): pre[${idx}] overflows horizontally (${block.scrollWidth} > ${block.clientWidth})`,
        )
        assert.equal(block.whiteSpace, 'pre-wrap', `print /blogs/codex-remote-guide (${theme}): pre[${idx}] white-space must be pre-wrap`)
        assert.equal(block.overflowX, 'visible', `print /blogs/codex-remote-guide (${theme}): pre[${idx}] overflow-x must be visible`)
        assert.equal(block.maskImage, 'none', `print /blogs/codex-remote-guide (${theme}): pre[${idx}] mask-image must be none`)
      }
      assert.ok(
        blogPrintMetrics.scrollFadeMasks.every((m) => m === 'none'),
        `print /blogs/codex-remote-guide (${theme}): all [data-scroll-fade] elements must have mask-image: none`,
      )
      assert.ok(blogPrintMetrics.wrapButtonDisplays.length >= 1, `print /blogs/codex-remote-guide (${theme}): expected Wrap buttons`)
      assert.ok(blogPrintMetrics.wrapButtonDisplays.every((d) => d === 'none'), `print /blogs/codex-remote-guide (${theme}): Wrap buttons hidden`)
      assert.ok(blogPrintMetrics.copyButtonDisplays.length >= 1, `print /blogs/codex-remote-guide (${theme}): expected Copy buttons`)
      assert.ok(blogPrintMetrics.copyButtonDisplays.every((d) => d === 'none'), `print /blogs/codex-remote-guide (${theme}): Copy buttons hidden`)
      assert.ok(blogPrintMetrics.codeActionGroupDisplays.every((d) => d === 'none'), `print /blogs/codex-remote-guide (${theme}): code action groups hidden`)
      assert.equal(blogPrintMetrics.zoomPillDisplays.length, 0, `print /blogs/codex-remote-guide (${theme}): no floating Zoom pills`)
      assert.equal(blogPrintMetrics.zoomCueDisplays.length, 0, `print /blogs/codex-remote-guide (${theme}): no Zoom cues`)
      assert.ok(blogPrintMetrics.dialogDisplays.length >= 1, `print /blogs/codex-remote-guide (${theme}): expected lightbox dialogs`)
      assert.ok(blogPrintMetrics.dialogDisplays.every((d) => d === 'none'), `print /blogs/codex-remote-guide (${theme}): lightbox dialogs hidden`)
      assert.equal(blogPrintMetrics.backLinkDisplays.length, 2, `print /blogs/codex-remote-guide (${theme}): expected 2 Back to all posts links`)
      assert.ok(blogPrintMetrics.backLinkDisplays.every((d) => d === 'none'), `print /blogs/codex-remote-guide (${theme}): Back to all posts links hidden`)
      assert.equal(blogPrintMetrics.backLinkParentDisplays[1], 'none', `print /blogs/codex-remote-guide (${theme}): bottom Back to all posts wrapper hidden`)
      assert.ok(blogPrintMetrics.images.length >= 1, `print /blogs/codex-remote-guide (${theme}): expected article images`)
      for (const img of blogPrintMetrics.images) {
        assert.equal(img.filter, 'none', `print /blogs/codex-remote-guide (${theme}): image ${img.src} must compute to filter: none, got ${img.filter}`)
      }
      assert.ok(blogPrintMetrics.figures.length >= 1, `print /blogs/codex-remote-guide (${theme}): expected figures`)
      assert.ok(blogPrintMetrics.figures.every((v) => v === 'avoid'), `print /blogs/codex-remote-guide (${theme}): figures must use break-inside: avoid`)
      assert.ok(blogPrintMetrics.headings.length >= 4, `print /blogs/codex-remote-guide (${theme}): expected article headings`)
      for (const heading of blogPrintMetrics.headings) {
        assert.equal(heading.breakAfter, 'avoid', `print /blogs/codex-remote-guide (${theme}): heading ${heading.tag} "${heading.text}" must use break-after: avoid`)
      }
      assert.ok(
        blogPrintMetrics.hiddenLangSpans.every((d) => d === 'none'),
        `print /blogs/codex-remote-guide (${theme}): inactive language spans must remain display: none in print`,
      )

      await printPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
      const homePrintMetrics = await printPage.evaluate(() => {
        const bodyStyle = getComputedStyle(document.body)
        const images = Array.from(document.querySelectorAll('main img')).map((img) => ({
          src: img.getAttribute('src'),
          filter: getComputedStyle(img).filter,
        }))
        return {
          bodyBg: bodyStyle.backgroundColor,
          bodyBgImage: bodyStyle.backgroundImage,
          images,
        }
      })
      assert.equal(homePrintMetrics.bodyBg, 'rgb(255, 255, 255)', `print / (${theme}): white background`)
      assert.equal(homePrintMetrics.bodyBgImage, 'none', `print / (${theme}): no background gradient`)
      assert.ok(homePrintMetrics.images.length >= 1, `print / (${theme}): expected home portrait image`)
      for (const img of homePrintMetrics.images) {
        assert.equal(img.filter, 'none', `print / (${theme}): image ${img.src} must compute to filter: none, got ${img.filter}`)
      }

      await printContext.close()
    }
    pass('print media stylesheet renders white ink-on-paper surfaces, hides chrome, shows localized resume identity header, enforces break guards, and formats blog posts and home media cleanly in light and dark modes')

    for (const colorScheme of ['light', 'dark']) {
      const blogImageContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme })
      const blogImagePage = await newPage(blogImageContext)
      collectBrowserErrors(blogImagePage, errors)
      await blogImagePage.goto(`${baseURL}/blogs/codex-remote-guide`, { waitUntil: 'networkidle' })
      await expect(blogImagePage.locator('html')).toHaveClass(colorScheme === 'dark' ? /dark/ : /^(?!.*\bdark\b).*$/)
      const articleImg = blogImagePage.locator('article img').first()
      await expect(articleImg).toBeVisible()
      const computedFilter = await articleImg.evaluate((el) => getComputedStyle(el).filter)
      if (colorScheme === 'dark') {
        assert.notEqual(computedFilter, 'none', '/blogs/codex-remote-guide (dark): article image must apply CSS filter')
        assert.match(computedFilter, /brightness\(0\.9\)/, `/blogs/codex-remote-guide (dark): expected brightness(0.9) filter, got ${computedFilter}`)
        assert.match(computedFilter, /contrast\(1\.03\)/, `/blogs/codex-remote-guide (dark): expected contrast(1.03) filter, got ${computedFilter}`)
      } else {
        assert.equal(computedFilter, 'none', `/blogs/codex-remote-guide (light): expected filter: none, got ${computedFilter}`)
      }
      await blogImageContext.close()
    }
    pass('blog article images compute dark-mode brightness/contrast filter and filter: none in light mode')

    // WCAG 2.2 SC 1.4.4 Resize Text: verify ThemeToggle and LanguageSwitcher proportional geometry at 100% and 200% text-only zoom
    for (const { colorScheme, forcedColors } of [
      { colorScheme: 'light', forcedColors: 'none' },
      { colorScheme: 'dark', forcedColors: 'none' },
      { colorScheme: 'light', forcedColors: 'active' },
    ]) {
      const resizeContext = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        colorScheme,
        forcedColors,
        reducedMotion: 'reduce',
      })
      const resizePage = await newPage(resizeContext)
      collectBrowserErrors(resizePage, errors)
      await resizePage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })

      for (const rootPx of [16, 32]) {
        await resizePage.evaluate((px) => {
          document.documentElement.style.fontSize = `${px}px`
        }, rootPx)

        const label = `${colorScheme}/forced=${forcedColors}/${rootPx}px`
        const resizeLang = languageControls(resizePage)
        const resizeThemeBtn = resizePage.getByRole('button', { name: THEME_TOGGLE_NAME })

        const measureSwitches = () => resizePage.evaluate((themeSelector) => {
          const themeBtn = document.querySelector(themeSelector)
          const themeTrack = themeBtn.querySelector(':scope > span')
          const themeThumb = themeTrack.querySelector(':scope > span')
          const themeIcon = Array.from(themeThumb.querySelectorAll('svg')).find(
            (svg) => getComputedStyle(svg).display !== 'none',
          )

          const langGroup = document.querySelector('header [role="group"][aria-label="Language"], header [role="group"][aria-label="语言"]')
          const langTrack = langGroup.querySelector(':scope > span > span')
          const langThumb = langTrack.querySelector(':scope > span')
          const enBtn = langGroup.querySelector('button[lang="en"]')
          const zhBtn = langGroup.querySelector('button[lang="zh-CN"]')

          const rect = (el) => {
            const r = el.getBoundingClientRect()
            return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }
          }

          return {
            themePressed: themeBtn.getAttribute('aria-pressed'),
            themeTrack: rect(themeTrack),
            themeThumb: rect(themeThumb),
            themeIcon: rect(themeIcon),
            enPressed: enBtn.getAttribute('aria-pressed'),
            zhPressed: zhBtn.getAttribute('aria-pressed'),
            enFontSize: parseFloat(getComputedStyle(enBtn).fontSize),
            zhFontSize: parseFloat(getComputedStyle(zhBtn).fontSize),
            langTrack: rect(langTrack),
            langThumb: rect(langThumb),
            enBtn: rect(enBtn),
            zhBtn: rect(zhBtn),
          }
        }, THEME_TOGGLE_SELECTOR)

        // Check LanguageSwitcher in EN and ZH states
        await resizeLang.en.click()
        await expect(resizeLang.en).toHaveAttribute('aria-pressed', 'true')
        const enMetrics = await measureSwitches()
        const expectedLangFontPx = rootPx * 0.8125
        assert.ok(Math.abs(enMetrics.enFontSize - expectedLangFontPx) < 0.5, `${label} EN font-size expected ${expectedLangFontPx}px, got ${enMetrics.enFontSize}px`)
        assert.ok(Math.abs(enMetrics.zhFontSize - expectedLangFontPx) < 0.5, `${label} ZH font-size expected ${expectedLangFontPx}px, got ${enMetrics.zhFontSize}px`)

        // Thumb vertically centered inside language track and positioned behind EN
        const langTopGap = enMetrics.langThumb.top - enMetrics.langTrack.top
        const langBottomGap = enMetrics.langTrack.bottom - enMetrics.langThumb.bottom
        assert.ok(Math.abs(langTopGap - langBottomGap) <= 1.5, `${label} LanguageSwitcher thumb vertically centered (top=${langTopGap}, bottom=${langBottomGap})`)
        assert.ok(enMetrics.langThumb.left >= enMetrics.enBtn.left && enMetrics.langThumb.right <= enMetrics.enBtn.right + 1, `${label} EN active thumb sits inside EN half`)
        assert.ok(enMetrics.langThumb.width >= enMetrics.enBtn.width * 0.85, `${label} EN active thumb fills EN half (thumb=${enMetrics.langThumb.width}, btn=${enMetrics.enBtn.width})`)

        await resizeLang.zh.click()
        await expect(resizeLang.zh).toHaveAttribute('aria-pressed', 'true')
        const zhMetrics = await measureSwitches()
        assert.ok(zhMetrics.langThumb.left >= zhMetrics.zhBtn.left - 1 && zhMetrics.langThumb.right <= zhMetrics.zhBtn.right, `${label} ZH active thumb sits inside ZH half (thumb=${zhMetrics.langThumb.left}..${zhMetrics.langThumb.right}, zh=${zhMetrics.zhBtn.left}..${zhMetrics.zhBtn.right})`)
        assert.ok(zhMetrics.langThumb.width >= zhMetrics.zhBtn.width * 0.85, `${label} ZH active thumb fills ZH half`)

        // Check ThemeToggle in both light and dark states
        for (const step of [0, 1]) {
          if (step === 1) await resizeThemeBtn.click()
          const m = await measureSwitches()
          const isDark = m.themePressed === 'true'
          const expectedTrackWidth = rootPx * 3.25
          const expectedTrackHeight = rootPx * 1.75
          assert.ok(Math.abs(m.themeTrack.width - expectedTrackWidth) <= 1.5, `${label} ThemeToggle track width expected ~${expectedTrackWidth}, got ${m.themeTrack.width}`)
          assert.ok(Math.abs(m.themeTrack.height - expectedTrackHeight) <= 1.5, `${label} ThemeToggle track height expected ~${expectedTrackHeight}, got ${m.themeTrack.height}`)
          const topGap = m.themeThumb.top - m.themeTrack.top
          const bottomGap = m.themeTrack.bottom - m.themeThumb.bottom
          assert.ok(Math.abs(topGap - bottomGap) <= 1.5, `${label} ThemeToggle thumb vertically centered (top=${topGap}, bottom=${bottomGap})`)
          const trackMidX = (m.themeTrack.left + m.themeTrack.right) / 2
          if (isDark) {
            assert.ok(m.themeThumb.right <= trackMidX + 1.5, `${label} ThemeToggle dark thumb sits in left half`)
          } else {
            assert.ok(m.themeThumb.left >= trackMidX - 1.5, `${label} ThemeToggle light thumb sits in right half`)
          }
          // Icon fully enclosed inside thumb without clipping
          assert.ok(
            m.themeIcon.width > 0 &&
            m.themeIcon.height > 0 &&
            m.themeIcon.left >= m.themeThumb.left &&
            m.themeIcon.right <= m.themeThumb.right &&
            m.themeIcon.top >= m.themeThumb.top &&
            m.themeIcon.bottom <= m.themeThumb.bottom,
            `${label} ThemeToggle icon stays enclosed inside thumb`,
          )
        }
      }

      await resizeContext.close()
    }
    pass('ThemeToggle and LanguageSwitcher scale proportionally at 100% and 200% text-only zoom across light, dark, and forced-colors modes')

    // Narrow-viewport (320px and 390px) 200% text-only zoom verification across EN/ZH and light/dark/forced-colors modes:
    // full control bounding boxes inside viewport, zero overlap, proportional switch geometry, and real pointer + keyboard interaction
    for (const viewport of [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
    ]) {
      for (const { colorScheme, forcedColors } of [
        { colorScheme: 'light', forcedColors: 'none' },
        { colorScheme: 'dark', forcedColors: 'none' },
        { colorScheme: 'light', forcedColors: 'active' },
      ]) {
        const narrowZoomContext = await browser.newContext({
          viewport,
          colorScheme,
          forcedColors,
          reducedMotion: 'reduce',
        })
        const narrowZoomPage = await newPage(narrowZoomContext)
        collectBrowserErrors(narrowZoomPage, errors)
        await narrowZoomPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
        await narrowZoomPage.addStyleTag({ content: 'html { font-size: 200% !important; }' })

        const nzLang = languageControls(narrowZoomPage)
        const nzThemeBtn = narrowZoomPage.getByRole('button', { name: THEME_TOGGLE_NAME })
        const nzMenuBtn = narrowZoomPage.locator('button[aria-controls="mobile-navigation"]')

        const measureNarrowHeader = () => narrowZoomPage.evaluate((themeSelector) => {
          const brandLink = document.querySelector('header > div > a')
          const brandSpan = brandLink.querySelectorAll('span')[1]
          const themeBtn = document.querySelector(themeSelector)
          const themeTrack = themeBtn.querySelector(':scope > span')
          const themeThumb = themeTrack.querySelector(':scope > span')
          const themeIcon = Array.from(themeThumb.querySelectorAll('svg')).find(
            (svg) => getComputedStyle(svg).display !== 'none',
          )
          const langGroup = document.querySelector('header [role="group"][aria-label="Language"], header [role="group"][aria-label="语言"]')
          const langTrack = langGroup.querySelector(':scope > span > span')
          const langThumb = langTrack.querySelector(':scope > span')
          const enBtn = langGroup.querySelector('button[lang="en"]')
          const zhBtn = langGroup.querySelector('button[lang="zh-CN"]')
          const menuBtn = document.querySelector('button[aria-controls="mobile-navigation"]')

          const rect = (el) => {
            const r = el.getBoundingClientRect()
            return { x: r.x, y: r.y, left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }
          }

          return {
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
            innerHeight: window.innerHeight,
            brandScrollWidth: brandSpan.scrollWidth,
            brandClientWidth: brandSpan.clientWidth,
            brandScrollHeight: brandSpan.scrollHeight,
            brandClientHeight: brandSpan.clientHeight,
            brandSpanRect: rect(brandSpan),
            controls: [
              { name: 'Brand', ...rect(brandLink) },
              { name: 'ThemeToggle', ...rect(themeBtn) },
              { name: 'EN', ...rect(enBtn) },
              { name: '中文', ...rect(zhBtn) },
              { name: 'Menu', ...rect(menuBtn) },
            ],
            themeTrack: rect(themeTrack),
            themeThumb: rect(themeThumb),
            themeIcon: themeIcon ? rect(themeIcon) : null,
            langTrack: rect(langTrack),
            langThumb: rect(langThumb),
            enBtn: rect(enBtn),
            zhBtn: rect(zhBtn),
            lang: document.documentElement.lang,
          }
        }, THEME_TOGGLE_SELECTOR)

        for (const language of ['en', 'zh']) {
          // Pointer interaction: switch language via click
          await nzLang[language].click()
          await expect(narrowZoomPage.locator('html')).toHaveAttribute('lang', language === 'en' ? 'en' : 'zh-CN')
          await expect(nzLang[language]).toHaveAttribute('aria-pressed', 'true')
          await narrowZoomPage.evaluate(() => document.fonts.ready)

          const label = `${viewport.width}x${viewport.height}/${colorScheme}/forced=${forcedColors}/${language}/200%`
          const metrics = await measureNarrowHeader()

          assert.ok(
            metrics.scrollWidth <= metrics.innerWidth + 1,
            `${label}: horizontal document overflow ${JSON.stringify({ scrollWidth: metrics.scrollWidth, innerWidth: metrics.innerWidth })}`,
          )
          assert.ok(
            metrics.brandScrollWidth <= metrics.brandClientWidth + 1 &&
              metrics.brandScrollHeight <= metrics.brandClientHeight + 1 &&
              metrics.brandSpanRect.left >= 0 &&
              metrics.brandSpanRect.right <= metrics.innerWidth + 1,
            `${label}: brand label clipped or out of viewport ${JSON.stringify(metrics.brandSpanRect)}`,
          )

          for (const control of metrics.controls) {
            assert.ok(
              control.width >= 44 &&
                control.height >= 44 &&
                control.left >= 0 &&
                control.right <= metrics.innerWidth + 1 &&
                control.top >= 0 &&
                control.bottom <= metrics.innerHeight,
              `${label} ${control.name}: bounding box outside viewport or below 44px ${JSON.stringify(control)}`,
            )
          }

          for (let i = 0; i < metrics.controls.length; i += 1) {
            for (let j = i + 1; j < metrics.controls.length; j += 1) {
              const a = metrics.controls[i]
              const b = metrics.controls[j]
              const overlapsX = a.left < b.right - 1 && a.right > b.left + 1
              const overlapsY = a.top < b.bottom - 1 && a.bottom > b.top + 1
              assert.ok(
                !(overlapsX && overlapsY),
                `${label}: controls overlap (${a.name} vs ${b.name}): ${JSON.stringify({ a, b })}`,
              )
            }
          }

          // Proportional switch geometry on narrow 200% zoom viewport
          assert.ok(
            metrics.themeIcon &&
              metrics.themeIcon.left >= metrics.themeThumb.left &&
              metrics.themeIcon.right <= metrics.themeThumb.right &&
              metrics.themeIcon.top >= metrics.themeThumb.top &&
              metrics.themeIcon.bottom <= metrics.themeThumb.bottom,
            `${label}: ThemeToggle icon not enclosed in thumb`,
          )
          const activeLangBtn = language === 'en' ? metrics.enBtn : metrics.zhBtn
          assert.ok(
            metrics.langThumb.left >= activeLangBtn.left - 1 &&
              metrics.langThumb.right <= activeLangBtn.right + 1 &&
              metrics.langThumb.width >= activeLangBtn.width * 0.85,
            `${label}: LanguageSwitcher thumb misaligned in ${language}`,
          )

          // Pointer interaction: toggle ThemeToggle and verify state flips and restores
          const initialThemePressed = await nzThemeBtn.getAttribute('aria-pressed')
          await nzThemeBtn.click()
          await expect(nzThemeBtn).toHaveAttribute('aria-pressed', initialThemePressed === 'true' ? 'false' : 'true')

          // Keyboard interaction: toggle ThemeToggle back with Space
          await nzThemeBtn.focus()
          await narrowZoomPage.keyboard.press('Space')
          await expect(nzThemeBtn).toHaveAttribute('aria-pressed', initialThemePressed)

          // Keyboard interaction: switch language to the other locale with Enter and switch back
          const otherLang = language === 'en' ? 'zh' : 'en'
          await nzLang[otherLang].focus()
          await narrowZoomPage.keyboard.press('Enter')
          await expect(narrowZoomPage.locator('html')).toHaveAttribute('lang', otherLang === 'en' ? 'en' : 'zh-CN')
          await nzLang[language].focus()
          await narrowZoomPage.keyboard.press('Space')
          await expect(narrowZoomPage.locator('html')).toHaveAttribute('lang', language === 'en' ? 'en' : 'zh-CN')

          // Pointer + keyboard interaction: open mobile drawer via click and close via Escape
          await nzMenuBtn.click()
          await expect(narrowZoomPage.locator('#mobile-navigation')).toHaveAttribute('data-state', 'open')
          await narrowZoomPage.keyboard.press('Escape')
          await expect(narrowZoomPage.locator('#mobile-navigation')).toHaveAttribute('data-state', 'closed')
        }

        await narrowZoomContext.close()
      }
    }
    pass('320px and 390px viewports at 200% text-only zoom keep all header controls inside viewport without overlap and support pointer and keyboard interaction across EN/ZH and light/dark/forced-colors')

    // Saved-language/theme pre-hydration geometry with client bundles blocked at 100% (16px) and 200% (32px) text-only zoom
    for (const { savedTheme, osColorScheme } of [
      { savedTheme: 'dark', osColorScheme: 'light' },
      { savedTheme: 'light', osColorScheme: 'dark' },
    ]) {
      for (const rootPx of [16, 32]) {
        const preHydrationZoomContext = await browser.newContext({
          viewport: { width: 1280, height: 800 },
          colorScheme: osColorScheme,
        })
        await preHydrationZoomContext.addInitScript(({ theme }) => {
          localStorage.setItem('theme', theme)
          localStorage.setItem('language', 'zh')
        }, { theme: savedTheme })
        const preHydrationZoomPage = await newPage(preHydrationZoomContext)
        await preHydrationZoomPage.clock.install()
        await preHydrationZoomPage.route(/\/_next\/.*\.js(?:\?.*)?$/, (route) => route.abort())
        await preHydrationZoomPage.goto(`${baseURL}/`, { waitUntil: 'load' })
        await preHydrationZoomPage.evaluate((px) => {
          document.documentElement.style.fontSize = `${px}px`
        }, rootPx)

        const label = `blocked-bundles/savedTheme=${savedTheme}/os=${osColorScheme}/${rootPx}px`
        const measurePreHydration = () => preHydrationZoomPage.evaluate((themeSelector) => {
          const themeBtn = document.querySelector(themeSelector)
          const themeTrack = themeBtn.querySelector(':scope > span')
          const themeThumb = themeTrack.querySelector(':scope > span')
          const themeSvgs = Array.from(themeThumb.querySelectorAll('svg'))
          const visibleThemeIcon = themeSvgs.find((svg) => getComputedStyle(svg).display !== 'none')

          const langGroup = document.querySelector('header [data-language-switcher], header [role="group"][aria-label="Language"], header [role="group"][aria-label="语言"]')
          const langTrack = langGroup.querySelector(':scope > span > span')
          const langThumb = langTrack.querySelector('.lang-switch-thumb')
          const enBtn = langGroup.querySelector('button[lang="en"]')
          const zhBtn = langGroup.querySelector('button[lang="zh-CN"]')
          const main = document.querySelector('main')

          const rect = (el) => {
            const r = el.getBoundingClientRect()
            return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }
          }

          return {
            lang: document.documentElement.lang,
            hasPending: document.documentElement.hasAttribute('data-lang-pending'),
            isDarkClass: document.documentElement.classList.contains('dark'),
            mainVisibility: main ? getComputedStyle(main).visibility : null,
            themeTrack: rect(themeTrack),
            themeThumb: rect(themeThumb),
            themeThumbX: new DOMMatrixReadOnly(getComputedStyle(themeThumb).transform).m41,
            themeTransitionProperty: getComputedStyle(themeThumb).transitionProperty,
            themeTransitionDuration: getComputedStyle(themeThumb).transitionDuration,
            themeIconDisplays: themeSvgs.map((svg) => getComputedStyle(svg).display),
            themeIcon: visibleThemeIcon ? rect(visibleThemeIcon) : null,
            enFontSize: parseFloat(getComputedStyle(enBtn).fontSize),
            zhFontSize: parseFloat(getComputedStyle(zhBtn).fontSize),
            langTrack: rect(langTrack),
            langThumb: rect(langThumb),
            langThumbX: new DOMMatrixReadOnly(getComputedStyle(langThumb).transform).m41,
            enBtn: rect(enBtn),
            zhBtn: rect(zhBtn),
          }
        }, THEME_TOGGLE_SELECTOR)

        const beforeTimeout = await measurePreHydration()
        assert.equal(beforeTimeout.lang, 'zh-CN', `${label} html[lang] must be zh-CN before hydration`)
        assert.equal(beforeTimeout.hasPending, false, `${label} data-lang-pending must not be set`)
        assert.equal(beforeTimeout.isDarkClass, savedTheme === 'dark', `${label} html.dark must match savedTheme=${savedTheme}`)
        assert.equal(beforeTimeout.mainVisibility, 'visible', `${label} main must be immediately visible before hydration`)

        const expectedLangFontPx = rootPx * 0.8125
        assert.ok(Math.abs(beforeTimeout.enFontSize - expectedLangFontPx) < 0.5, `${label} EN font-size expected ${expectedLangFontPx}px, got ${beforeTimeout.enFontSize}px`)
        assert.ok(Math.abs(beforeTimeout.zhFontSize - expectedLangFontPx) < 0.5, `${label} ZH font-size expected ${expectedLangFontPx}px, got ${beforeTimeout.zhFontSize}px`)

        // LanguageSwitcher thumb positioned proportionally on 中文 before hydration
        const langTopGap = beforeTimeout.langThumb.top - beforeTimeout.langTrack.top
        const langBottomGap = beforeTimeout.langTrack.bottom - beforeTimeout.langThumb.bottom
        assert.ok(Math.abs(langTopGap - langBottomGap) <= 1.5, `${label} LanguageSwitcher thumb vertically centered (top=${langTopGap}, bottom=${langBottomGap})`)
        assert.ok(
          beforeTimeout.langThumb.width > 0 && Math.abs(beforeTimeout.langThumbX - beforeTimeout.langThumb.width) <= 1,
          `${label} LanguageSwitcher thumb must translate by 100% of its width before hydration (x=${beforeTimeout.langThumbX}, w=${beforeTimeout.langThumb.width})`,
        )
        assert.ok(
          beforeTimeout.langThumb.left >= beforeTimeout.zhBtn.left - 1 && beforeTimeout.langThumb.right <= beforeTimeout.zhBtn.right + 1,
          `${label} LanguageSwitcher thumb sits inside ZH half before hydration`,
        )
        assert.ok(
          beforeTimeout.langThumb.width >= beforeTimeout.zhBtn.width * 0.85,
          `${label} LanguageSwitcher thumb fills ZH half before hydration`,
        )

        // ThemeToggle proportional geometry and dark/light state before hydration
        const expectedTrackWidth = rootPx * 3.25
        const expectedTrackHeight = rootPx * 1.75
        assert.ok(Math.abs(beforeTimeout.themeTrack.width - expectedTrackWidth) <= 1.5, `${label} ThemeToggle track width expected ~${expectedTrackWidth}, got ${beforeTimeout.themeTrack.width}`)
        assert.ok(Math.abs(beforeTimeout.themeTrack.height - expectedTrackHeight) <= 1.5, `${label} ThemeToggle track height expected ~${expectedTrackHeight}, got ${beforeTimeout.themeTrack.height}`)
        const themeTopGap = beforeTimeout.themeThumb.top - beforeTimeout.themeTrack.top
        const themeBottomGap = beforeTimeout.themeTrack.bottom - beforeTimeout.themeThumb.bottom
        assert.ok(Math.abs(themeTopGap - themeBottomGap) <= 1.5, `${label} ThemeToggle thumb vertically centered (top=${themeTopGap}, bottom=${themeBottomGap})`)
        assert.equal(beforeTimeout.themeTransitionDuration, '0s', `${label} ThemeToggle thumb must not animate before hydration (duration=${beforeTimeout.themeTransitionDuration}, property=${beforeTimeout.themeTransitionProperty})`)
        assert.notEqual(beforeTimeout.themeTransitionProperty, 'transform', `${label} ThemeToggle thumb must not have transition-transform before hydration`)

        const trackMidX = (beforeTimeout.themeTrack.left + beforeTimeout.themeTrack.right) / 2
        if (savedTheme === 'dark') {
          assert.ok(Math.abs(beforeTimeout.themeThumbX) < 0.5, `${label} dark ThemeToggle thumb must start at x=0 before hydration (x=${beforeTimeout.themeThumbX})`)
          assert.ok(beforeTimeout.themeThumb.right <= trackMidX + 1.5, `${label} dark ThemeToggle thumb sits in left half before hydration`)
          assert.deepEqual(beforeTimeout.themeIconDisplays, ['block', 'none'], `${label} dark ThemeToggle shows Moon and hides Sun before hydration`)
        } else {
          assert.ok(
            beforeTimeout.themeThumb.width > 0 && Math.abs(beforeTimeout.themeThumbX - beforeTimeout.themeThumb.width) <= 1,
            `${label} light ThemeToggle thumb must start at x=100% of thumb width before hydration (x=${beforeTimeout.themeThumbX}, w=${beforeTimeout.themeThumb.width})`,
          )
          assert.ok(beforeTimeout.themeThumb.left >= trackMidX - 1.5, `${label} light ThemeToggle thumb sits in right half before hydration`)
          assert.deepEqual(beforeTimeout.themeIconDisplays, ['none', 'block'], `${label} light ThemeToggle shows Sun and hides Moon before hydration`)
        }
        assert.ok(
          beforeTimeout.themeIcon &&
          beforeTimeout.themeIcon.width > 0 &&
          beforeTimeout.themeIcon.height > 0 &&
          beforeTimeout.themeIcon.left >= beforeTimeout.themeThumb.left &&
          beforeTimeout.themeIcon.right <= beforeTimeout.themeThumb.right &&
          beforeTimeout.themeIcon.top >= beforeTimeout.themeThumb.top &&
          beforeTimeout.themeIcon.bottom <= beforeTimeout.themeThumb.bottom,
          `${label} ThemeToggle visible icon stays enclosed inside thumb before hydration`,
        )

        // Advance past the old 350ms window and verify Chinese SSR + ZH thumb + saved theme all persist without reverting
        await preHydrationZoomPage.clock.runFor(400)
        const afterTimeout = await measurePreHydration()
        assert.equal(afterTimeout.hasPending, false, `${label} data-lang-pending remains unset after 400ms`)
        assert.equal(afterTimeout.lang, 'zh-CN', `${label} html[lang="zh-CN"] persists without failsafe revert`)
        assert.equal(afterTimeout.mainVisibility, 'visible', `${label} main content remains visible`)
        assert.ok(
          afterTimeout.langThumb.width > 0 && Math.abs(afterTimeout.langThumbX - afterTimeout.langThumb.width) <= 1,
          `${label} LanguageSwitcher thumb remains on 中文 (x=100% of thumb width)`,
        )
        assert.ok(
          afterTimeout.langThumb.left >= afterTimeout.zhBtn.left - 1 && afterTimeout.langThumb.right <= afterTimeout.zhBtn.right + 1,
          `${label} LanguageSwitcher thumb stays inside ZH half`,
        )
        assert.equal(afterTimeout.isDarkClass, savedTheme === 'dark', `${label} savedTheme=${savedTheme} persists after 400ms`)

        await preHydrationZoomContext.close()
      }
    }
    pass('saved language and theme preserve proportional pre-hydration switch geometry and immediate Chinese visibility with client bundles blocked at 100% and 200% text-only zoom')

    // Harmonized cross-page separators, hover surfaces, lightbox corners, mobile badge alignment, and resume alignment
    {
      const visualContext = await browser.newContext({ viewport: { width: 1280, height: 800 } })
      const visualPage = await newPage(visualContext)
      collectBrowserErrors(visualPage, errors)

      // 1. Blog post middots and rounded inline lightbox image across light and dark modes
      for (const theme of ['light', 'dark']) {
        await visualPage.addInitScript((saved) => {
          localStorage.setItem('theme', saved)
          localStorage.setItem('language', 'en')
        }, theme)
        await visualPage.goto(`${baseURL}/blogs/codex-remote-guide`, { waitUntil: 'load' })
        await visualPage.waitForSelector('article figure img')
        await expect(visualPage.locator('article figure figcaption')).not.toContainText(/Click to zoom|点击放大/)

        const postMetrics = await visualPage.evaluate(() => {
          const middots = Array.from(document.querySelectorAll('article > p span[aria-hidden="true"]'))
            .filter((el) => el.textContent === '·')
            .map((el) => {
              const cs = getComputedStyle(el)
              const bodyBg = getComputedStyle(document.body).backgroundColor
              return {
                className: el.className,
                color: cs.color,
                bg: bodyBg,
              }
            })

          const figure = document.querySelector('article figure')
          const trigger = figure?.querySelector('button[type="button"]')
          const img = trigger?.querySelector('img')
          const floatingBadgeCount = trigger ? trigger.querySelectorAll(':scope > span').length : -1
          const figcaption = figure?.querySelector('figcaption')
          const captionSpans = figcaption ? Array.from(figcaption.querySelectorAll(':scope > span')) : []
          const sourceCaption = captionSpans[0] || null
          const zoomCue = captionSpans.find((el) => /Click to zoom|点击放大/.test(el.textContent || '')) || null
          const triggerCs = trigger ? getComputedStyle(trigger) : null
          const figureCs = figure ? getComputedStyle(figure) : null
          const frameCs = trigger?.parentElement ? getComputedStyle(trigger.parentElement) : null
          const captionCs = figcaption ? getComputedStyle(figcaption) : null
          const imgCs = img ? getComputedStyle(img) : null
          const figureRect = figure ? figure.getBoundingClientRect() : null
          const triggerRect = trigger ? trigger.getBoundingClientRect() : null
          const imgRect = img ? img.getBoundingClientRect() : null
          const captionRect = figcaption ? figcaption.getBoundingClientRect() : null

          return {
            middots,
            floatingBadgeCount,
            triggerPadding: triggerCs ? [triggerCs.paddingTop, triggerCs.paddingRight, triggerCs.paddingBottom, triggerCs.paddingLeft] : null,
            figureBorders: figureCs ? [figureCs.borderTopWidth, figureCs.borderRightWidth, figureCs.borderBottomWidth, figureCs.borderLeftWidth] : null,
            figureShadow: figureCs?.boxShadow ?? null,
            figureBackground: figureCs?.backgroundColor ?? null,
            frameBackground: frameCs?.backgroundColor ?? null,
            captionBackground: captionCs?.backgroundColor ?? null,
            captionBorders: captionCs ? [captionCs.borderTopWidth, captionCs.borderRightWidth, captionCs.borderBottomWidth, captionCs.borderLeftWidth] : null,
            imgPadding: imgCs ? [imgCs.paddingTop, imgCs.paddingRight, imgCs.paddingBottom, imgCs.paddingLeft] : null,
            imgBorderRadius: imgCs ? parseFloat(imgCs.borderTopLeftRadius) : 0,
            figureRect: figureRect ? { left: figureRect.left, right: figureRect.right, top: figureRect.top, bottom: figureRect.bottom } : null,
            triggerRect: triggerRect ? { left: triggerRect.left, right: triggerRect.right, top: triggerRect.top, bottom: triggerRect.bottom } : null,
            imgRect: imgRect ? { left: imgRect.left, right: imgRect.right, top: imgRect.top, bottom: imgRect.bottom } : null,
            captionRect: captionRect ? { left: captionRect.left, right: captionRect.right, top: captionRect.top, bottom: captionRect.bottom } : null,
            hasZoomCue: Boolean(zoomCue),
            captionHasZoomIcon: Boolean(figcaption?.querySelector('svg[aria-hidden="true"]')),
            figcaptionLang: figcaption?.getAttribute('lang') ?? null,
            sourceCaptionLang: sourceCaption?.getAttribute('lang') ?? null,
            sourceCaptionText: sourceCaption?.textContent?.trim() ?? '',
          }
        })

        assert.ok(postMetrics.middots.length >= 1, `expected metadata middots on /blogs/codex-remote-guide (${theme})`)
        for (const m of postMetrics.middots) {
          assert.match(m.className, /\btext-muted-foreground\/50\b/, `middot must use text-muted-foreground/50 (${theme})`)
          assert.doesNotMatch(m.className, /\btext-border\b/, `middot must not use text-border (${theme})`)
          const { ratio } = computeCompositedContrast(m.color, [m.bg])
          assert.ok(ratio >= 2.0, `middot contrast in ${theme} expected >= 2.0, got ${ratio.toFixed(2)}`)
        }

        assert.equal(postMetrics.floatingBadgeCount, 0, `inline image must not render a floating zoom badge overlay (${theme})`)
        assert.deepEqual(postMetrics.triggerPadding, ['0px', '0px', '0px', '0px'], `lightbox trigger must not pad around the image (${theme})`)
        assert.deepEqual(postMetrics.figureBorders, ['0px', '0px', '0px', '0px'], `outer figure must have no border (${theme})`)
        assert.equal(postMetrics.figureShadow, 'none', `outer figure must have no shadow (${theme})`)
        assert.equal(postMetrics.figureBackground, 'rgba(0, 0, 0, 0)', `outer figure must have no card background (${theme})`)
        assert.equal(postMetrics.frameBackground, 'rgba(0, 0, 0, 0)', `image wrapper must have no card background (${theme})`)
        assert.equal(postMetrics.captionBackground, 'rgba(0, 0, 0, 0)', `caption must have no card background (${theme})`)
        assert.deepEqual(postMetrics.captionBorders, ['0px', '0px', '0px', '0px'], `caption must have no border (${theme})`)
        assert.deepEqual(postMetrics.imgPadding, ['0px', '0px', '0px', '0px'], `lightbox inline img must have 0px padding (${theme})`)
        assert.equal(postMetrics.imgBorderRadius, 8, `lightbox inline img must have 8px rounded-lg radius (${theme})`)
        assert.ok(
          postMetrics.triggerRect &&
          postMetrics.imgRect &&
          Math.abs(postMetrics.imgRect.left - postMetrics.triggerRect.left) <= 1 &&
          Math.abs(postMetrics.imgRect.right - postMetrics.triggerRect.right) <= 1 &&
          Math.abs(postMetrics.imgRect.top - postMetrics.triggerRect.top) <= 1 &&
          Math.abs(postMetrics.imgRect.bottom - postMetrics.triggerRect.bottom) <= 1,
          `inline image must fill the unpadded trigger without an outer frame (${theme})`,
        )
        assert.ok(
          postMetrics.figureRect &&
          postMetrics.imgRect &&
          postMetrics.captionRect &&
          postMetrics.captionRect.left >= postMetrics.figureRect.left &&
          postMetrics.captionRect.right <= postMetrics.figureRect.right &&
          postMetrics.captionRect.top >= postMetrics.imgRect.bottom &&
          postMetrics.captionRect.bottom <= postMetrics.figureRect.bottom,
          `source figcaption must sit below the inline image inside the figure bounds (${theme})`,
        )
        assert.equal(postMetrics.captionHasZoomIcon, false, `figcaption must omit the zoom cue icon (${theme})`)
        assert.equal(postMetrics.hasZoomCue, false, `figcaption must omit the zoom cue text (${theme})`)
        assert.equal(postMetrics.figcaptionLang, null, `figcaption must not override article content language (${theme})`)
        assert.ok(postMetrics.sourceCaptionText.length > 0, `expected non-empty source caption in figcaption (${theme})`)
        assert.equal(postMetrics.sourceCaptionLang, null, `source caption must inherit article content language (${theme})`)
      }

      // 2. ListEntry hover-gated classes and rounded-lg radius on /blogs and /projects
      for (const route of ['/blogs', '/projects']) {
        await visualPage.goto(`${baseURL}${route}`, { waitUntil: 'load' })
        const entryStyles = await visualPage.evaluate(() => {
          return Array.from(document.querySelectorAll('main ul li > a')).map((a) => {
            const cs = getComputedStyle(a)
            return {
              className: a.className,
              borderRadius: parseFloat(cs.borderTopLeftRadius),
              transitionDuration: cs.transitionDuration,
            }
          })
        })
        assert.ok(entryStyles.length >= 1, `expected ListEntry links on ${route}`)
        for (const entry of entryStyles) {
          assert.equal(entry.borderRadius, 8, `ListEntry on ${route} must have 8px (rounded-lg) radius`)
          assert.equal(entry.transitionDuration, '0.15s', `ListEntry on ${route} must use 150ms transition`)
          assert.ok(
            entry.className.includes('[@media(hover:hover)]:hover:bg-secondary/50'),
            `ListEntry on ${route} must gate hover surface with [@media(hover:hover)]`,
          )
        }
      }

      // 3. Resume Honors weight hierarchy and Skills baseline alignment
      await visualPage.goto(`${baseURL}/resume`, { waitUntil: 'load' })
      const resumeMetrics = await visualPage.evaluate(() => {
        const honorItems = Array.from(document.querySelectorAll('main section ul li')).filter((li) => li.querySelector('h3'))
        const honors = honorItems.map((li) => {
          const h3 = li.querySelector('h3')
          const p = li.querySelector('p')
          return {
            titleWeight: h3 ? getComputedStyle(h3).fontWeight : null,
            distinctionWeight: p ? getComputedStyle(p).fontWeight : null,
          }
        })
        const skillRows = Array.from(document.querySelectorAll('main dl > div')).map((row) => ({
          alignItems: getComputedStyle(row).alignItems,
        }))
        return { honors, skillRows }
      })
      assert.ok(resumeMetrics.honors.length >= 1, 'expected Honors rows on /resume')
      for (const honor of resumeMetrics.honors) {
        assert.equal(honor.titleWeight, '500', 'Honor heading must have font-weight 500 (font-medium)')
        if (honor.distinctionWeight !== null) {
          assert.equal(honor.distinctionWeight, '400', 'Honor distinction must have font-weight 400 (normal)')
        }
      }
      assert.ok(resumeMetrics.skillRows.length >= 1, 'expected Skills rows on /resume')
      for (const row of resumeMetrics.skillRows) {
        assert.equal(row.alignItems, 'baseline', 'Skills grid row must use align-items: baseline')
      }

      await visualContext.close()

      // 4. Mobile 390x844 wrapped badge alignment on /blogs
      const mobileBadgeContext = await browser.newContext({ viewport: { width: 390, height: 844 } })
      await mobileBadgeContext.addInitScript(() => {
        localStorage.setItem('language', 'en')
      })
      const mobileBadgePage = await newPage(mobileBadgeContext)
      collectBrowserErrors(mobileBadgePage, errors)
      await mobileBadgePage.goto(`${baseURL}/blogs`, { waitUntil: 'load' })
      await mobileBadgePage.waitForSelector('#blogs-results time')

      const mobileBadgeMetrics = await mobileBadgePage.evaluate(() => {
        const entry = document.querySelector('#blogs-results li a')
        const time = entry?.querySelector('time')
        const badge = Array.from(entry?.querySelectorAll('span') || []).find((el) => el.textContent?.trim() === 'Chinese only')
        if (!time || !badge) return null
        const timeRect = time.getBoundingClientRect()
        const badgeRect = badge.getBoundingClientRect()
        const badgeCs = getComputedStyle(badge)
        return {
          timeLeft: timeRect.left,
          badgeLeft: badgeRect.left,
          badgeTop: badgeRect.top,
          timeBottom: timeRect.bottom,
          badgeMarginLeft: parseFloat(badgeCs.marginLeft),
          badgePaddingTop: parseFloat(badgeCs.paddingTop),
          badgePaddingBottom: parseFloat(badgeCs.paddingBottom),
          badgeScrollHeight: badge.scrollHeight,
          badgeClientHeight: badge.clientHeight,
        }
      })
      assert.ok(mobileBadgeMetrics, 'expected Chinese only badge on /blogs at 390px')
      assert.equal(mobileBadgeMetrics.badgeMarginLeft, 0, 'mobile language badge must not have left margin')
      assert.ok(mobileBadgeMetrics.badgePaddingTop >= 4 && mobileBadgeMetrics.badgePaddingBottom >= 4, 'mobile language badge must have >= 4px vertical padding (py-1)')
      assert.ok(mobileBadgeMetrics.badgeScrollHeight <= mobileBadgeMetrics.badgeClientHeight + 1, 'mobile language badge text must not clip vertically')
      if (mobileBadgeMetrics.badgeTop >= mobileBadgeMetrics.timeBottom - 1) {
        assert.ok(
          Math.abs(mobileBadgeMetrics.badgeLeft - mobileBadgeMetrics.timeLeft) <= 1,
          `wrapped mobile language badge left (${mobileBadgeMetrics.badgeLeft}) must align with date column (${mobileBadgeMetrics.timeLeft})`,
        )
      }

      await mobileBadgeContext.close()
    }
    pass('cross-page middots, rounded lightbox images, hover-gated list rows, wrapped mobile badges, and resume typography/baseline alignment are harmonized')

    // Mobile homepage fold checks: 390x844 and 375x812 in EN and ZH must fit with 0px vertical overflow,
    // 100% visible footer text, single-line EN heading, and >=44px social link touch targets on coarse pointers.
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 375, height: 812 },
    ]) {
      for (const pointer of [
        { name: 'coarse', hasTouch: true, isMobile: true },
        { name: 'fine', hasTouch: false, isMobile: false },
      ]) {
        const foldContext = await browser.newContext({
          viewport,
          hasTouch: pointer.hasTouch,
          isMobile: pointer.isMobile,
        })
        const foldPage = await newPage(foldContext)
        collectBrowserErrors(foldPage, errors)
        await foldPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
        const foldLang = languageControls(foldPage)

        for (const language of ['en', 'zh']) {
          await foldLang[language].click()
          await expect(foldPage.locator('html')).toHaveAttribute('lang', language === 'en' ? 'en' : 'zh-CN')
          await foldPage.evaluate(() => document.fonts.ready)

          const label = `mobile-fold/${viewport.width}x${viewport.height}/${pointer.name}/${language}`
          const metrics = await foldPage.evaluate(() => {
            const h1 = document.querySelector('main h1')
            const h1Style = h1 ? getComputedStyle(h1) : null
            const h1Rect = h1 ? h1.getBoundingClientRect() : null
            const footer = document.querySelector('footer')
            const footerRect = footer ? footer.getBoundingClientRect() : null
            const footerParagraphs = Array.from(document.querySelectorAll('footer p')).map((p) => {
              const r = p.getBoundingClientRect()
              return {
                text: (p.textContent || '').trim(),
                top: r.top,
                bottom: r.bottom,
                left: r.left,
                right: r.right,
                width: r.width,
                height: r.height,
              }
            })
            const socialLinks = Array.from(document.querySelectorAll('main ul a')).map((a) => {
              const r = a.getBoundingClientRect()
              return {
                href: a.getAttribute('href'),
                width: r.width,
                height: r.height,
              }
            })

            return {
              innerWidth: window.innerWidth,
              innerHeight: window.innerHeight,
              scrollWidth: document.documentElement.scrollWidth,
              scrollHeight: document.documentElement.scrollHeight,
              h1Height: h1Rect ? h1Rect.height : 0,
              h1LineHeight: h1Style ? parseFloat(h1Style.lineHeight) : 0,
              footerRect: footerRect
                ? { top: footerRect.top, bottom: footerRect.bottom, height: footerRect.height }
                : null,
              footerParagraphs,
              socialLinks,
            }
          })

          assert.ok(
            metrics.scrollHeight <= metrics.innerHeight,
            `${label}: vertical overflow (${metrics.scrollHeight} > ${metrics.innerHeight})`,
          )
          assert.ok(
            metrics.scrollWidth <= metrics.innerWidth + 1,
            `${label}: horizontal overflow (${metrics.scrollWidth} > ${metrics.innerWidth})`,
          )
          assert.ok(
            metrics.footerRect && metrics.footerRect.top >= 0 && metrics.footerRect.bottom <= metrics.innerHeight + 0.5,
            `${label}: footer clipped below fold ${JSON.stringify(metrics.footerRect)} (viewport=${metrics.innerHeight})`,
          )
          assert.equal(metrics.footerParagraphs.length, 2, `${label}: expected 2 footer text paragraphs`)
          for (const paragraph of metrics.footerParagraphs) {
            assert.ok(
              paragraph.text.length > 0 &&
                paragraph.width > 0 &&
                paragraph.height > 0 &&
                paragraph.top >= 0 &&
                paragraph.bottom <= metrics.innerHeight + 0.5 &&
                paragraph.left >= 0 &&
                paragraph.right <= metrics.innerWidth + 1,
              `${label}: footer text not 100% visible ${JSON.stringify(paragraph)}`,
            )
          }
          if (language === 'en') {
            assert.ok(
              metrics.h1LineHeight > 0 && metrics.h1Height <= metrics.h1LineHeight * 1.5,
              `${label}: EN h1 wrapped onto multiple lines (height=${metrics.h1Height}, lineHeight=${metrics.h1LineHeight})`,
            )
          }
          assert.equal(metrics.socialLinks.length, 5, `${label}: expected 5 social links`)
          if (pointer.hasTouch) {
            for (const link of metrics.socialLinks) {
              assert.ok(
                link.height >= 44,
                `${label}: coarse-pointer social link below 44px tall ${JSON.stringify(link)}`,
              )
            }
          }
        }

        await foldContext.close()
      }
    }

    // Desktop 1280x800 homepage layout stays unchanged (sm:/md: padding, avatar, and heading sizes preserved)
    const desktopFoldContext = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const desktopFoldPage = await newPage(desktopFoldContext)
    collectBrowserErrors(desktopFoldPage, errors)
    await desktopFoldPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    await desktopFoldPage.evaluate(() => document.fonts.ready)
    const desktopMetrics = await desktopFoldPage.evaluate(() => {
      const main = document.querySelector('main')
      const mainStyle = getComputedStyle(main)
      const footerInner = document.querySelector('footer > div')
      const footerStyle = getComputedStyle(footerInner)
      const h1 = document.querySelector('main h1')
      const h1Style = getComputedStyle(h1)
      const avatarImg = document.querySelector('main img')
      const avatarRect = avatarImg.getBoundingClientRect()
      return {
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        scrollWidth: document.documentElement.scrollWidth,
        scrollHeight: document.documentElement.scrollHeight,
        mainPaddingTop: parseFloat(mainStyle.paddingTop),
        mainPaddingBottom: parseFloat(mainStyle.paddingBottom),
        footerPaddingTop: parseFloat(footerStyle.paddingTop),
        footerPaddingBottom: parseFloat(footerStyle.paddingBottom),
        h1FontSize: parseFloat(h1Style.fontSize),
        avatarWidth: avatarRect.width,
        avatarHeight: avatarRect.height,
      }
    })
    assert.ok(
      desktopMetrics.scrollHeight <= desktopMetrics.innerHeight,
      `desktop 1280x800: unexpected vertical overflow ${JSON.stringify(desktopMetrics)}`,
    )
    assert.ok(
      desktopMetrics.scrollWidth <= desktopMetrics.innerWidth + 1,
      `desktop 1280x800: unexpected horizontal overflow ${JSON.stringify(desktopMetrics)}`,
    )
    assert.equal(desktopMetrics.mainPaddingTop, 48, `desktop 1280x800: main sm:py-12 top padding expected 48px, got ${desktopMetrics.mainPaddingTop}`)
    assert.equal(desktopMetrics.mainPaddingBottom, 48, `desktop 1280x800: main sm:py-12 bottom padding expected 48px, got ${desktopMetrics.mainPaddingBottom}`)
    assert.equal(desktopMetrics.footerPaddingTop, 28, `desktop 1280x800: footer sm:py-7 top padding expected 28px, got ${desktopMetrics.footerPaddingTop}`)
    assert.equal(desktopMetrics.footerPaddingBottom, 28, `desktop 1280x800: footer sm:py-7 bottom padding expected 28px, got ${desktopMetrics.footerPaddingBottom}`)
    assert.equal(desktopMetrics.h1FontSize, 48, `desktop 1280x800: h1 sm:text-[3rem] expected 48px, got ${desktopMetrics.h1FontSize}`)
    assert.ok(
      Math.abs(desktopMetrics.avatarWidth - 208) <= 1 && Math.abs(desktopMetrics.avatarHeight - 208) <= 1,
      `desktop 1280x800: avatar md:h-52 md:w-52 expected 208x208, got ${desktopMetrics.avatarWidth}x${desktopMetrics.avatarHeight}`,
    )
    await desktopFoldContext.close()
    pass('mobile homepage fits above the fold at 390x844 and 375x812 in EN and ZH with 100% visible footer, 44px coarse social targets, and unchanged 1280x800 desktop layout')

    // Homepage mobile heading fluid scale: >=30px at 320px/360px/390px, single-line EN at 360px/390px,
    // 48px at 640px, and no horizontal overflow in EN or ZH.
    for (const check of [
      { width: 320, height: 568, minFontSize: 30, exactFontSize: null, expectSingleLineEn: false },
      { width: 360, height: 740, minFontSize: 30, exactFontSize: null, expectSingleLineEn: true },
      { width: 390, height: 844, minFontSize: 30, exactFontSize: null, expectSingleLineEn: true },
      { width: 640, height: 800, minFontSize: 48, exactFontSize: 48, expectSingleLineEn: true },
    ]) {
      const scaleContext = await browser.newContext({ viewport: { width: check.width, height: check.height } })
      const scalePage = await newPage(scaleContext)
      collectBrowserErrors(scalePage, errors)
      await scalePage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
      const scaleLang = languageControls(scalePage)

      for (const language of ['en', 'zh']) {
        await scaleLang[language].click()
        await expect(scalePage.locator('html')).toHaveAttribute('lang', language === 'en' ? 'en' : 'zh-CN')
        await scalePage.evaluate(() => document.fonts.ready)

        const label = `home-h1-scale/${check.width}x${check.height}/${language}`
        const metrics = await scalePage.evaluate(() => {
          const h1 = document.querySelector('main h1')
          const h1Style = h1 ? getComputedStyle(h1) : null
          const h1Rect = h1 ? h1.getBoundingClientRect() : null
          return {
            innerWidth: window.innerWidth,
            scrollWidth: document.documentElement.scrollWidth,
            fontSize: h1Style ? parseFloat(h1Style.fontSize) : 0,
            height: h1Rect ? h1Rect.height : 0,
            lineHeight: h1Style ? parseFloat(h1Style.lineHeight) : 0,
          }
        })

        assert.ok(
          metrics.scrollWidth <= metrics.innerWidth + 1,
          `${label}: horizontal overflow (${metrics.scrollWidth} > ${metrics.innerWidth})`,
        )
        assert.ok(
          metrics.fontSize >= check.minFontSize - 0.05,
          `${label}: expected h1 fontSize >= ${check.minFontSize}px, got ${metrics.fontSize}px`,
        )
        if (check.exactFontSize !== null) {
          assert.ok(
            Math.abs(metrics.fontSize - check.exactFontSize) <= 0.05,
            `${label}: expected h1 fontSize ${check.exactFontSize}px, got ${metrics.fontSize}px`,
          )
        }
        if (language === 'en' && check.expectSingleLineEn) {
          assert.ok(
            metrics.lineHeight > 0 && metrics.height <= metrics.lineHeight * 1.5,
            `${label}: EN h1 wrapped onto multiple lines (height=${metrics.height}, lineHeight=${metrics.lineHeight})`,
          )
        }
      }

      await scaleContext.close()
    }
    pass('homepage mobile h1 scales smoothly from >=30px at 320px/360px/390px to 48px at 640px with single-line EN at 360px/390px and no horizontal overflow in EN or ZH')

    for (const viewport of [
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
    ]) {
      for (const theme of ['light', 'dark']) {
        const drawerCtx = await browser.newContext({ viewport, colorScheme: theme })
        await drawerCtx.addInitScript((savedTheme) => {
          localStorage.setItem('theme', savedTheme)
          localStorage.setItem('language', 'en')
        }, theme)
        const drawerPage = await newPage(drawerCtx)
        collectBrowserErrors(drawerPage, errors)
        await drawerPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
        if (theme === 'dark') {
          await expect(drawerPage.locator('html')).toHaveClass(/\bdark\b/)
        } else {
          await expect(drawerPage.locator('html')).not.toHaveClass(/\bdark\b/)
        }

        const label = `mobile drawer ${viewport.width}x${viewport.height} ${theme}`
        const openBtn = drawerPage.getByRole('button', { name: 'Open menu', exact: true })
        const drawer = drawerPage.locator('#mobile-navigation')
        const scrim = drawerPage.locator('.mobile-navigation-scrim')

        await expect(drawer).toHaveAttribute('data-state', 'closed')
        await expect(scrim).toHaveAttribute('data-state', 'closed')
        await expect(scrim).toHaveAttribute('aria-hidden', 'true')

        await openBtn.click()
        await expect(drawer).toHaveAttribute('data-state', 'open')
        await expect(scrim).toHaveAttribute('data-state', 'open')
        await expect.poll(() => drawerPage.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.mobile-navigation-scrim')).opacity))).toBe(1)

        const metrics = await drawerPage.evaluate(() => {
          const probe = (colorExpr) => {
            const el = document.createElement('span')
            el.style.color = colorExpr
            document.body.appendChild(el)
            const resolved = getComputedStyle(el).color
            el.remove()
            return resolved
          }
          const headerEl = document.querySelector('header.site-header')
          const surfaceEl = document.querySelector('#mobile-navigation > div > div')
          const scrimEl = document.querySelector('.mobile-navigation-scrim')
          const activeLink = document.querySelector('#mobile-navigation a[aria-current="page"]')
          const inactiveLink = document.querySelector('#mobile-navigation a:not([aria-current="page"])')
          const headerStyle = getComputedStyle(headerEl)
          const surfaceStyle = getComputedStyle(surfaceEl)
          const scrimStyle = getComputedStyle(scrimEl)
          const activeBefore = getComputedStyle(activeLink, '::before')
          const inactiveBefore = getComputedStyle(inactiveLink, '::before')
          return {
            bodyBg: getComputedStyle(document.body).backgroundColor,
            surfaceBg: surfaceStyle.backgroundColor,
            surfaceBorderBottomWidth: surfaceStyle.borderBottomWidth,
            surfaceBorderBottomStyle: surfaceStyle.borderBottomStyle,
            surfaceBorderBottomColor: surfaceStyle.borderBottomColor,
            expectedPopover: probe('hsl(var(--popover) / 0.98)'),
            expectedRuleStrong: probe('hsl(var(--rule-strong))'),
            expectedAccentInk: probe('hsl(var(--accent-ink))'),
            headerZIndex: Number(headerStyle.zIndex),
            scrimZIndex: Number(scrimStyle.zIndex),
            scrimPosition: scrimStyle.position,
            scrimBg: scrimStyle.backgroundColor,
            scrimVisibility: scrimStyle.visibility,
            scrimPointerEvents: scrimStyle.pointerEvents,
            scrimTabIndex: scrimEl.tabIndex,
            drawerBottom: document.getElementById('mobile-navigation').getBoundingClientRect().bottom,
            activeCueContent: activeBefore.content,
            activeCueWidth: activeBefore.borderLeftWidth,
            activeCueStyle: activeBefore.borderLeftStyle,
            activeCueColor: activeBefore.borderLeftColor,
            inactiveCueContent: inactiveBefore.content,
          }
        })

        assert.equal(metrics.surfaceBg, metrics.expectedPopover, `${label}: drawer surface should use --popover/[0.98], got ${metrics.surfaceBg}`)
        if (theme === 'dark') {
          assert.notEqual(metrics.surfaceBg, metrics.bodyBg, `${label}: dark drawer surface should elevate above --background`)
        }
        assert.equal(metrics.surfaceBorderBottomWidth, '1px', `${label}: drawer bottom border width`)
        assert.equal(metrics.surfaceBorderBottomStyle, 'solid', `${label}: drawer bottom border style`)
        assert.equal(metrics.surfaceBorderBottomColor, metrics.expectedRuleStrong, `${label}: drawer bottom border should use --rule-strong`)
        assert.equal(metrics.scrimPosition, 'fixed', `${label}: scrim position`)
        assert.ok(metrics.scrimZIndex < metrics.headerZIndex, `${label}: scrim z-index (${metrics.scrimZIndex}) must sit below header (${metrics.headerZIndex})`)
        assert.equal(metrics.scrimVisibility, 'visible', `${label}: scrim visible when open`)
        assert.equal(metrics.scrimPointerEvents, 'auto', `${label}: scrim interactive when open`)
        assert.ok(metrics.scrimTabIndex < 0, `${label}: scrim must not be keyboard focusable`)
        const scrimRgba = parseRgba(metrics.scrimBg)
        assert.ok(scrimRgba && scrimRgba[3] > 0 && scrimRgba[3] < 1, `${label}: scrim background should be semi-transparent, got ${metrics.scrimBg}`)
        assert.notEqual(metrics.activeCueContent, 'none', `${label}: active mobile link should render ::before cue`)
        assert.equal(metrics.activeCueWidth, '2px', `${label}: active mobile link cue should be 2px wide`)
        assert.equal(metrics.activeCueStyle, 'solid', `${label}: active mobile link cue should be solid`)
        assert.equal(metrics.activeCueColor, metrics.expectedAccentInk, `${label}: active mobile link cue should use --accent-ink`)
        assert.equal(metrics.inactiveCueContent, 'none', `${label}: inactive mobile link should not render ::before cue`)

        const clickY = Math.min(viewport.height - 20, Math.ceil(metrics.drawerBottom) + 40)
        await scrim.click({ position: { x: 20, y: clickY } })
        await expect(drawer).toHaveAttribute('data-state', 'closed')
        await expect(scrim).toHaveAttribute('data-state', 'closed')

        await openBtn.click()
        await expect(drawer).toHaveAttribute('data-state', 'open')
        await drawerPage.keyboard.press('Escape')
        await expect(drawer).toHaveAttribute('data-state', 'closed')
        await expect(scrim).toHaveAttribute('data-state', 'closed')
        await expect(openBtn).toBeFocused()

        await openBtn.click()
        await expect(scrim).toHaveAttribute('data-state', 'open')
        await drawerPage.emulateMedia({ media: 'print' })
        const printScrimDisplay = await scrim.evaluate((el) => getComputedStyle(el).display)
        assert.equal(printScrimDisplay, 'none', `${label}: scrim must be hidden in print media`)
        await drawerPage.emulateMedia({ media: 'screen' })

        await drawerPage.setViewportSize({ width: 1024, height: 800 })
        await expect(drawer).toHaveAttribute('data-state', 'closed')
        const desktopScrimDisplay = await scrim.evaluate((el) => getComputedStyle(el).display)
        assert.equal(desktopScrimDisplay, 'none', `${label}: scrim must be hidden at min-width 64rem (1024px)`)

        await drawerCtx.close()
      }
    }
    pass('mobile drawer uses elevated --popover surface, --rule-strong bottom border, z-40 backdrop scrim, and 2px --accent-ink active cue at 390x844 and 768x1024 in light and dark modes')

    // Responsive Section h2 hierarchy on /resume and /research across 390x844 (mobile),
    // 360x800 (narrow mobile overflow/wrapping), and 1280x800 (desktop left rail) in light/dark and EN/ZH.
    for (const theme of ['light', 'dark']) {
      for (const viewport of [
        { name: 'mobile', width: 390, height: 844 },
        { name: 'desktop', width: 1280, height: 800 },
      ]) {
        const sectionContext = await browser.newContext({
          viewport: { width: viewport.width, height: viewport.height },
          colorScheme: theme,
        })
        await sectionContext.addInitScript((savedTheme) => {
          localStorage.setItem('theme', savedTheme)
        }, theme)
        const sectionPage = await newPage(sectionContext)
        collectBrowserErrors(sectionPage, errors)

        for (const route of ['/resume', '/research']) {
          await sectionPage.goto(`${baseURL}${route}`, { waitUntil: 'networkidle' })
          const langToggle = languageControls(sectionPage)

          for (const language of ['en', 'zh']) {
            await langToggle[language].click()
            await expect(sectionPage.locator('html')).toHaveAttribute('lang', language === 'en' ? 'en' : 'zh-CN')
            if (theme === 'dark') {
              await expect(sectionPage.locator('html')).toHaveClass(/\bdark\b/)
            } else {
              await expect(sectionPage.locator('html')).not.toHaveClass(/\bdark\b/)
            }
            await sectionPage.evaluate(() => document.fonts.ready)

            const label = `section-hierarchy${route}/${viewport.name}/${theme}/${language}`
            const metrics = await sectionPage.evaluate(() => {
              const probe = (className) => {
                const el = document.createElement('span')
                el.className = className
                el.style.position = 'absolute'
                el.style.visibility = 'hidden'
                document.body.appendChild(el)
                const color = getComputedStyle(el).color
                el.remove()
                return color
              }
              const foregroundColor = probe('text-foreground')
              const mutedColor = probe('text-muted-foreground')
              const sections = Array.from(document.querySelectorAll('main section')).map((section) => {
                const h2 = section.querySelector(':scope > h2')
                const content = section.querySelector(':scope > div')
                const h3s = Array.from(section.querySelectorAll('h3')).map((h3) => {
                  const cs = getComputedStyle(h3)
                  return { fontSize: parseFloat(cs.fontSize), fontWeight: cs.fontWeight }
                })
                const dts = Array.from(section.querySelectorAll('dt')).map((dt) => {
                  const cs = getComputedStyle(dt)
                  return {
                    fontSize: parseFloat(cs.fontSize),
                    fontWeight: cs.fontWeight,
                    color: cs.color,
                  }
                })
                const sectionCs = getComputedStyle(section)
                const h2Cs = h2 ? getComputedStyle(h2) : null
                const h2Rect = h2 ? h2.getBoundingClientRect() : null
                const contentRect = content ? content.getBoundingClientRect() : null
                return {
                  headingText: (h2?.textContent || '').trim(),
                  rowGap: parseFloat(sectionCs.rowGap),
                  h2FontSize: h2Cs ? parseFloat(h2Cs.fontSize) : 0,
                  h2FontWeight: h2Cs ? h2Cs.fontWeight : null,
                  h2Color: h2Cs ? h2Cs.color : null,
                  h2Rect: h2Rect
                    ? { top: h2Rect.top, bottom: h2Rect.bottom, left: h2Rect.left, right: h2Rect.right, height: h2Rect.height }
                    : null,
                  contentRect: contentRect
                    ? { top: contentRect.top, bottom: contentRect.bottom, left: contentRect.left, right: contentRect.right }
                    : null,
                  h3s,
                  dts,
                }
              })
              return {
                innerWidth: window.innerWidth,
                scrollWidth: document.documentElement.scrollWidth,
                foregroundColor,
                mutedColor,
                sections,
              }
            })

            assert.ok(
              metrics.scrollWidth <= metrics.innerWidth + 1,
              `${label}: unexpected horizontal overflow (${metrics.scrollWidth} > ${metrics.innerWidth})`,
            )
            assert.notEqual(
              metrics.foregroundColor,
              metrics.mutedColor,
              `${label}: foreground and muted-foreground tokens must be distinct`,
            )
            const expectedCount = route === '/resume' ? 4 : 1
            assert.equal(metrics.sections.length, expectedCount, `${label}: expected ${expectedCount} Section blocks`)

            for (const section of metrics.sections) {
              assert.ok(section.h2Rect && section.contentRect, `${label}: missing h2 or content container for "${section.headingText}"`)
              if (viewport.name === 'mobile') {
                assert.equal(section.rowGap, 20, `${label}: "${section.headingText}" mobile rowGap expected 20px (gap-y-5), got ${section.rowGap}`)
                assert.equal(section.h2FontSize, 18, `${label}: "${section.headingText}" mobile h2 fontSize expected 18px (text-lg), got ${section.h2FontSize}`)
                assert.equal(section.h2FontWeight, '600', `${label}: "${section.headingText}" mobile h2 fontWeight expected 600 (font-semibold), got ${section.h2FontWeight}`)
                assert.equal(section.h2Color, metrics.foregroundColor, `${label}: "${section.headingText}" mobile h2 must use foreground ink`)
                assert.ok(
                  section.contentRect.top >= section.h2Rect.bottom + 18,
                  `${label}: "${section.headingText}" mobile h2 must stack above content with ~20px gap (h2.bottom=${section.h2Rect.bottom}, content.top=${section.contentRect.top})`,
                )
                for (const h3 of section.h3s) {
                  assert.ok(
                    section.h2FontSize > h3.fontSize,
                    `${label}: "${section.headingText}" mobile h2 (${section.h2FontSize}px) must exceed h3 (${h3.fontSize}px)`,
                  )
                }
                for (const dt of section.dts) {
                  assert.ok(
                    section.h2FontSize > dt.fontSize,
                    `${label}: "${section.headingText}" mobile h2 (${section.h2FontSize}px) must exceed Skills dt (${dt.fontSize}px)`,
                  )
                  assert.equal(dt.fontSize, 14, `${label}: Skills dt fontSize expected 14px, got ${dt.fontSize}`)
                  assert.equal(dt.color, metrics.mutedColor, `${label}: Skills dt must remain muted-foreground`)
                }
              } else {
                assert.equal(section.h2FontSize, 14, `${label}: "${section.headingText}" desktop h2 fontSize expected 14px (md:text-sm), got ${section.h2FontSize}`)
                assert.equal(section.h2FontWeight, '500', `${label}: "${section.headingText}" desktop h2 fontWeight expected 500 (md:font-medium), got ${section.h2FontWeight}`)
                assert.equal(section.h2Color, metrics.mutedColor, `${label}: "${section.headingText}" desktop h2 must stay muted-foreground in the left rail`)
                assert.ok(
                  section.h2Rect.right <= section.contentRect.left + 1,
                  `${label}: "${section.headingText}" desktop h2 must sit in left rail (h2.right=${section.h2Rect.right}, content.left=${section.contentRect.left})`,
                )
              }
            }
          }
        }

        await sectionContext.close()
      }
    }

    // Narrow 360px mobile check: ensure long headings like "Research Experience" do not overflow or wrap awkwardly.
    const narrowSectionContext = await browser.newContext({ viewport: { width: 360, height: 800 } })
    const narrowSectionPage = await newPage(narrowSectionContext)
    collectBrowserErrors(narrowSectionPage, errors)
    await narrowSectionPage.goto(`${baseURL}/resume`, { waitUntil: 'networkidle' })
    await narrowSectionPage.evaluate(() => document.fonts.ready)
    const narrowResumeMetrics = await narrowSectionPage.evaluate(() => {
      const headings = Array.from(document.querySelectorAll('main section > h2')).map((h2) => {
        const r = h2.getBoundingClientRect()
        const cs = getComputedStyle(h2)
        return {
          text: (h2.textContent || '').trim(),
          height: r.height,
          lineHeight: parseFloat(cs.lineHeight),
          left: r.left,
          right: r.right,
        }
      })
      return {
        innerWidth: window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        headings,
      }
    })
    assert.ok(
      narrowResumeMetrics.scrollWidth <= narrowResumeMetrics.innerWidth + 1,
      `360px /resume: horizontal overflow (${narrowResumeMetrics.scrollWidth} > ${narrowResumeMetrics.innerWidth})`,
    )
    for (const h of narrowResumeMetrics.headings) {
      assert.ok(
        h.height <= h.lineHeight * 1.5,
        `360px /resume: section heading "${h.text}" wrapped unexpectedly (height=${h.height}, lineHeight=${h.lineHeight})`,
      )
    }
    await narrowSectionContext.close()
    pass('Section h2 headings are promoted on mobile (18px semibold foreground, 20px gap) and preserved in the 14px muted left rail on desktop across /resume and /research in light/dark and EN/ZH')

    // BlogPostBody mixed nested-list marker contrast in both light and dark themes
    {
      const repoRoot = path.resolve(__dirname, '..')
      const tsxBin = path.join(repoRoot, 'node_modules', '.bin', 'tsx')
      const mixedListHtml = execFileSync(
        tsxBin,
        [
          '-e',
          `
            import React from "react"
            import { renderToStaticMarkup } from "react-dom/server"
            import { renderBlogPostBody } from "./components/blog-posts/blog-post-body"
            globalThis.React = React
            const markdown = [
              "1. Standalone ordered item",
              "",
              "- Unordered parent",
              "  1. Ordered nested under unordered",
              "",
              "1. Ordered parent",
              "   - Unordered nested under ordered",
              "",
              "- Standalone unordered item",
            ].join("\\n")
            process.stdout.write(renderToStaticMarkup(renderBlogPostBody(markdown).content))
          `,
        ],
        { cwd: repoRoot, encoding: 'utf8' },
      )

      for (const theme of ['light', 'dark']) {
        const listContext = await browser.newContext({ viewport: { width: 1280, height: 800 } })
        const listPage = await newPage(listContext)
        collectBrowserErrors(listPage, errors)
        await listPage.addInitScript((savedTheme) => {
          localStorage.setItem('theme', savedTheme)
          localStorage.setItem('language', 'en')
        }, theme)
        await listPage.goto(`${baseURL}/blogs/codex-remote-guide`, { waitUntil: 'load' })

        const metrics = await listPage.evaluate((fixtureHtml) => {
          const article = document.querySelector('article')
          if (!article) throw new Error('expected <article> on /blogs/codex-remote-guide')
          const container = document.createElement('div')
          container.setAttribute('data-mixed-list-fixture', 'true')
          container.innerHTML = fixtureHtml
          article.appendChild(container)

          const findLi = (needle) =>
            Array.from(container.querySelectorAll('li')).find((li) =>
              Array.from(li.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && n.textContent.includes(needle)),
            )

          const standaloneOlLi = findLi('Standalone ordered item')
          const nestedOlInUlLi = findLi('Ordered nested under unordered')
          const nestedUlInOlLi = findLi('Unordered nested under ordered')
          const standaloneUlLi = findLi('Standalone unordered item')

          return {
            isDark: document.documentElement.classList.contains('dark'),
            bodyBg: getComputedStyle(document.body).backgroundColor,
            standaloneOl: standaloneOlLi ? getComputedStyle(standaloneOlLi, '::marker').color : null,
            nestedOlInUl: nestedOlInUlLi ? getComputedStyle(nestedOlInUlLi, '::marker').color : null,
            nestedUlInOl: nestedUlInOlLi ? getComputedStyle(nestedUlInOlLi, '::marker').color : null,
            standaloneUl: standaloneUlLi ? getComputedStyle(standaloneUlLi, '::marker').color : null,
          }
        }, mixedListHtml)

        assert.equal(metrics.isDark, theme === 'dark', `mixed nested-list (${theme}): expected dark class=${theme === 'dark'}`)
        assert.ok(metrics.standaloneOl && metrics.nestedOlInUl && metrics.nestedUlInOl && metrics.standaloneUl, `mixed nested-list (${theme}): expected all list markers ${JSON.stringify(metrics)}`)

        const standaloneOlRgba = parseRgba(metrics.standaloneOl)
        const nestedOlInUlRgba = parseRgba(metrics.nestedOlInUl)
        const standaloneUlRgba = parseRgba(metrics.standaloneUl)
        const nestedUlInOlRgba = parseRgba(metrics.nestedUlInOl)

        assert.equal(standaloneOlRgba[3], 1, `mixed nested-list (${theme}): standalone <ol> marker must be 100% opaque, got ${metrics.standaloneOl}`)
        assert.equal(nestedOlInUlRgba[3], 1, `mixed nested-list (${theme}): <ul> > <ol> nested marker must be 100% opaque, got ${metrics.nestedOlInUl}`)
        assert.equal(
          metrics.nestedOlInUl,
          metrics.standaloneOl,
          `mixed nested-list (${theme}): <ul> > <ol> nested marker color (${metrics.nestedOlInUl}) must match standalone <ol> (${metrics.standaloneOl})`,
        )

        const standaloneOlContrast = computeCompositedContrast(metrics.standaloneOl, [metrics.bodyBg]).ratio
        const nestedOlInUlContrast = computeCompositedContrast(metrics.nestedOlInUl, [metrics.bodyBg]).ratio
        assert.ok(
          standaloneOlContrast >= 4.5,
          `mixed nested-list (${theme}): standalone <ol> marker contrast ${standaloneOlContrast} < 4.5`,
        )
        assert.ok(
          nestedOlInUlContrast >= 4.5,
          `mixed nested-list (${theme}): <ul> > <ol> nested marker contrast ${nestedOlInUlContrast} < 4.5`,
        )

        assert.ok(
          Math.abs(standaloneUlRgba[3] - 0.6) < 0.02,
          `mixed nested-list (${theme}): standalone <ul> marker must stay at 60% opacity, got ${metrics.standaloneUl}`,
        )
        assert.ok(
          Math.abs(nestedUlInOlRgba[3] - 0.6) < 0.02,
          `mixed nested-list (${theme}): <ol> > <ul> nested marker must stay at 60% opacity, got ${metrics.nestedUlInOl}`,
        )
        assert.equal(
          metrics.nestedUlInOl,
          metrics.standaloneUl,
          `mixed nested-list (${theme}): <ol> > <ul> nested marker color (${metrics.nestedUlInOl}) must match standalone <ul> (${metrics.standaloneUl})`,
        )

        await listContext.close()
      }
    }
    pass('BlogPostBody mixed nested-list markers keep full-opacity WCAG AA contrast on ul>ol and 60% opacity on ol>ul in light and dark themes')

    assert.deepEqual(errors, [], 'uncaught browser errors')
    pass('no uncaught browser errors')
    console.log(`${passed.length} browser checks passed against ${baseURL}`)
  } finally {
    await browser.close()
  }
}

main().catch((error) => {
  if (process.env.GITHUB_ACTIONS === 'true') {
    const message = `${error.message} (last passed: ${passed.at(-1) || 'none'})`
      .replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')
    console.error(`::error title=Browser regression failure::${message}`)
  }
  console.error(error)
  process.exitCode = 1
})
