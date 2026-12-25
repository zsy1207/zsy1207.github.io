import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { BLOG_POST_IMAGE_SIZES, BlogPostBody } from "../components/blog-posts/blog-post-body"
import { BLOG_POSTS } from "../content/blog-posts"
import type { BlogLeadImageLoading } from "../content/blog-posts/types"
import { LanguageProvider } from "../context/language-context"
import {
  SUPPORTED_DIMENSION_EXTENSIONS,
  getPublicImageDimensions,
  getPublicResponsiveSrcSet,
  parseImageDimensions,
  resolvePublicImagePath,
} from "../lib/image-dimensions"

// tsx compiles .tsx files using classic React.createElement because tsconfig sets jsx: "preserve".
Object.assign(globalThis, { React })

const PUBLIC_DIR = path.join(process.cwd(), "public")
const RASTER_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".avif", ".gif", ".bmp"])
const MAX_RASTER_BYTES = 200_000
const MAX_RASTER_DIMENSION = 1408

// Valid 34-byte 1x1 GIF89a (minimal decodable GIF without color table)
const MINIMAL_1X1_GIF = Buffer.from(
  "474946383961010001000000002c00000000010001000002024401003b0000000000",
  "hex",
)

function collectRasterFiles(dir: string): string[] {
  const files: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...collectRasterFiles(fullPath))
    } else if (entry.isFile() && RASTER_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
      files.push(fullPath)
    }
  }
  return files
}

function assertRasterDirectoryWithinBudgets(dir: string): void {
  const rasterFiles = collectRasterFiles(dir)
  assert.ok(rasterFiles.length > 0, `expected at least one raster asset in ${dir}`)

  for (const filePath of rasterFiles) {
    const relPath = path.relative(dir, filePath)
    const ext = path.extname(filePath).toLowerCase()
    const buffer = fs.readFileSync(filePath)

    // Byte-budget check applies to every raster format in public/
    assert.ok(
      buffer.length <= MAX_RASTER_BYTES,
      `${relPath} is ${buffer.length} bytes, exceeding the ${MAX_RASTER_BYTES}-byte budget`,
    )

    // Dimension check is required for formats explicitly supported by parseImageDimensions,
    // and checked opportunistically if another raster format happens to parse.
    const dimensions = parseImageDimensions(buffer)
    if (SUPPORTED_DIMENSION_EXTENSIONS.has(ext)) {
      assert.ok(dimensions, `failed to parse intrinsic dimensions for ${relPath}`)
    }
    if (dimensions) {
      assert.ok(
        dimensions.width <= MAX_RASTER_DIMENSION && dimensions.height <= MAX_RASTER_DIMENSION,
        `${relPath} is ${dimensions.width}x${dimensions.height}, exceeding the ${MAX_RASTER_DIMENSION}px dimension limit`,
      )
    }
  }
}

test("all raster assets in public/ stay within byte and dimension budgets", () => {
  assertRasterDirectoryWithinBudgets(PUBLIC_DIR)
})

