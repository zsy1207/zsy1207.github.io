import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const {
  formatHex,
  readWoff2CmapCodepoints,
  readWoff2WeightAxis,
  sha256File,
} = require("../scripts/cjk-font-utils.cjs")
const {
  INTER_LICENSE_PUBLIC_REL,
  INTER_LICENSE_SOURCE_REL,
  INTER_MANIFEST_REL,
  INTER_MAX_WEIGHT,
  INTER_MIN_WEIGHT,
  INTER_SOURCE_REL,
  INTER_SUBSET_REL,
  MAX_INTER_SUBSET_BYTES,
  collectSiteInterCodepoints,
  extractNonAsciiInterCodepointsFromText,
} = require("../scripts/inter-font-utils.cjs")

const ROOT_DIR = process.cwd()
const SUBSET_WOFF2_PATH = path.join(ROOT_DIR, INTER_SUBSET_REL)
const SOURCE_WOFF2_PATH = path.join(ROOT_DIR, INTER_SOURCE_REL)
const SOURCE_LICENSE_PATH = path.join(ROOT_DIR, INTER_LICENSE_SOURCE_REL)
const PUBLIC_LICENSE_PATH = path.join(ROOT_DIR, INTER_LICENSE_PUBLIC_REL)
const MANIFEST_PATH = path.join(ROOT_DIR, INTER_MANIFEST_REL)
const REQUIREMENTS_PATH = path.join(ROOT_DIR, "scripts", "font-subset-requirements.txt")
const LAYOUT_PATH = path.join(ROOT_DIR, "app", "layout.tsx")

test("app/fonts/inter-latin-subset-wght-normal.woff2 is <= 25 KiB, wght 400..700, and covers all site Inter glyphs", () => {
  assert.ok(fs.existsSync(SUBSET_WOFF2_PATH), `missing ${INTER_SUBSET_REL}; run "npm run font:subset:inter"`)

  const bytes = fs.statSync(SUBSET_WOFF2_PATH).size
  assert.ok(
    bytes <= MAX_INTER_SUBSET_BYTES,
    `Inter subset WOFF2 is ${bytes} B, exceeding ${MAX_INTER_SUBSET_BYTES} B (25 KiB) budget`,
  )

  const axis = readWoff2WeightAxis(SUBSET_WOFF2_PATH)
  assert.equal(axis.isVariable, true, "Inter subset WOFF2 must remain a variable font")
  assert.equal(axis.minWeight, INTER_MIN_WEIGHT, `expected minWeight ${INTER_MIN_WEIGHT}, got ${axis.minWeight}`)
  assert.equal(axis.maxWeight, INTER_MAX_WEIGHT, `expected maxWeight ${INTER_MAX_WEIGHT}, got ${axis.maxWeight}`)

  const { files, codepoints, sourceCmap } = collectSiteInterCodepoints(ROOT_DIR, SOURCE_WOFF2_PATH)
  assert.ok(files.length > 0, "expected source files to scan")
  assert.ok(codepoints.length >= 95, "expected at least printable ASCII codepoints")

  const subsetCmap = readWoff2CmapCodepoints(SUBSET_WOFF2_PATH)
  const missing: string[] = []
  for (const cp of codepoints) {
    if (!subsetCmap.has(cp)) {
      missing.push(`U+${formatHex(cp)} (${String.fromCodePoint(cp)})`)
    }
  }
  assert.deepEqual(
    missing,
    [],
    `Latin/punctuation characters missing from ${INTER_SUBSET_REL} (run "npm run font:subset:inter"): ${missing.join(", ")}`,
  )

  // Negative control: dynamically select a codepoint present in upstream Inter
  // but unused by the site, so legitimate future content (e.g. "é") does not break the test.
  const usedCodepoints = new Set<number>(codepoints)
  const unusedSourceCodepoint = (Array.from(sourceCmap) as number[])
    .sort((a, b) => a - b)
    .find((cp) => !usedCodepoints.has(cp))
  assert.notEqual(
    unusedSourceCodepoint,
    undefined,
    "expected upstream Inter cmap to contain at least one codepoint unused by the site",
  )
  assert.equal(
    subsetCmap.has(unusedSourceCodepoint),
    false,
    `negative control: unused upstream codepoint U+${formatHex(unusedSourceCodepoint)} (${String.fromCodePoint(unusedSourceCodepoint!)}) should not be in the Inter subset`,
  )
})

