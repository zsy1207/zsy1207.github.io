#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const {
  FALLBACK_SHARDS,
  GENERATED_CSS_REL,
  collectSiteCjkCodepoints,
  readWoff2CmapCodepoints,
  readWoff2WeightAxis,
  sha256Buffer,
  sha256File,
  toUnicodeRanges,
} = require('./cjk-font-utils.cjs')

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')

const UPSTREAM_REPO = 'google/fonts'
const UPSTREAM_COMMIT = 'a85815a42757630ce188fdad368c2dfc444d4773'
const UPSTREAM_TTF_URL =
  `https://raw.githubusercontent.com/${UPSTREAM_REPO}/${UPSTREAM_COMMIT}/ofl/notosanssc/NotoSansSC%5Bwght%5D.ttf`
const UPSTREAM_TTF_SHA256 = 'a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da'
const UPSTREAM_OFL_URL =
  `https://raw.githubusercontent.com/${UPSTREAM_REPO}/${UPSTREAM_COMMIT}/ofl/notosanssc/OFL.txt`
const UPSTREAM_OFL_SHA256 = '1c05c68c34f9708415aada51f17e1b0092d2cea709bf4a94cd38114f9e73d7d9'

const PINNED_FONTTOOLS_VERSION = '4.69.1'
const PINNED_BROTLI_VERSION = '1.2.1'

const FONTS_DIR = path.join(ROOT_DIR, 'app', 'fonts')
const OUTPUT_SUBSET_FONT_PATH = path.join(FONTS_DIR, 'noto-sans-sc-subset-wght-normal.woff2')
const OUTPUT_CSS_PATH = path.join(ROOT_DIR, GENERATED_CSS_REL)
const OUTPUT_MANIFEST_PATH = path.join(FONTS_DIR, 'noto-sans-sc-manifest.json')
const PUBLIC_OFL_PATH = path.join(ROOT_DIR, 'public', 'fonts', 'OFL-Noto-Sans-SC.txt')
const DEFAULT_CACHE_TTF = path.join(ROOT_DIR, '.cache', 'fonts', `NotoSansSC-wght-${UPSTREAM_COMMIT.slice(0, 12)}.ttf`)
const LEGACY_CACHE_TTF = path.join(ROOT_DIR, '.cache', 'fonts', 'NotoSansSC[wght].ttf')

function parseCliArgs() {
  const args = process.argv.slice(2)
  let source = null
  let rebuildFallback = false
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--source' && args[i + 1]) {
      source = path.resolve(args[i + 1])
      i += 1
    } else if (args[i].startsWith('--source=')) {
      source = path.resolve(args[i].slice('--source='.length))
    } else if (args[i] === '--rebuild-fallback') {
      rebuildFallback = true
    }
  }
  if (!source && process.env.NOTO_SANS_SC_TTF) {
    source = path.resolve(process.env.NOTO_SANS_SC_TTF)
  }
  return { source, rebuildFallback }
}

function verifyPythonToolVersions() {
  let raw
  try {
    raw = execFileSync(
      'python3',
      ['-c', 'import json, fontTools, brotli; print(json.dumps({"fonttools": fontTools.__version__, "brotli": brotli.__version__}))'],
      { encoding: 'utf8' },
    )
  } catch (error) {
    throw new Error(
      `Python 3 with pinned fonttools==${PINNED_FONTTOOLS_VERSION} and brotli==${PINNED_BROTLI_VERSION} is required (pip install -r scripts/font-subset-requirements.txt).\n${error.message}`,
    )
  }
  const versions = JSON.parse(raw.trim())
  if (versions.fonttools !== PINNED_FONTTOOLS_VERSION || versions.brotli !== PINNED_BROTLI_VERSION) {
    throw new Error(
      `Tool version mismatch for reproducible font build: expected fonttools==${PINNED_FONTTOOLS_VERSION}, brotli==${PINNED_BROTLI_VERSION}; found fonttools==${versions.fonttools}, brotli==${versions.brotli}. Install pinned versions with: pip install -r scripts/font-subset-requirements.txt`,
    )
  }
  return versions
}

