import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { BlogPostBody } from "../components/blog-posts/blog-post-body"
import { BLOG_POSTS } from "../content/blog-posts"
import { LanguageProvider } from "../context/language-context"
import { getPublicImageDimensions, parseImageDimensions } from "../lib/image-dimensions"

// tsx compiles .tsx files using classic React.createElement because tsconfig sets jsx: "preserve".
Object.assign(globalThis, { React })

const PUBLIC_DIR = path.join(process.cwd(), "public")
const RASTER_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".avif", ".gif", ".bmp"])
const MAX_RASTER_BYTES = 200_000
const MAX_RASTER_DIMENSION = 1408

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

test("all raster assets in public/ stay within byte and dimension budgets", () => {
  const rasterFiles = collectRasterFiles(PUBLIC_DIR)
  assert.ok(rasterFiles.length > 0, "expected at least one raster asset in public/")

  for (const filePath of rasterFiles) {
    const relPath = path.relative(PUBLIC_DIR, filePath)
    const buffer = fs.readFileSync(filePath)
    assert.ok(
      buffer.length <= MAX_RASTER_BYTES,
      `${relPath} is ${buffer.length} bytes, exceeding the ${MAX_RASTER_BYTES}-byte budget`,
    )

    const dimensions = parseImageDimensions(buffer)
    assert.ok(dimensions, `failed to parse intrinsic dimensions for ${relPath}`)
    assert.ok(
      dimensions.width <= MAX_RASTER_DIMENSION && dimensions.height <= MAX_RASTER_DIMENSION,
      `${relPath} is ${dimensions.width}x${dimensions.height}, exceeding the ${MAX_RASTER_DIMENSION}px dimension limit`,
    )
  }
})

test("parseImageDimensions parses PNG, JPEG, and WebP (VP8, VP8L, VP8X) headers", () => {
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

  // Invalid buffer returns null
  assert.equal(parseImageDimensions(Buffer.from("not an image")), null)
})

test("getPublicImageDimensions resolves local public assets and rejects external or traversal paths", () => {
  assert.deepEqual(getPublicImageDimensions("/blog/blog1.webp"), { width: 1376, height: 768 })
  assert.deepEqual(getPublicImageDimensions("/photo.webp?v=1"), { width: 416, height: 416 })
  assert.equal(getPublicImageDimensions("https://example.com/image.webp"), null)
  assert.equal(getPublicImageDimensions("//example.com/image.webp"), null)
  assert.equal(getPublicImageDimensions("/../package.json"), null)
  assert.equal(getPublicImageDimensions("/does-not-exist.webp"), null)
  assert.equal(getPublicImageDimensions(undefined), null)
})

test("BlogPostBody emits intrinsic width and height for local Markdown images and omits them for external URLs", () => {
  const renderMarkdown = (markdown: string) =>
    renderToStaticMarkup(
      React.createElement(LanguageProvider, null, React.createElement(BlogPostBody, { markdown })),
    )

  for (const post of BLOG_POSTS) {
    const html = renderMarkdown(post.markdown)
    const imgTags = html.match(/<img\b[^>]*>/g) ?? []

    for (const tag of imgTags) {
      const srcMatch = /\bsrc="([^"]+)"/.exec(tag)
      assert.ok(srcMatch, `expected src attribute on ${tag}`)
      const src = srcMatch[1]
      if (src.startsWith("/") && !src.startsWith("//")) {
        const expected = getPublicImageDimensions(src)
        assert.ok(expected, `local Markdown image ${src} in ${post.slug} must resolve to valid dimensions`)
        assert.match(tag, new RegExp(`\\bwidth="${expected.width}"`), `missing width="${expected.width}" on ${tag}`)
        assert.match(tag, new RegExp(`\\bheight="${expected.height}"`), `missing height="${expected.height}" on ${tag}`)
        assert.match(tag, /\bh-auto\b/, `missing h-auto class on ${tag}`)
      }
    }
  }

  const externalHtml = renderMarkdown("![Remote](https://example.com/photo.webp)")
  assert.match(externalHtml, /src="https:\/\/example\.com\/photo\.webp"/)
  assert.doesNotMatch(externalHtml, /\bwidth=/)
  assert.doesNotMatch(externalHtml, /\bheight=/)
})
