import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const {
  FALLBACK_SHARDS,
  GENERATED_CSS_REL,
  collectSiteCjkCodepoints,
  extractCjkCodepointsFromText,
  formatHex,
  isCodepointInRanges,
  parseFontFaceRules,
  readWoff2CmapCodepoints,
  readWoff2WeightAxis,
  sha256File,
} = require("../scripts/cjk-font-utils.cjs")

const ROOT_DIR = process.cwd()
const FONTS_DIR = path.join(ROOT_DIR, "app", "fonts")
const SUBSET_CSS_PATH = path.join(ROOT_DIR, GENERATED_CSS_REL)
const SUBSET_WOFF2_PATH = path.join(FONTS_DIR, "noto-sans-sc-subset-wght-normal.woff2")
const LEGACY_MONOLITHIC_FALLBACK_PATH = path.join(FONTS_DIR, "noto-sans-sc-fallback-cjk-normal.woff2")
const MANIFEST_PATH = path.join(FONTS_DIR, "noto-sans-sc-manifest.json")
const PUBLIC_LICENSE_PATH = path.join(ROOT_DIR, "public", "fonts", "OFL-Noto-Sans-SC.txt")
const LEGACY_APP_LICENSE_PATH = path.join(FONTS_DIR, "OFL-Noto-Sans-SC.txt")
const BUILD_SCRIPT_PATH = path.join(ROOT_DIR, "scripts", "build-cjk-font-subset.mjs")
const REQUIREMENTS_PATH = path.join(ROOT_DIR, "scripts", "font-subset-requirements.txt")
const LAYOUT_PATH = path.join(ROOT_DIR, "app", "layout.tsx")
const MAX_SINGLE_FALLBACK_SHARD_BYTES = 500 * 1024

test("app/noto-sans-sc-subset.css declares partitioned variable fallback shards then site subset with real cmap and fvar coverage", () => {
  assert.ok(fs.existsSync(SUBSET_CSS_PATH), `missing ${GENERATED_CSS_REL}; run "npm run font:subset"`)
  assert.ok(fs.existsSync(SUBSET_WOFF2_PATH), 'missing subset woff2; run "npm run font:subset"')
  assert.equal(
    fs.existsSync(LEGACY_MONOLITHIC_FALLBACK_PATH),
    false,
    "legacy 4 MB monolithic static fallback WOFF2 should be removed in favor of partitioned variable shards",
  )

  const cssText = fs.readFileSync(SUBSET_CSS_PATH, "utf8")
  assert.match(
    cssText,
    /\/\*![\s\S]*Copyright 2014-2021 Adobe[\s\S]*\/fonts\/OFL-Noto-Sans-SC\.txt[\s\S]*\*\//,
    "expected preserved /*! ... */ Adobe OFL license comment referencing /fonts/OFL-Noto-Sans-SC.txt",
  )

  const rules = parseFontFaceRules(cssText)
  assert.equal(
    rules.length,
    FALLBACK_SHARDS.length + 1,
    `expected ${FALLBACK_SHARDS.length + 1} @font-face rules (${FALLBACK_SHARDS.length} variable fallback shards + 1 site subset), found ${rules.length}`,
  )

  const fallbackRules = rules.slice(0, FALLBACK_SHARDS.length)
  const subsetRule = rules[FALLBACK_SHARDS.length]
  for (const rule of rules) {
    assert.equal(rule.fontFamily, "Noto Sans SC Variable")
    assert.equal(rule.fontWeight, "100 900")
    assert.equal(rule.fontDisplay, "swap")
  }
  assert.match(subsetRule.src ?? "", /noto-sans-sc-subset-wght-normal\.woff2$/)

  // Verify the site subset is a genuine 100..900 variable font and covers every site CJK character.
  const subsetAxis = readWoff2WeightAxis(SUBSET_WOFF2_PATH)
  assert.equal(subsetAxis.isVariable, true, "site subset WOFF2 must be a variable font")
  assert.ok(subsetAxis.minWeight <= 100 && subsetAxis.maxWeight >= 900, `site subset wght axis must span 100..900, got ${JSON.stringify(subsetAxis)}`)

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

  // Verify every partitioned fallback shard is a genuine 100..900 variable font under 500 KiB
  // and that the union of real fallback cmaps retains the full baseline CJK cmap including radicals.
  const unionFallbackCmap = new Set<number>()
  for (let i = 0; i < FALLBACK_SHARDS.length; i += 1) {
    const shard = FALLBACK_SHARDS[i]
    const rule = fallbackRules[i]
    const shardPath = path.join(FONTS_DIR, shard.fileName)
    assert.ok(fs.existsSync(shardPath), `missing fallback shard ${shard.fileName}; run "npm run font:subset"`)
    assert.match(rule.src ?? "", new RegExp(`${shard.fileName.replace(/\./g, "\\.")}$`))
    assert.equal(rule.unicodeRangeRaw, shard.unicodeRange)

    const bytes = fs.statSync(shardPath).size
    assert.ok(
      bytes <= MAX_SINGLE_FALLBACK_SHARD_BYTES,
      `fallback shard ${shard.fileName} is ${bytes} B, exceeding ${MAX_SINGLE_FALLBACK_SHARD_BYTES} B cap`,
    )

    const axis = readWoff2WeightAxis(shardPath)
    assert.equal(axis.isVariable, true, `fallback shard ${shard.fileName} must be a variable font`)
    assert.ok(
      axis.minWeight <= 100 && axis.maxWeight >= 900,
      `fallback shard ${shard.fileName} wght axis must span 100..900, got ${JSON.stringify(axis)}`,
    )

    const shardCmap = readWoff2CmapCodepoints(shardPath)
    assert.ok(shardCmap.size > 0, `fallback shard ${shard.fileName} cmap must be non-empty`)
    for (const cp of shardCmap) {
      unionFallbackCmap.add(cp)
    }
  }

  assert.ok(
    unionFallbackCmap.size > 29_000,
    `expected union of fallback shard cmaps to exceed 29,000 glyphs, got ${unionFallbackCmap.size}`,
  )
  const broadProbes: Array<[number, string]> = [
    [0x2103, "℃ (Degree Celsius)"],
    [0x2109, "℉ (Degree Fahrenheit)"],
    [0x2197, "↗ (North East Arrow)"],
    [0x2460, "① (Circled Digit One)"],
    [0x2461, "② (Circled Digit Two)"],
    [0x2600, "☀ (Black Sun with Rays)"],
    [0x2601, "☁ (Cloud)"],
    [0x2e80, "⺀ (CJK Radicals Supplement)"],
    [0x2f08, "⼈ (Kangxi Radical person)"],
    [0x2f24, "⼤ (Kangxi Radical big)"],
    [0x2fd5, "⿕ (Kangxi Radical flute)"],
    [0x2ff0, "⿰ (Ideographic Description)"],
    [0x9f8d, "龍 (Traditional/uncommon BMP)"],
    [0x9f9c, "龜 (Traditional/uncommon BMP)"],
    [0x3400, "㐀 (CJK Ext A)"],
    [0x3001, "、 (CJK punctuation)"],
    [0xfb00, "ﬀ (Latin Small Ligature FF)"],
    [0xfe10, "︐ (Vertical Forms)"],
    [0xfe50, "﹐ (Small Form Variants)"],
    [0xff0c, "， (Fullwidth comma)"],
    [0x1f100, "🄀 (Digit Zero Full Stop)"],
    [0x1f200, "🈀 (Enclosed Ideographic Supplement)"],
    [0x20087, "𠂇 (CJK Ext B)"],
  ]
  for (const [cp, desc] of broadProbes) {
    assert.ok(
      fallbackRules.some((rule: { unicodeRanges: Array<[number, number]> }) => isCodepointInRanges(cp, rule.unicodeRanges)),
      `partitioned fallback CSS unicode-ranges missing U+${formatHex(cp)} ${desc}`,
    )
    assert.ok(
      unionFallbackCmap.has(cp),
      `partitioned fallback WOFF2 real cmaps missing U+${formatHex(cp)} ${desc}`,
    )
  }
  assert.equal(
    subsetCmap.has(0x2197),
    true,
    "site subset WOFF2 cmap should include U+2197 (↗) used by Projects external links",
  )
})

