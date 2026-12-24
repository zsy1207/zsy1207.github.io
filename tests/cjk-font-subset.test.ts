import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const {
  BROAD_CJK_UNICODE_RANGE,
  GENERATED_CSS_REL,
  collectSiteCjkCodepoints,
  extractCjkCodepointsFromText,
  formatHex,
  isCodepointInRanges,
  parseFontFaceRules,
  readWoff2CmapCodepoints,
  sha256File,
} = require("../scripts/cjk-font-utils.cjs")

const ROOT_DIR = process.cwd()
const SUBSET_CSS_PATH = path.join(ROOT_DIR, GENERATED_CSS_REL)
const SUBSET_WOFF2_PATH = path.join(ROOT_DIR, "app", "fonts", "noto-sans-sc-subset-wght-normal.woff2")
const FALLBACK_WOFF2_PATH = path.join(ROOT_DIR, "app", "fonts", "noto-sans-sc-fallback-cjk-normal.woff2")
const MANIFEST_PATH = path.join(ROOT_DIR, "app", "fonts", "noto-sans-sc-manifest.json")
const PUBLIC_LICENSE_PATH = path.join(ROOT_DIR, "public", "fonts", "OFL-Noto-Sans-SC.txt")
const LEGACY_APP_LICENSE_PATH = path.join(ROOT_DIR, "app", "fonts", "OFL-Noto-Sans-SC.txt")
const BUILD_SCRIPT_PATH = path.join(ROOT_DIR, "scripts", "build-cjk-font-subset.mjs")
const REQUIREMENTS_PATH = path.join(ROOT_DIR, "scripts", "font-subset-requirements.txt")
const LAYOUT_PATH = path.join(ROOT_DIR, "app", "layout.tsx")

test("app/noto-sans-sc-subset.css declares broad fallback then site subset with real cmap coverage", () => {
  assert.ok(fs.existsSync(SUBSET_CSS_PATH), `missing ${GENERATED_CSS_REL}; run "npm run font:subset"`)
  assert.ok(fs.existsSync(SUBSET_WOFF2_PATH), 'missing subset woff2; run "npm run font:subset"')
  assert.ok(fs.existsSync(FALLBACK_WOFF2_PATH), 'missing broad fallback woff2; run "npm run font:subset"')

  const cssText = fs.readFileSync(SUBSET_CSS_PATH, "utf8")
  assert.match(
    cssText,
    /\/\*![\s\S]*Copyright 2014-2021 Adobe[\s\S]*\/fonts\/OFL-Noto-Sans-SC\.txt[\s\S]*\*\//,
    "expected preserved /*! ... */ Adobe OFL license comment referencing /fonts/OFL-Noto-Sans-SC.txt",
  )

  const rules = parseFontFaceRules(cssText)
  assert.equal(rules.length, 2, `expected 2 @font-face rules (broad fallback + site subset), found ${rules.length}`)

  const [fallbackRule, subsetRule] = rules
  for (const rule of rules) {
    assert.equal(rule.fontFamily, "Noto Sans SC Variable")
    assert.equal(rule.fontWeight, "100 900")
    assert.equal(rule.fontDisplay, "swap")
  }

  assert.match(fallbackRule.src ?? "", /noto-sans-sc-fallback-cjk-normal\.woff2$/)
  assert.equal(fallbackRule.unicodeRangeRaw, BROAD_CJK_UNICODE_RANGE)
  assert.match(subsetRule.src ?? "", /noto-sans-sc-subset-wght-normal\.woff2$/)

  const { files, codepoints } = collectSiteCjkCodepoints(ROOT_DIR)
  assert.ok(files.length > 0, "expected source files to scan")
  assert.ok(codepoints.length > 0, "expected CJK/fullwidth characters in site")

  const subsetCmap = readWoff2CmapCodepoints(SUBSET_WOFF2_PATH)
  const missingFromCss: string[] = []
  const missingFromCmap: string[] = []
  for (const cp of codepoints) {
    const label = `U+${formatHex(cp)} (${String.fromCodePoint(cp)})`
    if (!isCodepointInRanges(cp, subsetRule.unicodeRanges)) {
      missingFromCss.push(label)
    }
    if (!subsetCmap.has(cp)) {
      missingFromCmap.push(label)
    }
  }

  assert.deepEqual(
    missingFromCss,
    [],
    `CJK/fullwidth characters missing from site subset CSS unicode-range (run "npm run font:subset"): ${missingFromCss.join(", ")}`,
  )
  assert.deepEqual(
    missingFromCmap,
    [],
    `CJK/fullwidth characters missing from site subset WOFF2 cmap (run "npm run font:subset"): ${missingFromCmap.join(", ")}`,
  )

  // Verify the broad-coverage fallback WOFF2 real cmap covers unknown/future CJK characters.
  const fallbackCmap = readWoff2CmapCodepoints(FALLBACK_WOFF2_PATH)
  assert.ok(fallbackCmap.size > 25_000, `expected broad fallback cmap to have >25,000 glyphs, got ${fallbackCmap.size}`)
  const broadProbes: Array<[number, string]> = [
    [0x9f8d, "龍 (Traditional/uncommon BMP)"],
    [0x9f9c, "龜 (Traditional/uncommon BMP)"],
    [0x3400, "㐀 (CJK Ext A)"],
    [0x3001, "、 (CJK punctuation)"],
    [0xff0c, "， (Fullwidth comma)"],
    [0x20087, "𠂇 (CJK Ext B)"],
  ]
  for (const [cp, desc] of broadProbes) {
    assert.ok(
      isCodepointInRanges(cp, fallbackRule.unicodeRanges),
      `broad fallback CSS unicode-range missing U+${formatHex(cp)} ${desc}`,
    )
    assert.ok(
      fallbackCmap.has(cp),
      `broad fallback WOFF2 real cmap missing U+${formatHex(cp)} ${desc}`,
    )
  }
})