test("asset budget check supports GIF/BMP dimensions and separates byte-budget from unsupported dimension formats (AVIF)", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "raster-budget-test-"))
  try {
    // 1. Valid 34-byte 1x1 GIF passes both byte-budget and dimension checks
    assert.equal(MINIMAL_1X1_GIF.length, 34)
    fs.writeFileSync(path.join(tmpDir, "pixel.gif"), MINIMAL_1X1_GIF)

    // 2. Valid 2x3 BMP passes both byte-budget and dimension checks
    const bmp = Buffer.alloc(54)
    bmp.write("BM", 0, "ascii")
    bmp.writeUInt32LE(54, 2)
    bmp.writeUInt32LE(40, 14)
    bmp.writeInt32LE(2, 18)
    bmp.writeInt32LE(3, 22)
    fs.writeFileSync(path.join(tmpDir, "tiny.bmp"), bmp)

    // 3. Small AVIF passes byte-budget check even though parseImageDimensions does not parse AVIF
    const avif = Buffer.from([0x00, 0x00, 0x00, 0x10, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66, 0, 0, 0, 0])
    fs.writeFileSync(path.join(tmpDir, "sample.avif"), avif)

    assert.doesNotThrow(() => assertRasterDirectoryWithinBudgets(tmpDir))

    // 4. Oversized AVIF still fails the byte-budget check
    fs.writeFileSync(path.join(tmpDir, "huge.avif"), Buffer.alloc(MAX_RASTER_BYTES + 1))
    assert.throws(() => assertRasterDirectoryWithinBudgets(tmpDir), /exceeding the 200000-byte budget/)
    fs.unlinkSync(path.join(tmpDir, "huge.avif"))

    // 5. Oversized-dimension GIF fails the dimension check
    const wideGif = Buffer.from(MINIMAL_1X1_GIF)
    wideGif.writeUInt16LE(MAX_RASTER_DIMENSION + 1, 6)
    fs.writeFileSync(path.join(tmpDir, "wide.gif"), wideGif)
    assert.throws(() => assertRasterDirectoryWithinBudgets(tmpDir), /exceeding the 1408px dimension limit/)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test("parseImageDimensions parses PNG, JPEG, WebP (VP8, VP8L, VP8X), GIF, and BMP headers", () => {
  // Minimal PNG header with IHDR chunk (640x480)
  const png = Buffer.alloc(24)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png, 0)
  png.writeUInt32BE(13, 8)
  png.write("IHDR", 12, "ascii")
  png.writeUInt32BE(640, 16)
  png.writeUInt32BE(480, 20)
  assert.deepEqual(parseImageDimensions(png), { width: 640, height: 480 })

  // Minimal JPEG with APP0 + SOF0 (800x600)
  const jpeg = Buffer.from([
    0xff, 0xd8, // SOI
    0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, // APP0 length 4
    0xff, 0xc0, 0x00, 0x0b, 0x08, // SOF0 length 11, precision 8
    0x02, 0x58, // height = 600
    0x03, 0x20, // width = 800
    0x03, 0x01, 0x11, 0x00,
    0xff, 0xd9, // EOI
  ])
  assert.deepEqual(parseImageDimensions(jpeg), { width: 800, height: 600 })

  // Minimal WebP VP8 (lossy) 1376x768
  const vp8 = Buffer.alloc(30)
  vp8.write("RIFF", 0, "ascii")
  vp8.writeUInt32LE(22, 4)
  vp8.write("WEBP", 8, "ascii")
  vp8.write("VP8 ", 12, "ascii")
  vp8.writeUInt32LE(10, 16)
  vp8[23] = 0x9d
  vp8[24] = 0x01
  vp8[25] = 0x2a
  vp8.writeUInt16LE(1376, 26)
  vp8.writeUInt16LE(768, 28)
  assert.deepEqual(parseImageDimensions(vp8), { width: 1376, height: 768 })

  // Minimal WebP VP8L (lossless) 416x416
  const vp8l = Buffer.alloc(25)
  vp8l.write("RIFF", 0, "ascii")
  vp8l.writeUInt32LE(17, 4)
  vp8l.write("WEBP", 8, "ascii")
  vp8l.write("VP8L", 12, "ascii")
  vp8l.writeUInt32LE(5, 16)
  vp8l[20] = 0x2f
  const bits = ((416 - 1) & 0x3fff) | (((416 - 1) & 0x3fff) << 14)
  vp8l.writeUInt32LE(bits >>> 0, 21)
  assert.deepEqual(parseImageDimensions(vp8l), { width: 416, height: 416 })

  // Minimal WebP VP8X (extended) 1200x630
  const vp8x = Buffer.alloc(30)
  vp8x.write("RIFF", 0, "ascii")
  vp8x.writeUInt32LE(22, 4)
  vp8x.write("WEBP", 8, "ascii")
  vp8x.write("VP8X", 12, "ascii")
  vp8x.writeUInt32LE(10, 16)
  const wMinus1 = 1200 - 1
  const hMinus1 = 630 - 1
  vp8x[24] = wMinus1 & 0xff
  vp8x[25] = (wMinus1 >> 8) & 0xff
  vp8x[26] = (wMinus1 >> 16) & 0xff
  vp8x[27] = hMinus1 & 0xff
  vp8x[28] = (hMinus1 >> 8) & 0xff
  vp8x[29] = (hMinus1 >> 16) & 0xff
  assert.deepEqual(parseImageDimensions(vp8x), { width: 1200, height: 630 })

  // GIF89a (34-byte 1x1) and GIF87a (320x240)
  assert.deepEqual(parseImageDimensions(MINIMAL_1X1_GIF), { width: 1, height: 1 })
  const gif87a = Buffer.alloc(10)
  gif87a.write("GIF87a", 0, "ascii")
  gif87a.writeUInt16LE(320, 6)
  gif87a.writeUInt16LE(240, 8)
  assert.deepEqual(parseImageDimensions(gif87a), { width: 320, height: 240 })

  // BMP BITMAPINFOHEADER (bottom-up and top-down negative height) and BITMAPCOREHEADER
  const bmpInfo = Buffer.alloc(26)
  bmpInfo.write("BM", 0, "ascii")
  bmpInfo.writeUInt32LE(40, 14)
  bmpInfo.writeInt32LE(512, 18)
  bmpInfo.writeInt32LE(-256, 22)
  assert.deepEqual(parseImageDimensions(bmpInfo), { width: 512, height: 256 })

  const bmpCore = Buffer.alloc(26)
  bmpCore.write("BM", 0, "ascii")
  bmpCore.writeUInt32LE(12, 14)
  bmpCore.writeUInt16LE(64, 18)
  bmpCore.writeUInt16LE(32, 20)
  assert.deepEqual(parseImageDimensions(bmpCore), { width: 64, height: 32 })

  // Invalid buffer returns null
  assert.equal(parseImageDimensions(Buffer.from("not an image")), null)
})

