const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const zlib = require('node:zlib')
const {
  BROAD_CJK_UNICODE_RANGE,
  GENERATED_CSS_REL,
  collectSiteCjkCodepoints,
  formatHex,
  isCodepointInRanges,
  parseFontFaceRules,
  readWoff2CmapCodepoints,
  sha256File,
} = require('../scripts/cjk-font-utils.cjs')

const MAX_TOTAL_RAW_CSS_BYTES = 45_000
const MAX_TOTAL_GZIP_CSS_BYTES = 12 * 1024

function listJsFiles(directory) {
  const files = []
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      files.push(...listJsFiles(fullPath))
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      files.push(fullPath)
    }
  }
  return files
}

function loadClientChunkFiles() {
  const rootDir = path.join(__dirname, '..')
  const chunksDir = path.join(rootDir, 'out', '_next', 'static', 'chunks')
  assert.ok(
    fs.existsSync(chunksDir),
    `expected built client chunks directory at ${chunksDir}; run "npm run build" before "npm run test:bundle"`,
  )

  const jsFiles = listJsFiles(chunksDir)
  assert.ok(jsFiles.length > 0, 'expected built client JS chunks under out/_next/static/chunks')
  return { rootDir, jsFiles }
}

function assertClientChunksExcludeArticleMarkdown(rootDir, jsFiles) {
  const articleBodySnippets = [
    'remote_connections = true',
    'ssh-keygen -t ed25519',
    'Get-Service ssh-agent',
    'Never execute the workload directly outside Slurm.',
  ]

  const leaks = []
  for (const file of jsFiles) {
    const content = fs.readFileSync(file, 'utf8')
    const matched = articleBodySnippets.filter((snippet) => content.includes(snippet))
    if (matched.length > 0) {
      leaks.push({ file: path.relative(rootDir, file), matched })
    }
  }

  assert.deepEqual(
    leaks,
    [],
    `client JS chunks must not bundle server-only blog article Markdown: ${JSON.stringify(leaks)}`,
  )
  console.log(`PASS built client JS chunks exclude server-only blog article Markdown (${jsFiles.length} chunks scanned)`)
}

function assertClientChunksExcludeTailwindMerge(rootDir, jsFiles) {
  const tailwindMergeSnippets = [
    'conflictingClassGroups',
    'conflictingClassGroupModifiers',
    'getClassGroupId',
    'getConflictingClassGroupIds',
    'tailwind-merge',
  ]

  const leaks = []
  for (const file of jsFiles) {
    const content = fs.readFileSync(file, 'utf8')
    const matched = tailwindMergeSnippets.filter((snippet) => content.includes(snippet))
    if (matched.length > 0) {
      leaks.push({ file: path.relative(rootDir, file), matched })
    }
  }

  assert.deepEqual(
    leaks,
    [],
    `client JS chunks must not bundle tailwind-merge: ${JSON.stringify(leaks)}`,
  )
  console.log(`PASS built client JS chunks exclude tailwind-merge (${jsFiles.length} chunks scanned)`)
}

function assertCssAndNotoFontBudget(rootDir) {
  const cssDir = path.join(rootDir, 'out', '_next', 'static', 'css')
  const mediaDir = path.join(rootDir, 'out', '_next', 'static', 'media')
  assert.ok(fs.existsSync(cssDir), `expected built CSS directory at ${cssDir}`)
  assert.ok(fs.existsSync(mediaDir), `expected built media directory at ${mediaDir}`)

  const cssFiles = fs.readdirSync(cssDir).filter((name) => name.endsWith('.css'))
  assert.ok(cssFiles.length > 0, 'expected at least one built CSS file under out/_next/static/css')

  let totalRawBytes = 0
  let totalGzipBytes = 0
  for (const name of cssFiles) {
    const buf = fs.readFileSync(path.join(cssDir, name))
    totalRawBytes += buf.length
    totalGzipBytes += zlib.gzipSync(buf).length
  }

  assert.ok(
    totalRawBytes <= MAX_TOTAL_RAW_CSS_BYTES,
    `built CSS raw size is ${totalRawBytes} B, exceeding the ${MAX_TOTAL_RAW_CSS_BYTES} B budget`,
  )
  assert.ok(
    totalGzipBytes <= MAX_TOTAL_GZIP_CSS_BYTES,
    `built CSS gzip size is ${totalGzipBytes} B, exceeding the ${MAX_TOTAL_GZIP_CSS_BYTES} B (12 KiB) budget`,
  )

  const notoWoff2Files = fs.readdirSync(mediaDir).filter((name) => /noto-sans-sc.*\.woff2$/i.test(name))
  const subsetFiles = notoWoff2Files.filter((name) => /noto-sans-sc-subset-.*\.woff2$/i.test(name))
  const fallbackFiles = notoWoff2Files.filter((name) => /noto-sans-sc-fallback-.*\.woff2$/i.test(name))
  assert.equal(
    notoWoff2Files.length,
    2,
    `expected exactly 2 noto-sans-sc .woff2 files (1 site subset + 1 broad fallback) in out/_next/static/media, found ${notoWoff2Files.length}: ${JSON.stringify(notoWoff2Files)}`,
  )
  assert.equal(subsetFiles.length, 1, `expected 1 noto-sans-sc-subset .woff2, found ${JSON.stringify(subsetFiles)}`)
  assert.equal(fallbackFiles.length, 1, `expected 1 noto-sans-sc-fallback .woff2, found ${JSON.stringify(fallbackFiles)}`)

  const subsetPath = path.join(mediaDir, subsetFiles[0])
  const fallbackPath = path.join(mediaDir, fallbackFiles[0])
  const subsetBytes = fs.statSync(subsetPath).size
  const fallbackBytes = fs.statSync(fallbackPath).size

  console.log(
    `PASS built CSS (${totalRawBytes} B raw / ${totalGzipBytes} B gzip across ${cssFiles.length} file(s)) and Noto WOFF2s (subset ${subsetFiles[0]} ${subsetBytes} B + on-demand fallback ${fallbackFiles[0]} ${fallbackBytes} B) within budget`,
  )
  return { subsetPath, fallbackPath }
}