test("extractCjkCodepointsFromText catches TS/JS unicode escapes, surrogate pairs, HTML/Markdown entities, radicals, symbols, and CSS escapes", () => {
  const tsSample = 'const dragon = "\\u9F8D"; const turtle = "\\u{9F9C}"; const radical = "\\u2F08"; const arrow = "\\u2197"; const extB = "\\uD840\\uDC00"; const escaped = "\\\\u9F99";'
  const tsCps = extractCjkCodepointsFromText(tsSample, ".ts")
  assert.equal(tsCps.has(0x9f8d), true, "should extract \\u9F8D (龍)")
  assert.equal(tsCps.has(0x9f9c), true, "should extract \\u{9F9C} (龜)")
  assert.equal(tsCps.has(0x2f08), true, "should extract \\u2F08 (⼈)")
  assert.equal(tsCps.has(0x2197), true, "should extract \\u2197 (↗)")
  assert.equal(tsCps.has(0x20000), true, "should extract surrogate pair \\uD840\\uDC00 (𠀀)")
  assert.equal(tsCps.has(0x9f99), false, "should ignore double-escaped \\\\u9F99")

  const mdSample = "Entities: &#x9F8D; &#X9f9c; &#x2F24; &#x2103; and decimal &#40845; and &#40860;."
  const mdCps = extractCjkCodepointsFromText(mdSample, ".md")
  assert.equal(mdCps.has(0x9f8d), true, "should extract &#x9F8D; / &#40845; (龍)")
  assert.equal(mdCps.has(0x9f9c), true, "should extract &#X9f9c; / &#40860; (龜)")
  assert.equal(mdCps.has(0x2f24), true, "should extract &#x2F24; (⼤)")
  assert.equal(mdCps.has(0x2103), true, "should extract &#x2103; (℃)")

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
  assert.equal(
    manifest.outputs.fallbackShards.length,
    FALLBACK_SHARDS.length,
    `manifest should record ${FALLBACK_SHARDS.length} fallback shards`,
  )
  for (const shard of manifest.outputs.fallbackShards) {
    const shardPath = path.join(ROOT_DIR, shard.path)
    assert.equal(sha256File(shardPath), shard.sha256, `fallback shard ${shard.path} SHA-256 matches manifest`)
  }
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