function assertFileSha256(filePath, expectedSha256, label) {
  const actual = sha256File(filePath)
  if (actual !== expectedSha256) {
    throw new Error(
      `SHA-256 mismatch for ${label} (${filePath}): expected ${expectedSha256}, got ${actual}`,
    )
  }
  return actual
}

async function resolveSourceTtf(explicitSource) {
  if (explicitSource) {
    if (!fs.existsSync(explicitSource)) {
      throw new Error(`Specified source font does not exist: ${explicitSource}`)
    }
    assertFileSha256(explicitSource, UPSTREAM_TTF_SHA256, 'source NotoSansSC[wght].ttf')
    return explicitSource
  }

  for (const candidate of [DEFAULT_CACHE_TTF, LEGACY_CACHE_TTF]) {
    if (fs.existsSync(candidate)) {
      const actual = sha256File(candidate)
      if (actual === UPSTREAM_TTF_SHA256) {
        return candidate
      }
      console.warn(`Cached font ${path.relative(ROOT_DIR, candidate)} SHA-256 mismatch (${actual}); re-downloading pinned source...`)
    }
  }

  fs.mkdirSync(path.dirname(DEFAULT_CACHE_TTF), { recursive: true })
  console.log(`Downloading pinned Noto Sans SC Variable TTF from ${UPSTREAM_TTF_URL}...`)
  const response = await fetch(UPSTREAM_TTF_URL)
  if (!response.ok) {
    throw new Error(`Failed to download Noto Sans SC TTF: HTTP ${response.status} ${response.statusText}`)
  }
  const buffer = Buffer.from(await response.arrayBuffer())
  const actualSha = sha256Buffer(buffer)
  if (actualSha !== UPSTREAM_TTF_SHA256) {
    throw new Error(
      `Downloaded NotoSansSC[wght].ttf SHA-256 mismatch: expected ${UPSTREAM_TTF_SHA256}, got ${actualSha}`,
    )
  }
  fs.writeFileSync(DEFAULT_CACHE_TTF, buffer)
  console.log(`Cached verified source font at ${path.relative(ROOT_DIR, DEFAULT_CACHE_TTF)} (${buffer.length} bytes)`)
  return DEFAULT_CACHE_TTF
}

async function ensureUpstreamLicense() {
  if (fs.existsSync(PUBLIC_OFL_PATH) && sha256File(PUBLIC_OFL_PATH) === UPSTREAM_OFL_SHA256) {
    return
  }
  fs.mkdirSync(path.dirname(PUBLIC_OFL_PATH), { recursive: true })
  console.log(`Downloading pinned upstream OFL notice from ${UPSTREAM_OFL_URL}...`)
  const response = await fetch(UPSTREAM_OFL_URL)
  if (!response.ok) {
    throw new Error(`Failed to download upstream OFL.txt: HTTP ${response.status} ${response.statusText}`)
  }
  const buffer = Buffer.from(await response.arrayBuffer())
  const actualSha = sha256Buffer(buffer)
  if (actualSha !== UPSTREAM_OFL_SHA256) {
    throw new Error(`Downloaded OFL.txt SHA-256 mismatch: expected ${UPSTREAM_OFL_SHA256}, got ${actualSha}`)
  }
  fs.writeFileSync(PUBLIC_OFL_PATH, buffer)
  console.log(`Wrote verified upstream OFL notice to ${path.relative(ROOT_DIR, PUBLIC_OFL_PATH)}`)
}

function runFontSubset(sourceTtf, outputPath, unicodeRange) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true })
  const args = [
    '-m', 'fontTools.subset',
    sourceTtf,
    `--output-file=${outputPath}`,
    '--flavor=woff2',
    `--unicodes=${unicodeRange}`,
    '--layout-features=*',
    '--no-recalc-timestamp',
  ]
  try {
    execFileSync('python3', args, { stdio: 'inherit' })
  } catch (error) {
    throw new Error(
      `fontTools.subset failed. Install pinned dependencies with: pip install -r scripts/font-subset-requirements.txt\n${error.message}`,
    )
  }
}

