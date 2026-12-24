import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"

const ROOT_DIR = process.cwd()
const SCAN_DIRS = ["app", "components", "content", "context", "lib"]
const SCAN_EXTENSIONS = new Set([
  ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".md", ".mdx", ".json", ".css",
])
const SUBSET_CSS_REL = path.join("app", "noto-sans-sc-subset.css")
const SUBSET_CSS_PATH = path.join(ROOT_DIR, SUBSET_CSS_REL)
const SUBSET_WOFF2_PATH = path.join(ROOT_DIR, "app", "fonts", "noto-sans-sc-subset-wght-normal.woff2")
const SUBSET_LICENSE_PATH = path.join(ROOT_DIR, "app", "fonts", "OFL-Noto-Sans-SC.txt")
const LAYOUT_PATH = path.join(ROOT_DIR, "app", "layout.tsx")

const CJK_FULLWIDTH_RE =
  /[\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\ufe30-\ufe4f\uff00-\uffef\u{20000}-\u{2a6df}]/gu

function walkSourceFiles(dir: string): string[] {
  const results: string[] = []
  if (!fs.existsSync(dir)) return results
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...walkSourceFiles(fullPath))
    } else if (entry.isFile() && SCAN_EXTENSIONS.has(path.extname(entry.name))) {
      if (path.relative(ROOT_DIR, fullPath) !== SUBSET_CSS_REL) {
        results.push(fullPath)
      }
    }
  }
  return results
}

function parseUnicodeRanges(cssText: string): Array<[number, number]> {
  const match = /unicode-range\s*:\s*([^;]+);/i.exec(cssText)
  assert.ok(match, "expected unicode-range declaration in app/noto-sans-sc-subset.css")
  const ranges: Array<[number, number]> = []
  for (const rawToken of match[1].split(",")) {
    const token = rawToken.trim()
    if (!token) continue
    const rangeMatch = /^U\+([0-9a-f]+)(?:-([0-9a-f]+))?$/i.exec(token)
    assert.ok(rangeMatch, `invalid unicode-range token: ${token}`)
    const start = Number.parseInt(rangeMatch[1], 16)
    const end = rangeMatch[2] ? Number.parseInt(rangeMatch[2], 16) : start
    ranges.push([start, end])
  }
  return ranges
}

function isCodepointCovered(cp: number, ranges: Array<[number, number]>): boolean {
  return ranges.some(([start, end]) => cp >= start && cp <= end)
}

test("app/noto-sans-sc-subset.css covers every CJK and fullwidth character in source and content files", () => {
  assert.ok(fs.existsSync(SUBSET_CSS_PATH), `missing ${SUBSET_CSS_REL}; run "npm run font:subset"`)
  assert.ok(fs.existsSync(SUBSET_WOFF2_PATH), 'missing subset woff2; run "npm run font:subset"')
  assert.ok(fs.existsSync(SUBSET_LICENSE_PATH), "missing SIL OFL license notice at app/fonts/OFL-Noto-Sans-SC.txt")

  const cssText = fs.readFileSync(SUBSET_CSS_PATH, "utf8")
  const fontFaceCount = (cssText.match(/@font-face\b/g) ?? []).length
  assert.equal(fontFaceCount, 1, `expected exactly 1 @font-face rule in ${SUBSET_CSS_REL}, found ${fontFaceCount}`)
  assert.match(cssText, /font-family\s*:\s*['"]Noto Sans SC Variable['"]/)
  assert.match(cssText, /font-weight\s*:\s*100 900/)
  assert.match(cssText, /font-display\s*:\s*swap/)

  const ranges = parseUnicodeRanges(cssText)
  const files = SCAN_DIRS.flatMap((dir) => walkSourceFiles(path.join(ROOT_DIR, dir)))
  assert.ok(files.length > 0, "expected source files to scan")

  const missing: string[] = []
  const seen = new Set<number>()
  for (const file of files) {
    const content = fs.readFileSync(file, "utf8")
    for (const match of content.matchAll(CJK_FULLWIDTH_RE)) {
      const cp = match[0].codePointAt(0)!
      if (seen.has(cp)) continue
      seen.add(cp)
      if (!isCodepointCovered(cp, ranges)) {
        missing.push(`U+${cp.toString(16).toUpperCase().padStart(4, "0")} (${match[0]})`)
      }
    }
  }

  assert.deepEqual(
    missing,
    [],
    `CJK/fullwidth characters missing from ${SUBSET_CSS_REL} (run "npm run font:subset"): ${missing.join(", ")}`,
  )
})

test("app/layout.tsx imports the site CJK subset CSS instead of full @fontsource-variable/noto-sans-sc", () => {
  const layout = fs.readFileSync(LAYOUT_PATH, "utf8")
  assert.doesNotMatch(
    layout,
    /@fontsource-variable\/noto-sans-sc/,
    "app/layout.tsx must not import the full @fontsource-variable/noto-sans-sc package",
  )
  assert.match(
    layout,
    /import\s+["']\.\/noto-sans-sc-subset\.css["']/,
    "app/layout.tsx must import ./noto-sans-sc-subset.css",
  )
})

test("parseUnicodeRanges detects uncovered CJK characters", () => {
  const ranges = parseUnicodeRanges("@font-face { unicode-range: U+4E00-4E02,U+FF0C; }")
  assert.equal(isCodepointCovered(0x4e00, ranges), true)
  assert.equal(isCodepointCovered(0x4e01, ranges), true)
  assert.equal(isCodepointCovered(0x4e02, ranges), true)
  assert.equal(isCodepointCovered(0xff0c, ranges), true)
  assert.equal(isCodepointCovered(0x4e03, ranges), false)
})