test("extractNonAsciiInterCodepointsFromText detects literal characters, JS escapes, and HTML numeric entities", () => {
  const sourceCmap = readWoff2CmapCodepoints(SOURCE_WOFF2_PATH)
  const sample = 'café \\u00A9 \\u{2014} &#x2019; &#8220; \\\\u00E8'
  const cps = extractNonAsciiInterCodepointsFromText(sample, sourceCmap)

  assert.equal(cps.has(0x00e9), true, "should extract literal é (U+00E9)")
  assert.equal(cps.has(0x00a9), true, "should extract \\u00A9 (©)")
  assert.equal(cps.has(0x2014), true, "should extract \\u{2014} (—)")
  assert.equal(cps.has(0x2019), true, "should extract &#x2019; (’)")
  assert.equal(cps.has(0x201c), true, "should extract &#8220; (“)")
  assert.equal(cps.has(0x00e8), false, "should ignore double-escaped \\\\u00E8")
})

test("upstream Inter OFL 1.1 license notice is retained verbatim in public/fonts/OFL-Inter.txt for static export", () => {
  assert.ok(fs.existsSync(PUBLIC_LICENSE_PATH), `missing exported Inter OFL notice at ${INTER_LICENSE_PUBLIC_REL}`)
  assert.ok(fs.existsSync(SOURCE_LICENSE_PATH), `missing upstream Inter LICENSE at ${INTER_LICENSE_SOURCE_REL}`)

  const oflText = fs.readFileSync(PUBLIC_LICENSE_PATH, "utf8")
  assert.match(
    oflText,
    /^Copyright 2016 The Inter Project Authors \(https:\/\/github\.com\/rsms\/inter\)/,
    "OFL-Inter.txt must retain the upstream Inter Project Authors copyright header",
  )
  assert.match(oflText, /SIL OPEN FONT LICENSE Version 1\.1/, "OFL-Inter.txt must contain the full SIL OFL 1.1 text")
  assert.equal(
    sha256File(PUBLIC_LICENSE_PATH),
    sha256File(SOURCE_LICENSE_PATH),
    "public/fonts/OFL-Inter.txt must match node_modules/@fontsource-variable/inter/LICENSE verbatim",
  )
})

test("app/fonts/inter-latin-manifest.json pins source hash, license hash, output hash, and Python tool versions", () => {
  assert.ok(fs.existsSync(MANIFEST_PATH), `missing ${INTER_MANIFEST_REL}; run "npm run font:subset:inter"`)
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"))

  assert.equal(manifest.source.package, "@fontsource-variable/inter")
  assert.equal(sha256File(SOURCE_WOFF2_PATH), manifest.source.sha256, "source Inter WOFF2 SHA-256 matches manifest")
  assert.equal(sha256File(SOURCE_LICENSE_PATH), manifest.source.licenseSha256, "source Inter LICENSE SHA-256 matches manifest")
  assert.equal(sha256File(PUBLIC_LICENSE_PATH), manifest.outputs.license.sha256, "public Inter OFL notice SHA-256 matches manifest")
  assert.equal(sha256File(SUBSET_WOFF2_PATH), manifest.outputs.subsetWoff2.sha256, "subset Inter WOFF2 SHA-256 matches manifest")

  const reqText = fs.readFileSync(REQUIREMENTS_PATH, "utf8")
  assert.match(reqText, new RegExp(`^fonttools==${manifest.tools.fonttools.replace(/\./g, "\\.")}$`, "m"))
  assert.match(reqText, new RegExp(`^brotli==${manifest.tools.brotli.replace(/\./g, "\\.")}$`, "m"))
})

test("app/layout.tsx loads the subsetted Inter WOFF2 with weight 400 700", () => {
  const layout = fs.readFileSync(LAYOUT_PATH, "utf8")
  assert.doesNotMatch(
    layout,
    /@fontsource-variable\/inter/,
    "app/layout.tsx must not reference the full @fontsource-variable/inter WOFF2",
  )
  assert.match(
    layout,
    /src:\s*["']\.\/fonts\/inter-latin-subset-wght-normal\.woff2["']/,
    "app/layout.tsx must point localFont to ./fonts/inter-latin-subset-wght-normal.woff2",
  )
  assert.match(
    layout,
    /weight:\s*["']400 700["']/,
    'app/layout.tsx must set Inter localFont weight to "400 700"',
  )
})