test("getPublicImageDimensions resolves WebP and legacy public assets and rejects external or traversal paths", () => {
  assert.deepEqual(getPublicImageDimensions("/blog/blog1.webp"), { width: 1376, height: 768 })
  assert.deepEqual(getPublicImageDimensions("/blog/blog1-480w.webp"), { width: 480, height: 268 })
  assert.deepEqual(getPublicImageDimensions("/blog/blog1-768w.webp"), { width: 768, height: 429 })
  assert.deepEqual(getPublicImageDimensions("/blog/blog1.png"), { width: 1376, height: 768 })
  assert.deepEqual(getPublicImageDimensions("/photo.webp?v=1"), { width: 416, height: 416 })
  assert.deepEqual(getPublicImageDimensions("/photo.jpg"), { width: 416, height: 416 })
  assert.equal(getPublicImageDimensions("https://example.com/image.webp"), null)
  assert.equal(getPublicImageDimensions("//example.com/image.webp"), null)
  assert.equal(getPublicImageDimensions("/../package.json"), null)
  assert.equal(getPublicImageDimensions("/does-not-exist.webp"), null)
  assert.equal(getPublicImageDimensions(undefined), null)
})

function createMinimalPng(width: number, height: number): Buffer {
  const png = Buffer.alloc(24)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png, 0)
  png.writeUInt32BE(13, 8)
  png.write("IHDR", 12, "ascii")
  png.writeUInt32BE(width, 16)
  png.writeUInt32BE(height, 20)
  return png
}