function buildFallbackShards(sourceTtf, rebuildFallback) {
  let existingManifest = null
  if (!rebuildFallback && fs.existsSync(OUTPUT_MANIFEST_PATH)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(OUTPUT_MANIFEST_PATH, 'utf8'))
      const samePin =
        parsed.upstream?.commit === UPSTREAM_COMMIT &&
        parsed.upstream?.ttfSha256 === UPSTREAM_TTF_SHA256 &&
        parsed.tools?.fonttools === PINNED_FONTTOOLS_VERSION &&
        parsed.tools?.brotli === PINNED_BROTLI_VERSION
      if (samePin && Array.isArray(parsed.outputs?.fallbackShards)) {
        existingManifest = parsed
      }
    } catch {
      existingManifest = null
    }
  }

  const existingById = new Map(
    (existingManifest?.outputs?.fallbackShards ?? []).map((entry) => [entry.id, entry]),
  )

  const shardRecords = []
  let reusedCount = 0
  let builtCount = 0

  for (const shard of FALLBACK_SHARDS) {
    const outputPath = path.join(FONTS_DIR, shard.fileName)
    const prev = existingById.get(shard.id)
    const canReuse =
      !rebuildFallback &&
      prev &&
      prev.unicodeRange === shard.unicodeRange &&
      prev.sha256 &&
      fs.existsSync(outputPath) &&
      sha256File(outputPath) === prev.sha256

    if (canReuse) {
      reusedCount += 1
    } else {
      runFontSubset(sourceTtf, outputPath, shard.unicodeRange)
      builtCount += 1
    }

    const cmap = readWoff2CmapCodepoints(outputPath)
    const weightAxis = readWoff2WeightAxis(outputPath)
    if (!weightAxis.isVariable || weightAxis.minWeight > 100 || weightAxis.maxWeight < 900) {
      throw new Error(
        `Fallback shard ${shard.fileName} is not a 100..900 variable font: ${JSON.stringify(weightAxis)}`,
      )
    }

    shardRecords.push({
      id: shard.id,
      label: shard.label,
      path: `app/fonts/${shard.fileName}`,
      bytes: fs.statSync(outputPath).size,
      sha256: sha256File(outputPath),
      cmapCodepoints: cmap.size,
      unicodeRange: shard.unicodeRange,
      weightAxis,
    })
  }

  console.log(
    `Prepared ${shardRecords.length} variable fallback shards (${builtCount} built, ${reusedCount} reused from verified hashes)`,
  )
  return shardRecords
}

function writeSubsetCss(siteUnicodeRange) {
  // Partitioned variable fallback shards are declared FIRST and the compact site
  // subset LAST under the same font-family ('Noto Sans SC Variable'). Per CSS
  // Fonts Level 4 Section 5.2, browsers match @font-face rules in reverse
  // declaration order: normal site pages hit the 156 KB site subset first (zero
  // eager download of any fallback shard), while any uncovered radical, escaped,
  // entity-encoded, or future CJK glyph fetches ONLY its matching variable shard
  // (~60-386 KiB, wght 100 900) on demand — even with JavaScript disabled.
  const lines = [
    '/*! Noto Sans SC (Source Han Sans) — Copyright 2014-2021 Adobe (http://www.adobe.com/), SIL Open Font License 1.1: /fonts/OFL-Noto-Sans-SC.txt */',
    '/* Generated by scripts/build-cjk-font-subset.mjs — do not edit manually. */',
  ]

  for (const shard of FALLBACK_SHARDS) {
    lines.push(
      '@font-face {',
      "  font-family: 'Noto Sans SC Variable';",
      '  font-style: normal;',
      '  font-display: swap;',
      '  font-weight: 100 900;',
      `  src: url(./fonts/${shard.fileName}) format('woff2');`,
      `  unicode-range: ${shard.unicodeRange};`,
      '}',
    )
  }

  lines.push(
    '@font-face {',
    "  font-family: 'Noto Sans SC Variable';",
    '  font-style: normal;',
    '  font-display: swap;',
    '  font-weight: 100 900;',
    "  src: url(./fonts/noto-sans-sc-subset-wght-normal.woff2) format('woff2');",
    `  unicode-range: ${siteUnicodeRange};`,
    '}',
    '',
  )

  const css = lines.join('\n')
  fs.writeFileSync(OUTPUT_CSS_PATH, css, 'utf8')
  return Buffer.from(css, 'utf8')
}

