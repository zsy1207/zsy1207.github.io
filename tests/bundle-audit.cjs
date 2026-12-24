const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const zlib = require('node:zlib')

const MAX_TOTAL_RAW_CSS_BYTES = 45_000
const MAX_TOTAL_GZIP_CSS_BYTES = 12 * 1024
const SCAN_DIRS = ['app', 'components', 'content', 'context', 'lib']
const SCAN_EXTENSIONS = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.md', '.mdx', '.json', '.css',
])
const SUBSET_CSS_REL = path.join('app', 'noto-sans-sc-subset.css')
const CJK_FULLWIDTH_RE =
  /[\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\ufe30-\ufe4f\uff00-\uffef\u{20000}-\u{2a6df}]/gu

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

function walkSourceFiles(rootDir, directory) {
  const files = []
  if (!fs.existsSync(directory)) return files
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      files.push(...walkSourceFiles(rootDir, fullPath))
    } else if (entry.isFile() && SCAN_EXTENSIONS.has(path.extname(entry.name))) {
      if (path.relative(rootDir, fullPath) !== SUBSET_CSS_REL) {
        files.push(fullPath)
      }
    }
  }
  return files
}

function parseUnicodeRanges(cssText) {
  const match = /unicode-range\s*:\s*([^;]+);/i.exec(cssText)
  assert.ok(match, `expected unicode-range declaration in ${SUBSET_CSS_REL}`)
  return match[1]
    .split(',')
    .map((token) => token.trim())
    .filter(Boolean)
    .map((token) => {
      const rangeMatch = /^U\+([0-9a-f]+)(?:-([0-9a-f]+))?$/i.exec(token)
      assert.ok(rangeMatch, `invalid unicode-range token in ${SUBSET_CSS_REL}: ${token}`)
      const start = Number.parseInt(rangeMatch[1], 16)
      const end = rangeMatch[2] ? Number.parseInt(rangeMatch[2], 16) : start
      return [start, end]
    })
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

function assertCssAndNotoFontBudget() {
  const rootDir = path.join(__dirname, '..')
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
  assert.equal(
    notoWoff2Files.length,
    1,
    `expected exactly 1 noto-sans-sc .woff2 subset in out/_next/static/media, found ${notoWoff2Files.length}: ${JSON.stringify(notoWoff2Files)}`,
  )
  const notoBytes = fs.statSync(path.join(mediaDir, notoWoff2Files[0])).size
  console.log(
    `PASS built CSS (${totalRawBytes} B raw / ${totalGzipBytes} B gzip across ${cssFiles.length} file(s)) and single Noto subset (${notoWoff2Files[0]}, ${notoBytes} B) within budget`,
  )
}

function assertCjkSubsetCoverage() {
  const rootDir = path.join(__dirname, '..')
  const subsetCssPath = path.join(rootDir, SUBSET_CSS_REL)
  assert.ok(fs.existsSync(subsetCssPath), `missing ${SUBSET_CSS_REL}; run "npm run font:subset"`)

  const ranges = parseUnicodeRanges(fs.readFileSync(subsetCssPath, 'utf8'))
  const files = SCAN_DIRS.flatMap((dir) => walkSourceFiles(rootDir, path.join(rootDir, dir)))
  const seen = new Set()
  const missing = []
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8')
    for (const match of content.matchAll(CJK_FULLWIDTH_RE)) {
      const cp = match[0].codePointAt(0)
      if (seen.has(cp)) continue
      seen.add(cp)
      if (!ranges.some(([start, end]) => cp >= start && cp <= end)) {
        missing.push(`U+${cp.toString(16).toUpperCase().padStart(4, '0')} (${match[0]})`)
      }
    }
  }

  assert.deepEqual(
    missing,
    [],
    `CJK/fullwidth characters missing from ${SUBSET_CSS_REL} (run "npm run font:subset"): ${missing.join(', ')}`,
  )
  console.log(`PASS CJK font subset covers all ${seen.size} unique CJK/fullwidth characters across ${files.length} files`)
}

try {
  const { rootDir, jsFiles } = loadClientChunkFiles()
  assertClientChunksExcludeArticleMarkdown(rootDir, jsFiles)
  assertClientChunksExcludeTailwindMerge(rootDir, jsFiles)
  assertCssAndNotoFontBudget()
  assertCjkSubsetCoverage()
} catch (error) {
  if (process.env.GITHUB_ACTIONS === 'true') {
    const message = error.message
      .replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')
    console.error(`::error title=Client bundle audit failure::${message}`)
  }
  console.error(error)
  process.exitCode = 1
}