test("getPublicResponsiveSrcSet discovers sorted verified variants and safely bypasses invalid or missing inputs", () => {
  assert.equal(
    getPublicResponsiveSrcSet("/blog/blog1.webp"),
    "/blog/blog1-480w.webp 480w, /blog/blog1-768w.webp 768w, /blog/blog1.webp 1376w",
  )

  // Local assets without sibling -<width>w files, SVGs, query strings, external URLs, and traversal return undefined
  assert.equal(getPublicResponsiveSrcSet("/photo.webp"), undefined)
  assert.equal(getPublicResponsiveSrcSet("/google-scholar.svg"), undefined)
  assert.equal(getPublicResponsiveSrcSet("/blog/blog1.webp?v=1"), undefined)
  assert.equal(getPublicResponsiveSrcSet("/blog/blog1.webp#hero"), undefined)
  assert.equal(getPublicResponsiveSrcSet("https://example.com/blog/blog1.webp"), undefined)
  assert.equal(getPublicResponsiveSrcSet("//example.com/blog/blog1.webp"), undefined)
  assert.equal(getPublicResponsiveSrcSet("/../package.json"), undefined)
  assert.equal(getPublicResponsiveSrcSet("/does-not-exist.webp"), undefined)
  assert.equal(getPublicResponsiveSrcSet(undefined), undefined)

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "responsive-srcset-test-"))
  try {
    const blogDir = path.join(tmpDir, "blog")
    fs.mkdirSync(blogDir, { recursive: true })

    // Base image without variants -> undefined
    fs.writeFileSync(path.join(blogDir, "solo.png"), createMinimalPng(1200, 600))
    assert.equal(getPublicResponsiveSrcSet("/blog/solo.png", tmpDir), undefined)

    // Base image with valid variants, mismatched-dimension variant, malformed suffix, and directory
    fs.writeFileSync(path.join(blogDir, "hero.png"), createMinimalPng(1200, 600))
    fs.writeFileSync(path.join(blogDir, "hero-768w.png"), createMinimalPng(768, 384))
    fs.writeFileSync(path.join(blogDir, "hero-480w.png"), createMinimalPng(480, 240))
    // Mismatched actual width (640 instead of 320) must be ignored
    fs.writeFileSync(path.join(blogDir, "hero-320w.png"), createMinimalPng(640, 320))
    // Same width as base must not create duplicate descriptor
    fs.writeFileSync(path.join(blogDir, "hero-1200w.png"), createMinimalPng(1200, 600))
    // Leading zero or non-numeric suffixes must be ignored
    fs.writeFileSync(path.join(blogDir, "hero-0480w.png"), createMinimalPng(480, 240))
    fs.writeFileSync(path.join(blogDir, "hero-small.png"), createMinimalPng(240, 120))
    // Directory matching pattern must be ignored
    fs.mkdirSync(path.join(blogDir, "hero-640w.png"))

    assert.equal(
      getPublicResponsiveSrcSet("/blog/hero.png", tmpDir),
      "/blog/hero-480w.png 480w, /blog/hero-768w.png 768w, /blog/hero.png 1200w",
    )

    // Base image with only a mismatched variant -> undefined
    fs.writeFileSync(path.join(blogDir, "mismatch.png"), createMinimalPng(1000, 500))
    fs.writeFileSync(path.join(blogDir, "mismatch-480w.png"), createMinimalPng(500, 250))
    assert.equal(getPublicResponsiveSrcSet("/blog/mismatch.png", tmpDir), undefined)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

function decodeHtmlEntities(value: string): string {
  return value.replace(
    /&(#x[0-9a-fA-F]+|#\d+|amp|quot|apos|lt|gt);/g,
    (match, entity: string) => {
      if (entity === "amp") return "&"
      if (entity === "quot") return '"'
      if (entity === "apos") return "'"
      if (entity === "lt") return "<"
      if (entity === "gt") return ">"
      if (entity.startsWith("#x") || entity.startsWith("#X")) {
        const codePoint = Number.parseInt(entity.slice(2), 16)
        return Number.isNaN(codePoint) || codePoint < 0 || codePoint > 0x10ffff
          ? match
          : String.fromCodePoint(codePoint)
      }
      if (entity.startsWith("#")) {
        const codePoint = Number.parseInt(entity.slice(1), 10)
        return Number.isNaN(codePoint) || codePoint < 0 || codePoint > 0x10ffff
          ? match
          : String.fromCodePoint(codePoint)
      }
      return match
    },
  )
}

function assertMarkdownImagesValid(
  html: string,
  label: string,
  publicDir: string = PUBLIC_DIR,
  leadImageLoading: BlogLeadImageLoading = "lazy",
): void {
  const imgTags = html.match(/<img\b[^>]*>/g) ?? []

  for (let index = 0; index < imgTags.length; index++) {
    const tag = imgTags[index]
    const srcMatch = /\bsrc="([^"]+)"/.exec(tag)
    assert.ok(srcMatch, `expected src attribute on ${tag}`)
    const src = decodeHtmlEntities(srcMatch[1])

    if (index === 0 && leadImageLoading === "priority") {
      assert.match(tag, /\bfetchpriority="high"/i, `expected priority lead image to set fetchPriority="high" on ${tag}`)
      assert.doesNotMatch(tag, /\bloading="lazy"/i, `priority lead image must not be lazy-loaded on ${tag}`)
    } else if (index === 0 && leadImageLoading === "eager") {
      assert.doesNotMatch(tag, /\bloading="lazy"/i, `eager lead image must not be lazy-loaded on ${tag}`)
      assert.doesNotMatch(tag, /\bfetchpriority="high"/i, `eager lead image must not set fetchPriority="high" on ${tag}`)
    } else {
      assert.match(tag, /\bloading="lazy"/i, `expected image to set loading="lazy" on ${tag}`)
      assert.doesNotMatch(tag, /\bfetchpriority="high"/i, `image must not set fetchPriority="high" on ${tag}`)
    }

    if (src.startsWith("/") && !src.startsWith("//")) {
      const resolvedFile = resolvePublicImagePath(src, publicDir)
      assert.ok(
        resolvedFile,
        `local Markdown image ${src} in ${label} must resolve to an existing file in public/`,
      )

      const ext = path.extname(resolvedFile).toLowerCase()
      const buffer = fs.readFileSync(resolvedFile)
      if (RASTER_EXTENSIONS.has(ext)) {
        assert.ok(
          buffer.length <= MAX_RASTER_BYTES,
          `local Markdown image ${src} in ${label} is ${buffer.length} bytes, exceeding the ${MAX_RASTER_BYTES}-byte budget`,
        )
      }

      const expected = getPublicImageDimensions(src, publicDir)
      if (SUPPORTED_DIMENSION_EXTENSIONS.has(ext)) {
        assert.ok(expected, `local Markdown image ${src} in ${label} must resolve to valid dimensions`)
      }
      if (expected) {
        assert.match(tag, new RegExp(`\\bwidth="${expected.width}"`), `missing width="${expected.width}" on ${tag}`)
        assert.match(tag, new RegExp(`\\bheight="${expected.height}"`), `missing height="${expected.height}" on ${tag}`)
      }

      const expectedSrcSet = getPublicResponsiveSrcSet(src, publicDir)
      if (expectedSrcSet) {
        const srcSetMatch = /\bsrcset="([^"]+)"/i.exec(tag)
        assert.ok(srcSetMatch, `missing srcSet attribute on ${tag}`)
        assert.equal(decodeHtmlEntities(srcSetMatch[1]), expectedSrcSet)
        const sizesMatch = /\bsizes="([^"]+)"/i.exec(tag)
        assert.ok(sizesMatch, `missing sizes attribute on ${tag}`)
        assert.equal(decodeHtmlEntities(sizesMatch[1]), BLOG_POST_IMAGE_SIZES)
      } else {
        assert.doesNotMatch(tag, /\bsrcset=/i, `unexpected srcSet on ${tag}`)
        assert.doesNotMatch(tag, /\bsizes=/i, `unexpected sizes on ${tag}`)
      }

      assert.match(tag, /\bh-auto\b/, `missing h-auto class on ${tag}`)
    }
  }
}

