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
const {
  INTER_MANIFEST_REL,
  INTER_MAX_WEIGHT,
  INTER_MIN_WEIGHT,
  INTER_SUBSET_REL,
  MAX_INTER_SUBSET_BYTES,
  collectSiteInterCodepoints,
} = require('../scripts/inter-font-utils.cjs')

const MAX_TOTAL_RAW_CSS_BYTES = 55_000
const MAX_TOTAL_GZIP_CSS_BYTES = 12 * 1024
const MAX_SINGLE_FALLBACK_SHARD_BYTES = 500 * 1024

function listFilesByExtension(directory, extension) {
  const files = []
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      files.push(...listFilesByExtension(fullPath, extension))
    } else if (entry.isFile() && entry.name.endsWith(extension)) {
      files.push(fullPath)
    }
  }
  return files
}

function listJsFiles(directory) {
  return listFilesByExtension(directory, '.js')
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

function assertNotFoundChunkIsMinimal(rootDir, jsFiles) {
  const notFoundChunks = jsFiles.filter((file) => /\/app\/not-found-[^/]+\.js$/i.test(file.replaceAll('\\', '/')))
  const forbiddenNotFoundSnippets = [
    'The page you are looking for does not exist or has moved.',
    'Back to all posts',
    '返回所有文章',
    'Back to home',
    '返回首页',
    'buttonVariants',
    'ArrowLeft',
    'm12 19-7-7 7-7',
  ]

  const leaks = []
  for (const file of notFoundChunks) {
    const content = fs.readFileSync(file, 'utf8')
    const matched = forbiddenNotFoundSnippets.filter((snippet) => content.includes(snippet))
    if (matched.length > 0) {
      leaks.push({ file: path.relative(rootDir, file), matched })
    }
  }
  assert.deepEqual(
    leaks,
    [],
    `app/not-found-*.js must only contain the minimal NotFoundActions client leaf, not NotFoundPage copy, icons, or buttonVariants: ${JSON.stringify(leaks)}`,
  )
  console.log(`PASS app/not-found-*.js (${notFoundChunks.length} chunk(s)) excludes NotFoundPage copy, icons, and buttonVariants`)
}

function assertClientChunksExcludeStaticPageContent(rootDir, jsFiles) {
  const staticPageSnippets = [
    'plainCitation',
    '@article{',
    'xiao2026climate',
    'wang2026sequential',
    'xiao2026seasonal',
    'The page you are looking for does not exist or has moved.',
    'Back to all posts',
    'A dry linear baroclinic model for atmospheric research',
    'A browser viewer for live forecast models',
    'Teleconnection Between Northwest Pacific Convection',
    'Based on NASA GIMMS LAI data',
    'Born in Wulian County, Rizhao City',
    'Resigned from Jinan Tianyu Agricultural Technology',
    'M12 24a7 7 0 1 1 0-14 7 7 0 0 1 0 14z',
    'M19.586 0c-.818 0-1.508.19-2.073.565',
    'M18.223 3.086a1.25 1.25 0 0 1 0 1.768',
    'ocean-ice-atmosphere interactions, climate dynamics, monsoons, and extreme weather',
  ]

  const leaks = []
  for (const file of jsFiles) {
    const content = fs.readFileSync(file, 'utf8')
    const matched = staticPageSnippets.filter((snippet) => content.includes(snippet))
    if (matched.length > 0) {
      leaks.push({ file: path.relative(rootDir, file), matched })
    }
  }

  assert.deepEqual(
    leaks,
    [],
    `client JS chunks must not bundle static page content, BRAND_ICON_PATHS, plainCitation, or BibTeX: ${JSON.stringify(leaks)}`,
  )
  console.log(`PASS built client JS chunks exclude static page content, BRAND_ICON_PATHS, plainCitation, and BibTeX (${jsFiles.length} chunks scanned)`)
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

  const exportedInterOflPath = path.join(rootDir, 'out', 'fonts', 'OFL-Inter.txt')
  const interManifestPath = path.join(rootDir, INTER_MANIFEST_REL)
  assert.ok(
    fs.existsSync(exportedInterOflPath),
    `expected exported Inter SIL OFL notice at ${exportedInterOflPath}`,
  )
  const interOflText = fs.readFileSync(exportedInterOflPath, 'utf8')
  assert.match(
    interOflText,
    /^Copyright 2016 The Inter Project Authors \(https:\/\/github\.com\/rsms\/inter\)/,
    'exported Inter OFL notice must retain the upstream Inter Project Authors copyright notice',
  )
  assert.match(
    interOflText,
    /SIL OPEN FONT LICENSE Version 1\.1/,
    'exported Inter OFL notice must include the complete SIL OFL 1.1 license text',
  )
  const interManifest = JSON.parse(fs.readFileSync(interManifestPath, 'utf8'))
  assert.equal(
    sha256File(exportedInterOflPath),
    interManifest.source?.licenseSha256,
    'exported Inter OFL notice SHA-256 must match pinned upstream Inter LICENSE hash',
  )
  console.log('PASS exported site includes verified upstream Inter SIL OFL 1.1 notice at out/fonts/OFL-Inter.txt')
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

function assertBlogLeadImagePolicy(rootDir) {
  const outDir = path.join(rootDir, 'out')

  // Verify codex-remote-guide retains eager loading without fetchPriority="high",
  // preserves dimensions/srcSet/sizes, and emits a single rendered blog1 image.
  const codexHtmlPath = path.join(outDir, 'blogs', 'codex-remote-guide.html')
  assert.ok(fs.existsSync(codexHtmlPath), `expected exported HTML at ${codexHtmlPath}`)
  const codexHtml = fs.readFileSync(codexHtmlPath, 'utf8')

  const codexLinkTags = codexHtml.match(/<link\b[^>]*>/gi) ?? []
  const codexBlog1Preloads = codexLinkTags.filter(
    (tag) => /\brel="preload"/i.test(tag) && /\bas="image"/i.test(tag) && /blog1/i.test(tag),
  )
  for (const tag of codexBlog1Preloads) {
    assert.doesNotMatch(
      tag,
      /\bfetchpriority="high"/i,
      `blogs/codex-remote-guide.html: blog1 preload must not set fetchPriority="high": ${tag}`,
    )
  }

  const blog1ImgTags = (codexHtml.match(/<img\b[^>]*>/gi) ?? []).filter((tag) =>
    /\bsrc="\/blog\/blog1\.webp"/i.test(tag),
  )
  assert.equal(
    blog1ImgTags.length,
    1,
    `blogs/codex-remote-guide.html: expected exactly 1 rendered <img> for /blog/blog1.webp, found ${blog1ImgTags.length}`,
  )
  const blog1Img = blog1ImgTags[0]
  assert.doesNotMatch(
    blog1Img,
    /\bloading="lazy"/i,
    `blogs/codex-remote-guide.html: blog1 must retain eager loading: ${blog1Img}`,
  )
  assert.doesNotMatch(
    blog1Img,
    /\bfetchpriority="high"/i,
    `blogs/codex-remote-guide.html: blog1 must not set fetchPriority="high": ${blog1Img}`,
  )
  assert.match(blog1Img, /\bwidth="1376"/, `blogs/codex-remote-guide.html: blog1 missing width="1376": ${blog1Img}`)
  assert.match(blog1Img, /\bheight="768"/, `blogs/codex-remote-guide.html: blog1 missing height="768": ${blog1Img}`)
  assert.match(
    blog1Img,
    /\bsrcset="\/blog\/blog1-480w\.webp 480w, \/blog\/blog1-768w\.webp 768w, \/blog\/blog1\.webp 1376w"/i,
    `blogs/codex-remote-guide.html: blog1 missing responsive srcSet: ${blog1Img}`,
  )
  assert.match(
    blog1Img,
    /\bsizes="\(max-width: 768px\) calc\(100vw - 54px\), 690px"/i,
    `blogs/codex-remote-guide.html: blog1 missing responsive sizes: ${blog1Img}`,
  )

  // Guardrail: existing Inter font preload is preserved on exported routes
  const homeHtml = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8')
  for (const [label, html] of [
    ['index.html', homeHtml],
    ['blogs/codex-remote-guide.html', codexHtml],
  ]) {
    const fontPreloads = (html.match(/<link\b[^>]*>/gi) ?? []).filter(
      (tag) => /\brel="preload"/i.test(tag) && /\bas="font"/i.test(tag),
    )
    assert.ok(
      fontPreloads.length >= 1,
      `${label}: expected existing Inter font preload link to be preserved`,
    )
  }

  // Guardrail: home page above-the-fold portrait retains fetchPriority="high"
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
    'PASS exported HTML preserves Inter font preload, retains eager loading without fetchPriority="high" and responsive attributes on codex-remote-guide blog1, and preserves home portrait priority',
  )
}

function assertInterFontSubsetBudgetAndCoverage(rootDir) {
  const outDir = path.join(rootDir, 'out')
  const checkedInSubsetPath = path.join(rootDir, INTER_SUBSET_REL)
  const manifestPath = path.join(rootDir, INTER_MANIFEST_REL)
  assert.ok(
    fs.existsSync(checkedInSubsetPath),
    `missing ${INTER_SUBSET_REL}; run "npm run font:subset:inter"`,
  )
  assert.ok(
    fs.existsSync(manifestPath),
    `missing ${INTER_MANIFEST_REL}; run "npm run font:subset:inter"`,
  )

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  const checkedInSha = sha256File(checkedInSubsetPath)
  assert.equal(
    checkedInSha,
    manifest.outputs?.subsetWoff2?.sha256,
    `${INTER_SUBSET_REL} SHA-256 does not match ${INTER_MANIFEST_REL}; run "npm run font:subset:inter"`,
  )

  const preloadedHrefs = new Set()
  for (const relHtml of ['index.html', path.join('blogs', 'codex-remote-guide.html')]) {
    const htmlPath = path.join(outDir, relHtml)
    const html = fs.readFileSync(htmlPath, 'utf8')
    const fontPreloads = (html.match(/<link\b[^>]*>/gi) ?? []).filter(
      (tag) => /\brel="preload"/i.test(tag) && /\bas="font"/i.test(tag),
    )
    assert.ok(
      fontPreloads.length >= 1,
      `${relHtml}: expected at least one preloaded Inter font link`,
    )
    for (const tag of fontPreloads) {
      const hrefMatch = /\bhref="([^"]+)"/i.exec(tag)
      assert.ok(hrefMatch, `${relHtml}: font preload tag missing href: ${tag}`)
      preloadedHrefs.add(hrefMatch[1])
    }
  }

  assert.equal(
    preloadedHrefs.size,
    1,
    `expected a single shared preloaded Inter WOFF2 across routes, found ${JSON.stringify(Array.from(preloadedHrefs))}`,
  )

  const [preloadedHref] = Array.from(preloadedHrefs)
  const preloadedFontPath = path.join(outDir, preloadedHref.replace(/^\//, ''))
  assert.ok(
    fs.existsSync(preloadedFontPath),
    `expected preloaded Inter font asset at ${preloadedFontPath}`,
  )

  const preloadedBytes = fs.statSync(preloadedFontPath).size
  assert.ok(
    preloadedBytes <= MAX_INTER_SUBSET_BYTES,
    `preloaded Inter WOFF2 (${preloadedHref}) is ${preloadedBytes} B, exceeding the ${MAX_INTER_SUBSET_BYTES} B (25 KiB) budget`,
  )
  assert.equal(
    sha256File(preloadedFontPath),
    checkedInSha,
    `preloaded Inter WOFF2 (${preloadedHref}) must match checked-in ${INTER_SUBSET_REL}`,
  )

  const weightAxis = readWoff2WeightAxis(preloadedFontPath)
  assert.ok(
    weightAxis.isVariable &&
      weightAxis.minWeight === INTER_MIN_WEIGHT &&
      weightAxis.maxWeight === INTER_MAX_WEIGHT,
    `preloaded Inter WOFF2 must have variable wght axis ${INTER_MIN_WEIGHT}..${INTER_MAX_WEIGHT}, got ${JSON.stringify(weightAxis)}`,
  )

  const { files, codepoints, nonAsciiCodepoints } = collectSiteInterCodepoints(rootDir)
  const cmap = readWoff2CmapCodepoints(preloadedFontPath)
  const missingFromCmap = []
  for (const cp of codepoints) {
    if (!cmap.has(cp)) {
      missingFromCmap.push(`U+${formatHex(cp)} (${String.fromCodePoint(cp)})`)
    }
  }
  assert.deepEqual(
    missingFromCmap,
    [],
    `Latin/punctuation characters missing from preloaded Inter WOFF2 cmap (run "npm run font:subset:inter"): ${missingFromCmap.join(', ')}`,
  )

  console.log(
    `PASS preloaded Inter WOFF2 (${preloadedHref}, ${preloadedBytes} B <= ${MAX_INTER_SUBSET_BYTES} B, wght ${weightAxis.minWeight}..${weightAxis.maxWeight}) covers all ${codepoints.length} required codepoints (${nonAsciiCodepoints.length} non-ASCII) across ${files.length} files`,
  )
}

try {
  const { rootDir, jsFiles } = loadClientChunkFiles()
  assertClientChunksExcludeArticleMarkdown(rootDir, jsFiles)
  assertClientChunksExcludeTailwindMerge(rootDir, jsFiles)
  assertClientChunksExcludeRadixAndCva(rootDir, jsFiles)
  assertNotFoundChunkIsMinimal(rootDir, jsFiles)
  assertClientChunksExcludeStaticPageContent(rootDir, jsFiles)
  const builtFonts = assertCssAndNotoFontBudget(rootDir)
  assertCjkSubsetAndFallbackCmap(rootDir, builtFonts)
  assertExportedOflNotice(rootDir)
  assertStaticSeoOutputs(rootDir)
  assertBlogLeadImagePolicy(rootDir)
  assertInterFontSubsetBudgetAndCoverage(rootDir)
} catch (error) {
  if (process.env.GITHUB_ACTIONS === 'true') {
    const message = error.message
      .replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')
    console.error(`::error title=Client bundle audit failure::${message}`)
  }
  console.error(error)
  process.exitCode = 1
}
