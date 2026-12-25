const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const zlib = require('node:zlib')
const {
  FALLBACK_SHARDS,
  GENERATED_CSS_REL,
  collectSiteCjkCodepoints,
  formatHex,
  isCodepointInRanges,
  parseFontFaceRules,
  readWoff2CmapCodepoints,
  readWoff2WeightAxis,
  sha256File,
} = require('../scripts/cjk-font-utils.cjs')

const MAX_TOTAL_RAW_CSS_BYTES = 55_000
const MAX_TOTAL_GZIP_CSS_BYTES = 12 * 1024
const MAX_SINGLE_FALLBACK_SHARD_BYTES = 500 * 1024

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

function assertClientChunksExcludeRadixAndCva(rootDir, jsFiles) {
  const forbiddenSnippets = [
    '@radix-ui/react-slot',
    '@radix-ui/react-avatar',
    'class-variance-authority',
    'SlotClone',
    'AvatarImage',
    'AvatarFallback',
    'compoundVariants',
    'defaultVariants',
  ]

  const leaks = []
  for (const file of jsFiles) {
    const content = fs.readFileSync(file, 'utf8')
    const matched = forbiddenSnippets.filter((snippet) => content.includes(snippet))
    if (matched.length > 0) {
      leaks.push({ file: path.relative(rootDir, file), matched })
    }
  }

  assert.deepEqual(
    leaks,
    [],
    `client JS chunks must not bundle @radix-ui/react-slot, @radix-ui/react-avatar, or class-variance-authority: ${JSON.stringify(leaks)}`,
  )
  console.log(`PASS built client JS chunks exclude @radix-ui/react-slot, @radix-ui/react-avatar, and class-variance-authority (${jsFiles.length} chunks scanned)`)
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
  const fallbackFiles = notoWoff2Files.filter((name) => /noto-sans-sc-fallback-\d+-.*\.woff2$/i.test(name))
  const expectedTotal = FALLBACK_SHARDS.length + 1
  assert.equal(
    notoWoff2Files.length,
    expectedTotal,
    `expected exactly ${expectedTotal} noto-sans-sc .woff2 files (1 site subset + ${FALLBACK_SHARDS.length} variable fallback shards) in out/_next/static/media, found ${notoWoff2Files.length}`,
  )
  assert.equal(subsetFiles.length, 1, `expected 1 noto-sans-sc-subset .woff2, found ${JSON.stringify(subsetFiles)}`)
  assert.equal(
    fallbackFiles.length,
    FALLBACK_SHARDS.length,
    `expected ${FALLBACK_SHARDS.length} noto-sans-sc-fallback-XX .woff2 shards, found ${fallbackFiles.length}`,
  )

  const subsetPath = path.join(mediaDir, subsetFiles[0])
  const subsetBytes = fs.statSync(subsetPath).size
  const fallbackPaths = fallbackFiles.map((name) => path.join(mediaDir, name))
  let maxFallbackBytes = 0
  for (const fp of fallbackPaths) {
    const bytes = fs.statSync(fp).size
    if (bytes > maxFallbackBytes) maxFallbackBytes = bytes
    assert.ok(
      bytes <= MAX_SINGLE_FALLBACK_SHARD_BYTES,
      `built fallback shard ${path.basename(fp)} is ${bytes} B, exceeding ${MAX_SINGLE_FALLBACK_SHARD_BYTES} B per-shard cap`,
    )
  }

  console.log(
    `PASS built CSS (${totalRawBytes} B raw / ${totalGzipBytes} B gzip across ${cssFiles.length} file(s)) and Noto WOFF2s (subset ${subsetFiles[0]} ${subsetBytes} B + ${fallbackPaths.length} variable fallback shards, max shard ${maxFallbackBytes} B) within budget`,
  )
  return { subsetPath, fallbackPaths }
}