test("BlogPostBody emits intrinsic width and height for supported local Markdown images and validates other local formats", () => {
  const renderMarkdown = (markdown: string, leadImageLoading?: BlogLeadImageLoading) =>
    renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        null,
        React.createElement(BlogPostBody, { markdown, leadImageLoading }),
      ),
    )

  for (const post of BLOG_POSTS) {
    const html = renderMarkdown(post.markdown, post.leadImageLoading)
    assertMarkdownImagesValid(html, post.slug, PUBLIC_DIR, post.leadImageLoading ?? "lazy")
    if (post.slug === "codex-remote-guide") {
      assert.equal(post.leadImageLoading, "eager")
      assert.match(
        html,
        /\bsrcSet="\/blog\/blog1-480w\.webp 480w, \/blog\/blog1-768w\.webp 768w, \/blog\/blog1\.webp 1376w"/i,
      )
      assert.match(html, /\bsizes="\(max-width: 768px\) calc\(100vw - 54px\), 690px"/i)
      assert.doesNotMatch(html, /\bloading="lazy"/i)
      assert.doesNotMatch(html, /\bfetchPriority="high"/i)
    }
  }

  // Multi-image Markdown lazy-loads all images by default
  const defaultMultiImgHtml = renderMarkdown("![Lead](/blog/blog1.webp)\n\n![Second](/photo.webp)")
  assertMarkdownImagesValid(defaultMultiImgHtml, "multi-image-default", PUBLIC_DIR, "lazy")
  const defaultMultiImgTags = defaultMultiImgHtml.match(/<img\b[^>]*>/g) ?? []
  assert.equal(defaultMultiImgTags.length, 2)
  assert.match(defaultMultiImgTags[0], /\bloading="lazy"/i)
  assert.doesNotMatch(defaultMultiImgTags[0], /\bfetchpriority="high"/i)
  assert.match(defaultMultiImgTags[0], /\bsrcset=/i)
  assert.match(defaultMultiImgTags[1], /\bloading="lazy"/i)
  assert.doesNotMatch(defaultMultiImgTags[1], /\bfetchpriority="high"/i)
  assert.doesNotMatch(defaultMultiImgTags[1], /\bsrcset=/i)
  assert.doesNotMatch(defaultMultiImgTags[1], /\bsizes=/i)

  // leadImageLoading="eager" keeps the first image eager without fetchPriority="high" and subsequent images lazy
  const eagerMultiImgHtml = renderMarkdown("![Lead](/blog/blog1.webp)\n\n![Second](/photo.webp)", "eager")
  assertMarkdownImagesValid(eagerMultiImgHtml, "multi-image-eager", PUBLIC_DIR, "eager")
  const eagerMultiImgTags = eagerMultiImgHtml.match(/<img\b[^>]*>/g) ?? []
  assert.equal(eagerMultiImgTags.length, 2)
  assert.doesNotMatch(eagerMultiImgTags[0], /\bloading="lazy"/i)
  assert.doesNotMatch(eagerMultiImgTags[0], /\bfetchpriority="high"/i)
  assert.match(eagerMultiImgTags[0], /\bsrcset=/i)
  assert.match(eagerMultiImgTags[1], /\bloading="lazy"/i)
  assert.doesNotMatch(eagerMultiImgTags[1], /\bfetchpriority="high"/i)

  // leadImageLoading="priority" prioritizes only the first image and keeps subsequent images lazy
  const prioritizedMultiImgHtml = renderMarkdown("![Lead](/blog/blog1.webp)\n\n![Second](/photo.webp)", "priority")
  assertMarkdownImagesValid(prioritizedMultiImgHtml, "multi-image-prioritized", PUBLIC_DIR, "priority")
  const prioritizedMultiImgTags = prioritizedMultiImgHtml.match(/<img\b[^>]*>/g) ?? []
  assert.equal(prioritizedMultiImgTags.length, 2)
  assert.match(prioritizedMultiImgTags[0], /\bfetchpriority="high"/i)
  assert.doesNotMatch(prioritizedMultiImgTags[0], /\bloading="lazy"/i)
  assert.match(prioritizedMultiImgTags[0], /\bsrcset=/i)
  assert.match(prioritizedMultiImgTags[1], /\bloading="lazy"/i)
  assert.doesNotMatch(prioritizedMultiImgTags[1], /\bfetchpriority="high"/i)
  assert.doesNotMatch(prioritizedMultiImgTags[1], /\bsrcset=/i)
  assert.doesNotMatch(prioritizedMultiImgTags[1], /\bsizes=/i)

  // Existing SVG in public/ passes safe-path/existence without requiring raster dimension parsing
  const svgHtml = renderMarkdown("![Google Scholar](/google-scholar.svg)")
  assertMarkdownImagesValid(svgHtml, "local-svg")
  assert.doesNotMatch(svgHtml, /\bwidth=/)
  assert.doesNotMatch(svgHtml, /\bheight=/)

  // Unsupported raster format (AVIF) passes safe-path/existence + byte budget, while oversized/missing/traversal fail
  const tmpPublicDir = fs.mkdtempSync(path.join(os.tmpdir(), "markdown-img-test-"))
  try {
    const validAvif = Buffer.from([
      0x00, 0x00, 0x00, 0x10, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66, 0, 0, 0, 0,
    ])
    fs.writeFileSync(path.join(tmpPublicDir, "tiny.avif"), validAvif)
    const avifHtml = renderMarkdown("![Tiny AVIF](/tiny.avif)")
    assert.doesNotThrow(() => assertMarkdownImagesValid(avifHtml, "local-avif", tmpPublicDir))
    assert.doesNotMatch(avifHtml, /\bwidth=/)
    assert.doesNotMatch(avifHtml, /\bheight=/)

    // Asset filename with an ampersand is HTML-escaped (&amp;) by renderToStaticMarkup and decoded before path checks
    fs.writeFileSync(path.join(tmpPublicDir, "a&b.avif"), validAvif)
    const ampHtml = renderMarkdown("![Ampersand AVIF](/a&b.avif)")
    assert.match(ampHtml, /\bsrc="\/a&amp;b\.avif"/)
    assert.doesNotThrow(() => assertMarkdownImagesValid(ampHtml, "ampersand-avif", tmpPublicDir))

    // Oversized AVIF still fails the applicable byte budget
    fs.writeFileSync(path.join(tmpPublicDir, "huge.avif"), Buffer.alloc(MAX_RASTER_BYTES + 1))
    const hugeAvifHtml = renderMarkdown("![Huge AVIF](/huge.avif)")
    assert.throws(
      () => assertMarkdownImagesValid(hugeAvifHtml, "huge-avif", tmpPublicDir),
      /exceeding the 200000-byte budget/,
    )

    // Missing file and path traversal still fail safe-path/existence checks
    const missingHtml = renderMarkdown("![Missing](/does-not-exist.svg)")
    assert.throws(
      () => assertMarkdownImagesValid(missingHtml, "missing-svg", tmpPublicDir),
      /must resolve to an existing file in public\//,
    )
    const traversalHtml = renderMarkdown("![Traversal](/../package.json)")
    assert.throws(
      () => assertMarkdownImagesValid(traversalHtml, "traversal", tmpPublicDir),
      /must resolve to an existing file in public\//,
    )

    // Supported format with unparseable content still fails mandatory dimension check
    fs.writeFileSync(path.join(tmpPublicDir, "broken.png"), Buffer.from("not a png"))
    const brokenPngHtml = renderMarkdown("![Broken PNG](/broken.png)")
    assert.throws(
      () => assertMarkdownImagesValid(brokenPngHtml, "broken-png", tmpPublicDir),
      /must resolve to valid dimensions/,
    )
  } finally {
    fs.rmSync(tmpPublicDir, { recursive: true, force: true })
  }

  const externalHtml = renderMarkdown("![Remote](https://example.com/photo.webp)")
  assert.match(externalHtml, /src="https:\/\/example\.com\/photo\.webp"/)
  assert.doesNotMatch(externalHtml, /\bwidth=/)
  assert.doesNotMatch(externalHtml, /\bheight=/)
})
