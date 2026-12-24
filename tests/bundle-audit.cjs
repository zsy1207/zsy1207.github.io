const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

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

function assertClientChunksExcludeArticleMarkdown() {
  const rootDir = path.join(__dirname, '..')
  const chunksDir = path.join(rootDir, 'out', '_next', 'static', 'chunks')
  assert.ok(
    fs.existsSync(chunksDir),
    `expected built client chunks directory at ${chunksDir}; run "npm run build" before "npm run test:bundle"`,
  )

  const jsFiles = listJsFiles(chunksDir)
  assert.ok(jsFiles.length > 0, 'expected built client JS chunks under out/_next/static/chunks')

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

function chunkContainsNextLink(rootDir, chunkRelativePath) {
  const chunkPath = path.join(rootDir, '.next', chunkRelativePath)
  assert.ok(
    fs.existsSync(chunkPath),
    `expected built chunk at ${chunkPath}; run "npm run build" before "npm run test:bundle"`,
  )
  const content = fs.readFileSync(chunkPath, 'utf8')
  return ['useIntersection', 'resolveHref', 'isLocalURL'].every((marker) => content.includes(marker))
}

function assertHomePageExcludesNextLink() {
  const rootDir = path.join(__dirname, '..')
  const homePagePath = path.join(rootDir, 'components', 'pages', 'home-page.tsx')
  const homePageSource = fs.readFileSync(homePagePath, 'utf8')
  assert.doesNotMatch(
    homePageSource,
    /\bfrom\s+["']next\/link["']|\bimport\s*\(\s*["']next\/link["']\s*\)|\brequire\s*\(\s*["']next\/link["']\s*\)/,
    'components/pages/home-page.tsx must not import next/link for external anchors',
  )

  const manifestPath = path.join(rootDir, '.next', 'app-build-manifest.json')
  assert.ok(
    fs.existsSync(manifestPath),
    `expected Next.js app build manifest at ${manifestPath}; run "npm run build" before "npm run test:bundle"`,
  )

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  const layoutChunks = (manifest.pages?.['/layout'] ?? []).filter((file) => file.endsWith('.js'))
  const homePageChunks = (manifest.pages?.['/page'] ?? []).filter((file) => file.endsWith('.js'))
  assert.ok(homePageChunks.length > 0, 'expected /page JS chunks in .next/app-build-manifest.json')

  const layoutNextLinkChunks = layoutChunks.filter((chunk) => chunkContainsNextLink(rootDir, chunk))
  assert.ok(
    layoutNextLinkChunks.length > 0,
    'expected /layout in .next/app-build-manifest.json to include a next/link chunk',
  )

  const homeNextLinkChunks = homePageChunks.filter((chunk) => chunkContainsNextLink(rootDir, chunk))
  assert.deepEqual(
    homeNextLinkChunks,
    [],
    `/page in .next/app-build-manifest.json must not include the next/link chunk: ${JSON.stringify(homeNextLinkChunks)}`,
  )
  console.log(`PASS /page excludes next/link chunk (${homePageChunks.length} /page chunks checked)`)
}

try {
  assertClientChunksExcludeArticleMarkdown()
  assertHomePageExcludesNextLink()
} catch (error) {
  if (process.env.GITHUB_ACTIONS === 'true') {
    const message = error.message
      .replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')
    console.error(`::error title=Client bundle audit failure::${message}`)
  }
  console.error(error)
  process.exitCode = 1
}