function assertCjkSubsetAndFallbackCmap(rootDir, { subsetPath, fallbackPaths }) {
  const subsetCssPath = path.join(rootDir, GENERATED_CSS_REL)
  assert.ok(fs.existsSync(subsetCssPath), `missing ${GENERATED_CSS_REL}; run "npm run font:subset"`)

  const rules = parseFontFaceRules(fs.readFileSync(subsetCssPath, 'utf8'))
  assert.equal(
    rules.length,
    FALLBACK_SHARDS.length + 1,
    `expected ${FALLBACK_SHARDS.length + 1} @font-face rules in ${GENERATED_CSS_REL}, found ${rules.length}`,
  )
  const subsetRule = rules[FALLBACK_SHARDS.length]

  const subsetAxis = readWoff2WeightAxis(subsetPath)
  assert.ok(
    subsetAxis.isVariable && subsetAxis.minWeight <= 100 && subsetAxis.maxWeight >= 900,
    `built site subset WOFF2 must have variable wght axis 100..900, got ${JSON.stringify(subsetAxis)}`,
  )

  const { files, codepoints } = collectSiteCjkCodepoints(rootDir)
  const subsetCmap = readWoff2CmapCodepoints(subsetPath)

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

  const unionFallbackCmap = new Set()
  for (const fp of fallbackPaths) {
    const axis = readWoff2WeightAxis(fp)
    assert.ok(
      axis.isVariable && axis.minWeight <= 100 && axis.maxWeight >= 900,
      `built fallback shard ${path.basename(fp)} must have variable wght axis 100..900, got ${JSON.stringify(axis)}`,
    )
    for (const cp of readWoff2CmapCodepoints(fp)) {
      unionFallbackCmap.add(cp)
    }
  }

  for (const cp of [
    0x2103, 0x2109, 0x2197, 0x2460, 0x2461, 0x2600, 0x2601,
    0x2e80, 0x2f08, 0x2f24, 0x2fd5, 0x2ff0, 0x3400, 0x9f8d, 0x9f9c, 0xfb00, 0xfe10, 0x1f100, 0x1f200, 0x20087,
  ]) {
    assert.ok(
      unionFallbackCmap.has(cp),
      `built partitioned fallback WOFF2 cmaps missing U+${formatHex(cp)} (${String.fromCodePoint(cp)})`,
    )
  }

  console.log(
    `PASS built Noto subset cmap (${subsetCmap.size} glyphs) covers all ${codepoints.length} unique CJK/symbol characters (including escapes/entities) across ${files.length} files, and ${fallbackPaths.length} variable fallback shards cover ${unionFallbackCmap.size} glyphs (including CJK radicals and supplemental symbols)`,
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

const { resolveSiteUrl } = require('../lib/site-url.cjs')

function assertStaticSeoOutputs(rootDir) {
  const outDir = path.join(rootDir, 'out')
  const siteUrl = resolveSiteUrl()

  const faviconPath = path.join(outDir, 'favicon.svg')
  assert.ok(fs.existsSync(faviconPath), `expected exported adaptive favicon at ${faviconPath}`)
  assert.match(
    fs.readFileSync(faviconPath, 'utf8'),
    /@media\s*\(prefers-color-scheme:\s*dark\)/,
    'out/favicon.svg must include prefers-color-scheme: dark rule',
  )
  assert.ok(
    fs.existsSync(path.join(outDir, 'apple-touch-icon.png')),
    'expected exported out/apple-touch-icon.png',
  )
  assert.ok(
    fs.existsSync(path.join(outDir, 'og-image.jpg')),
    'expected exported out/og-image.jpg',
  )

  const robotsPath = path.join(outDir, 'robots.txt')
  assert.ok(fs.existsSync(robotsPath), `expected exported robots.txt at ${robotsPath}`)
  const robotsTxt = fs.readFileSync(robotsPath, 'utf8')
  assert.match(robotsTxt, /User-Agent:\s*\*/i, 'out/robots.txt must allow all user agents')
  assert.match(robotsTxt, /Allow:\s*\//i, 'out/robots.txt must allow /')
  assert.match(
    robotsTxt,
    new RegExp(`Sitemap:\\s*${siteUrl.replaceAll('.', '\\.')}/sitemap\\.xml`, 'i'),
    'out/robots.txt must reference sitemap.xml',
  )

  const sitemapPath = path.join(outDir, 'sitemap.xml')
  assert.ok(fs.existsSync(sitemapPath), `expected exported sitemap.xml at ${sitemapPath}`)
  const sitemapXml = fs.readFileSync(sitemapPath, 'utf8')
  const expectedSitemapUrls = [
    siteUrl,
    `${siteUrl}/resume`,
    `${siteUrl}/publications`,
    `${siteUrl}/blogs`,
    `${siteUrl}/projects`,
    `${siteUrl}/news`,
    `${siteUrl}/blogs/codex-remote-guide`,
  ]
  const actualLocs = Array.from(sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g), (match) => match[1])
  assert.deepEqual(
    actualLocs,
    expectedSitemapUrls,
    `out/sitemap.xml <loc> entries must exactly match active routes under ${siteUrl}`,
  )
  assert.ok(
    !sitemapXml.includes('/research'),
    'out/sitemap.xml must not advertise retired /research route',
  )
  assert.match(
    sitemapXml,
    /<lastmod>2026-04-17<\/lastmod>/,
    'out/sitemap.xml must include blog post lastmod date',
  )

  const routeChecks = [
    { file: 'index.html', canonical: siteUrl, image: `${siteUrl}/og-image.jpg` },
    { file: 'resume.html', canonical: `${siteUrl}/resume`, image: `${siteUrl}/og-image.jpg` },
    { file: 'publications.html', canonical: `${siteUrl}/publications`, image: `${siteUrl}/og-image.jpg` },
    { file: 'blogs.html', canonical: `${siteUrl}/blogs`, image: `${siteUrl}/og-image.jpg` },
    { file: 'projects.html', canonical: `${siteUrl}/projects`, image: `${siteUrl}/og-image.jpg` },
    { file: 'news.html', canonical: `${siteUrl}/news`, image: `${siteUrl}/og-image.jpg` },
    {
      file: path.join('blogs', 'codex-remote-guide.html'),
      canonical: `${siteUrl}/blogs/codex-remote-guide`,
      image: `${siteUrl}/blog/blog1.png`,
    },
  ]

  for (const { file, canonical, image } of routeChecks) {
    const htmlPath = path.join(outDir, file)
    assert.ok(fs.existsSync(htmlPath), `expected exported HTML at ${htmlPath}`)
    const html = fs.readFileSync(htmlPath, 'utf8')
    assert.match(html, /<link[^>]+rel="icon"[^>]+href="\/favicon\.svg"/, `${file}: missing favicon.svg link`)
    assert.match(
      html,
      /<link[^>]+rel="apple-touch-icon"[^>]+href="\/apple-touch-icon\.png"/,
      `${file}: missing apple-touch-icon link`,
    )
    assert.ok(
      html.includes(`rel="canonical" href="${canonical}"`) || html.includes(`href="${canonical}" rel="canonical"`),
      `${file}: missing canonical link for ${canonical}`,
    )
    assert.ok(
      html.includes(`property="og:url" content="${canonical}"`),
      `${file}: missing og:url=${canonical}`,
    )
    assert.match(html, /property="og:title"/, `${file}: missing og:title`)
    assert.match(html, /property="og:description"/, `${file}: missing og:description`)
    assert.ok(
      html.includes(`property="og:image" content="${image}"`),
      `${file}: missing og:image=${image}`,
    )
    assert.ok(
      html.includes('name="twitter:card" content="summary_large_image"'),
      `${file}: missing twitter:card`,
    )
    assert.ok(
      html.includes(`name="twitter:image" content="${image}"`),
      `${file}: missing twitter:image=${image}`,
    )
  }

  console.log(`PASS exported SEO files (favicon.svg, apple-touch-icon.png, og-image.jpg, robots.txt, sitemap.xml) and head metadata verified for ${siteUrl} across ${routeChecks.length} routes`)
}

function listHtmlFiles(directory) {
  const files = []
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      files.push(...listHtmlFiles(fullPath))
    } else if (entry.isFile() && entry.name.endsWith('.html')) {
      files.push(fullPath)
    }
  }
  return files
}