function writeManifest({ subsetCmapSize, subsetWeightAxis, fallbackShards, cssBuf }) {
  const manifest = {
    upstream: {
      repo: UPSTREAM_REPO,
      commit: UPSTREAM_COMMIT,
      ttfUrl: UPSTREAM_TTF_URL,
      ttfSha256: UPSTREAM_TTF_SHA256,
      oflUrl: UPSTREAM_OFL_URL,
      oflSha256: UPSTREAM_OFL_SHA256,
      copyright: "Copyright 2014-2021 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'",
      license: 'SIL Open Font License 1.1',
      exportedLicensePath: '/fonts/OFL-Noto-Sans-SC.txt',
    },
    tools: {
      fonttools: PINNED_FONTTOOLS_VERSION,
      brotli: PINNED_BROTLI_VERSION,
      requirementsFile: 'scripts/font-subset-requirements.txt',
    },
    outputs: {
      subsetWoff2: {
        path: 'app/fonts/noto-sans-sc-subset-wght-normal.woff2',
        bytes: fs.statSync(OUTPUT_SUBSET_FONT_PATH).size,
        sha256: sha256File(OUTPUT_SUBSET_FONT_PATH),
        cmapCodepoints: subsetCmapSize,
        weightAxis: subsetWeightAxis,
      },
      fallbackShards,
      css: {
        path: 'app/noto-sans-sc-subset.css',
        bytes: cssBuf.length,
        gzipBytes: zlib.gzipSync(cssBuf).length,
        sha256: sha256Buffer(cssBuf),
      },
    },
  }
  fs.writeFileSync(OUTPUT_MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  return manifest
}

async function main() {
  const { source, rebuildFallback } = parseCliArgs()
  verifyPythonToolVersions()
  await ensureUpstreamLicense()

  const { files, codepoints } = collectSiteCjkCodepoints(ROOT_DIR)
  if (codepoints.length === 0) {
    throw new Error('No CJK or fullwidth characters found in source directories.')
  }

  const ranges = toUnicodeRanges(codepoints)
  const siteUnicodeRange = ranges.join(',')
  const sourceTtf = await resolveSourceTtf(source)

  runFontSubset(sourceTtf, OUTPUT_SUBSET_FONT_PATH, siteUnicodeRange)
  const fallbackShards = buildFallbackShards(sourceTtf, rebuildFallback)
  const cssBuf = writeSubsetCss(siteUnicodeRange)

  const subsetCmap = readWoff2CmapCodepoints(OUTPUT_SUBSET_FONT_PATH)
  const subsetWeightAxis = readWoff2WeightAxis(OUTPUT_SUBSET_FONT_PATH)
  if (!subsetWeightAxis.isVariable || subsetWeightAxis.minWeight > 100 || subsetWeightAxis.maxWeight < 900) {
    throw new Error(`Site subset WOFF2 is not a 100..900 variable font: ${JSON.stringify(subsetWeightAxis)}`)
  }

  const manifest = writeManifest({
    subsetCmapSize: subsetCmap.size,
    subsetWeightAxis,
    fallbackShards,
    cssBuf,
  })

  const maxShard = fallbackShards.reduce((max, s) => (s.bytes > max.bytes ? s : max), fallbackShards[0])
  const totalFallbackCmap = fallbackShards.reduce((sum, s) => sum + s.cmapCodepoints, 0)
  console.log(`Scanned ${files.length} files -> ${codepoints.length} unique CJK/fullwidth characters (${ranges.length} unicode-range tokens)`)
  console.log(`Wrote ${manifest.outputs.subsetWoff2.path} (${manifest.outputs.subsetWoff2.bytes} bytes, ${subsetCmap.size} cmap codepoints, SHA-256 ${manifest.outputs.subsetWoff2.sha256.slice(0, 12)}...)`)
  console.log(`Wrote ${fallbackShards.length} variable fallback shards (${totalFallbackCmap} total cmap glyphs, largest shard ${maxShard.path} = ${maxShard.bytes} bytes)`)
  console.log(`Wrote ${manifest.outputs.css.path} (${manifest.outputs.css.bytes} bytes raw, ${manifest.outputs.css.gzipBytes} bytes gzip)`)
  console.log(`Wrote ${path.relative(ROOT_DIR, OUTPUT_MANIFEST_PATH)}`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
