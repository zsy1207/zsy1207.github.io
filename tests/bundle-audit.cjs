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

try {
  const { rootDir, jsFiles } = loadClientChunkFiles()
  assertClientChunksExcludeArticleMarkdown(rootDir, jsFiles)
  assertClientChunksExcludeTailwindMerge(rootDir, jsFiles)
} catch (error) {
  if (process.env.GITHUB_ACTIONS === 'true') {
    const message = error.message
      .replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')
    console.error(`::error title=Client bundle audit failure::${message}`)
  }
  console.error(error)
  process.exitCode = 1
}