test("extractCjkCodepointsFromText catches TS/JS unicode escapes, surrogate pairs, HTML/Markdown entities, and CSS escapes", () => {
  const tsSample = 'const dragon = "\\u9F8D"; const turtle = "\\u{9F9C}"; const extB = "\\uD840\\uDC00"; const escaped = "\\\\u9F99";'
  const tsCps = extractCjkCodepointsFromText(tsSample, ".ts")
  assert.equal(tsCps.has(0x9f8d), true, "should extract \\u9F8D (龍)")
  assert.equal(tsCps.has(0x9f9c), true, "should extract \\u{9F9C} (龜)")
  assert.equal(tsCps.has(0x20000), true, "should extract surrogate pair \\uD840\\uDC00 (𠀀)")
  assert.equal(tsCps.has(0x9f99), false, "should ignore double-escaped \\\\u9F99")

  const mdSample = "Entities: &#x9F8D; &#X9f9c; and decimal &#40845; and &#40860;."
  const mdCps = extractCjkCodepointsFromText(mdSample, ".md")
  assert.equal(mdCps.has(0x9f8d), true, "should extract &#x9F8D; / &#40845; (龍)")
  assert.equal(mdCps.has(0x9f9c), true, "should extract &#X9f9c; / &#40860; (龜)")

  const cssSample = '.quote::before { content: "\\9F8D \\FF0C"; }'
  const cssCps = extractCjkCodepointsFromText(cssSample, ".css")
  assert.equal(cssCps.has(0x9f8d), true, "should extract CSS escape \\9F8D")
  assert.equal(cssCps.has(0xff0c), true, "should extract CSS escape \\FF0C")

  // Verify the site subset guard rejects uncovered escaped/entity CJK codepoints.
  const subsetCmap = readWoff2CmapCodepoints(SUBSET_WOFF2_PATH)
  assert.equal(subsetCmap.has(0x9f8d), false, "negative control: 龍 should not be in the current site subset cmap")
})

test("upstream Adobe OFL 1.1 license notice is retained verbatim in public/fonts/ for static export", () => {
  assert.ok(fs.existsSync(PUBLIC_LICENSE_PATH), "missing exported OFL notice at public/fonts/OFL-Noto-Sans-SC.txt")
  assert.equal(
    fs.existsSync(LEGACY_APP_LICENSE_PATH),
    false,
    "stale app/fonts/OFL-Noto-Sans-SC.txt should be removed in favor of public/fonts/OFL-Noto-Sans-SC.txt",
  )

  const oflText = fs.readFileSync(PUBLIC_LICENSE_PATH, "utf8")
  assert.match(
    oflText,
    /^Copyright 2014-2021 Adobe \(http:\/\/www\.adobe\.com\/\), with Reserved Font Name 'Source'/,
    "OFL notice must retain the upstream Adobe 2014-2021 copyright header",
  )
  assert.doesNotMatch(oflText, /Google Inc\./, "OFL notice must not misattribute copyright to Google Inc.")
  assert.match(oflText, /SIL OPEN FONT LICENSE Version 1\.1/)
})

test("reproducibility manifest and build script pin upstream commit, source hashes, and tool versions", () => {
  assert.ok(fs.existsSync(MANIFEST_PATH), 'missing app/fonts/noto-sans-sc-manifest.json; run "npm run font:subset"')
  assert.ok(fs.existsSync(REQUIREMENTS_PATH), "missing scripts/font-subset-requirements.txt")

  const scriptText = fs.readFileSync(BUILD_SCRIPT_PATH, "utf8")
  assert.doesNotMatch(
    scriptText,
    /raw\.githubusercontent\.com\/google\/fonts\/main\//,
    "build-cjk-font-subset.mjs must pin an immutable commit SHA instead of /main/",
  )

  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"))
  assert.match(manifest.upstream.commit, /^[0-9a-f]{40}$/, "upstream commit must be a full 40-char SHA")
  assert.match(manifest.upstream.ttfSha256, /^[0-9a-f]{64}$/, "upstream TTF SHA-256 must be pinned")
  assert.match(manifest.upstream.oflSha256, /^[0-9a-f]{64}$/, "upstream OFL SHA-256 must be pinned")

  const reqText = fs.readFileSync(REQUIREMENTS_PATH, "utf8")
  assert.match(reqText, new RegExp(`^fonttools==${manifest.tools.fonttools.replace(/\./g, "\\.")}$`, "m"))
  assert.match(reqText, new RegExp(`^brotli==${manifest.tools.brotli.replace(/\./g, "\\.")}$`, "m"))

  assert.equal(sha256File(PUBLIC_LICENSE_PATH), manifest.upstream.oflSha256, "public OFL SHA-256 matches manifest")
  assert.equal(sha256File(SUBSET_WOFF2_PATH), manifest.outputs.subsetWoff2.sha256, "subset WOFF2 SHA-256 matches manifest")
  assert.equal(sha256File(FALLBACK_WOFF2_PATH), manifest.outputs.fallbackWoff2.sha256, "fallback WOFF2 SHA-256 matches manifest")
  assert.equal(sha256File(SUBSET_CSS_PATH), manifest.outputs.css.sha256, "subset CSS SHA-256 matches manifest")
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