function assertCjkSubsetAndFallbackCmap(rootDir, { subsetPath, fallbackPath }) {
  const subsetCssPath = path.join(rootDir, GENERATED_CSS_REL)
  assert.ok(fs.existsSync(subsetCssPath), `missing ${GENERATED_CSS_REL}; run "npm run font:subset"`)

  const rules = parseFontFaceRules(fs.readFileSync(subsetCssPath, 'utf8'))
  assert.equal(rules.length, 2, `expected 2 @font-face rules in ${GENERATED_CSS_REL}, found ${rules.length}`)
  const [fallbackRule, subsetRule] = rules
  assert.equal(fallbackRule.unicodeRangeRaw, BROAD_CJK_UNICODE_RANGE)

  const { files, codepoints } = collectSiteCjkCodepoints(rootDir)
  const subsetCmap = readWoff2CmapCodepoints(subsetPath)
  const fallbackCmap = readWoff2CmapCodepoints(fallbackPath)

  const missingFromCss = []
  const missingFromCmap = []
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
    `CJK/fullwidth characters (including escapes/entities) missing from ${GENERATED_CSS_REL} (run "npm run font:subset"): ${missingFromCss.join(', ')}`,
  )
  assert.deepEqual(
    missingFromCmap,
    [],
    `CJK/fullwidth characters (including escapes/entities) missing from built subset WOFF2 cmap (run "npm run font:subset"): ${missingFromCmap.join(', ')}`,
  )

  for (const cp of [0x9f8d, 0x9f9c, 0x3400, 0x20087]) {
    assert.ok(
      fallbackCmap.has(cp),
      `built broad fallback WOFF2 cmap missing U+${formatHex(cp)} (${String.fromCodePoint(cp)})`,
    )
  }

  console.log(
    `PASS built Noto subset cmap (${subsetCmap.size} glyphs) covers all ${codepoints.length} unique CJK/fullwidth characters (including escapes/entities) across ${files.length} files, and broad fallback cmap covers ${fallbackCmap.size} glyphs`,
  )
}

function assertExportedOflNotice(rootDir) {
  const exportedOflPath = path.join(rootDir, 'out', 'fonts', 'OFL-Noto-Sans-SC.txt')
  const manifestPath = path.join(rootDir, 'app', 'fonts', 'noto-sans-sc-manifest.json')
  assert.ok(
    fs.existsSync(exportedOflPath),
    `expected exported SIL OFL notice at ${exportedOflPath}`,
  )
  const oflText = fs.readFileSync(exportedOflPath, 'utf8')
  assert.match(
    oflText,
    /^Copyright 2014-2021 Adobe \(http:\/\/www\.adobe\.com\/\), with Reserved Font Name 'Source'/,
    'exported OFL notice must retain the upstream Adobe 2014-2021 copyright notice',
  )
  assert.doesNotMatch(oflText, /Google Inc\./, 'exported OFL notice must not misattribute copyright to Google Inc.')

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  assert.equal(
    sha256File(exportedOflPath),
    manifest.upstream.oflSha256,
    'exported OFL notice SHA-256 must match pinned upstream hash',
  )
  console.log('PASS exported site includes verified upstream Adobe 2014-2021 SIL OFL 1.1 notice at out/fonts/OFL-Noto-Sans-SC.txt')
}

try {
  const { rootDir, jsFiles } = loadClientChunkFiles()
  assertClientChunksExcludeArticleMarkdown(rootDir, jsFiles)
  assertClientChunksExcludeTailwindMerge(rootDir, jsFiles)
  const builtFonts = assertCssAndNotoFontBudget(rootDir)
  assertCjkSubsetAndFallbackCmap(rootDir, builtFonts)
  assertExportedOflNotice(rootDir)
} catch (error) {
  if (process.env.GITHUB_ACTIONS === 'true') {
    const message = error.message
      .replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')
    console.error(`::error title=Client bundle audit failure::${message}`)
  }
  console.error(error)
  process.exitCode = 1
}