function assertNoPrematurePreloads(rootDir) {
  const outDir = path.join(rootDir, 'out')
  const requiredRoutes = [
    'index.html',
    'resume.html',
    'publications.html',
    'blogs.html',
    'projects.html',
    'news.html',
    'research.html',
    path.join('blogs', 'codex-remote-guide.html'),
  ]

  for (const rel of requiredRoutes) {
    const htmlPath = path.join(outDir, rel)
    assert.ok(fs.existsSync(htmlPath), `expected exported route HTML at ${htmlPath}`)
  }

  const allHtmlFiles = listHtmlFiles(outDir)
  assert.ok(
    allHtmlFiles.length >= requiredRoutes.length,
    `expected at least ${requiredRoutes.length} exported HTML files under out/`,
  )

  for (const htmlPath of allHtmlFiles) {
    const rel = path.relative(outDir, htmlPath)
    const html = fs.readFileSync(htmlPath, 'utf8')
    const stylesheetMatch = /<link\b[^>]*\brel="stylesheet"[^>]*>/i.exec(html)
    assert.ok(stylesheetMatch, `${rel}: expected a stylesheet <link> in exported HTML`)

    const beforeStylesheet = html.slice(0, stylesheetMatch.index)
    const linkTagsBeforeStylesheet = beforeStylesheet.match(/<link\b[^>]*>/gi) ?? []

    for (const tag of linkTagsBeforeStylesheet) {
      const isPreload = /\brel="preload"/i.test(tag)
      const isFont = /\bas="font"/i.test(tag)
      assert.ok(
        !(isPreload && isFont),
        `${rel}: must not emit font preload link before stylesheet: ${tag}`,
      )
    }
  }

  // Verify codex-remote-guide omits blog1 image preload before stylesheet and lazy-loads blog1
  const codexHtmlPath = path.join(outDir, 'blogs', 'codex-remote-guide.html')
  const codexHtml = fs.readFileSync(codexHtmlPath, 'utf8')
  const codexStylesheetMatch = /<link\b[^>]*\brel="stylesheet"[^>]*>/i.exec(codexHtml)
  assert.ok(codexStylesheetMatch, 'blogs/codex-remote-guide.html: expected stylesheet link')
  const codexBeforeStylesheet = codexHtml.slice(0, codexStylesheetMatch.index)
  const codexPreloadLinks = codexBeforeStylesheet.match(/<link\b[^>]*>/gi) ?? []
  for (const tag of codexPreloadLinks) {
    const isImagePreload = /\brel="preload"/i.test(tag) && /\bas="image"/i.test(tag)
    assert.ok(
      !(isImagePreload && /blog1/i.test(tag)),
      `blogs/codex-remote-guide.html: must not emit below-the-fold blog1 image preload before stylesheet: ${tag}`,
    )
  }

  const blog1ImgTags = (codexHtml.match(/<img\b[^>]*>/gi) ?? []).filter((tag) =>
    /\bsrc="\/blog\/blog1\.webp"/i.test(tag),
  )
  assert.ok(
    blog1ImgTags.length >= 1,
    'blogs/codex-remote-guide.html: expected rendered <img> for /blog/blog1.webp',
  )
  for (const imgTag of blog1ImgTags) {
    assert.match(imgTag, /\bloading="lazy"/i, `blogs/codex-remote-guide.html: blog1 must set loading="lazy": ${imgTag}`)
    assert.doesNotMatch(
      imgTag,
      /\bfetchpriority="high"/i,
      `blogs/codex-remote-guide.html: blog1 must not set fetchPriority="high": ${imgTag}`,
    )
  }

  // Guardrail: home page above-the-fold portrait retains fetchPriority="high"
  const homeHtml = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8')
  const portraitImgTags = (homeHtml.match(/<img\b[^>]*>/gi) ?? []).filter((tag) =>
    /\bsrc="\/photo\.webp"/i.test(tag),
  )
  assert.equal(portraitImgTags.length, 1, 'index.html: expected above-the-fold portrait /photo.webp')
  assert.match(
    portraitImgTags[0],
    /\bfetchpriority="high"/i,
    `index.html: above-the-fold portrait must retain fetchPriority="high": ${portraitImgTags[0]}`,
  )

  console.log(
    `PASS exported HTML (${allHtmlFiles.length} files) emits zero font preloads before stylesheet, omits blog1 preload with loading="lazy" on codex-remote-guide, and preserves above-the-fold portrait priority`,
  )
}

try {
  const { rootDir, jsFiles } = loadClientChunkFiles()
  assertClientChunksExcludeArticleMarkdown(rootDir, jsFiles)
  assertClientChunksExcludeTailwindMerge(rootDir, jsFiles)
  assertClientChunksExcludeRadixAndCva(rootDir, jsFiles)
  const builtFonts = assertCssAndNotoFontBudget(rootDir)
  assertCjkSubsetAndFallbackCmap(rootDir, builtFonts)
  assertExportedOflNotice(rootDir)
  assertStaticSeoOutputs(rootDir)
  assertNoPrematurePreloads(rootDir)
} catch (error) {
  if (process.env.GITHUB_ACTIONS === 'true') {
    const message = error.message
      .replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')
    console.error(`::error title=Client bundle audit failure::${message}`)
  }
  console.error(error)
  process.exitCode = 1
}
