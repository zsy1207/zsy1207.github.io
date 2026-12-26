const fs = require('node:fs')
const path = require('node:path')
const {
  SCAN_DIRS,
  readWoff2CmapCodepoints,
  walkSourceFiles,
} = require('./cjk-font-utils.cjs')

const INTER_SOURCE_REL = path.join(
  'node_modules',
  '@fontsource-variable',
  'inter',
  'files',
  'inter-latin-wght-normal.woff2',
)
const INTER_PACKAGE_JSON_REL = path.join(
  'node_modules',
  '@fontsource-variable',
  'inter',
  'package.json',
)
const INTER_LICENSE_SOURCE_REL = path.join(
  'node_modules',
  '@fontsource-variable',
  'inter',
  'LICENSE',
)
const INTER_LICENSE_PUBLIC_REL = path.join('public', 'fonts', 'OFL-Inter.txt')
const INTER_SUBSET_REL = path.join('app', 'fonts', 'inter-latin-subset-wght-normal.woff2')
const INTER_MANIFEST_REL = path.join('app', 'fonts', 'inter-latin-manifest.json')
const INTER_MIN_WEIGHT = 400
const INTER_MAX_WEIGHT = 700
const MAX_INTER_SUBSET_BYTES = 25 * 1024

const PRINTABLE_ASCII_START = 0x0020
const PRINTABLE_ASCII_END = 0x007e

function hasEvenPrecedingBackslashes(text, index) {
  let backslashes = 0
  for (let i = index - 1; i >= 0 && text[i] === '\\'; i -= 1) {
    backslashes += 1
  }
  return backslashes % 2 === 0
}

/**
 * Extracts non-ASCII codepoints from source/content text that exist in the
 * upstream Inter WOFF2 cmap, including literal characters, JS/TS/JSON unicode
 * escapes, and HTML/Markdown numeric entities.
 *
 * @param {string} text
 * @param {Set<number>} sourceCmap
 */
function extractNonAsciiInterCodepointsFromText(text, sourceCmap) {
  const codepoints = new Set()

  // 1. Literal non-ASCII characters covered by Inter
  for (const ch of text) {
    const cp = ch.codePointAt(0)
    if (cp !== undefined && cp > PRINTABLE_ASCII_END && sourceCmap.has(cp)) {
      codepoints.add(cp)
    }
  }

  // 2. JS/TS/JSON \u{XXXXX} escapes
  for (const match of text.matchAll(/\\u\{([0-9a-fA-F]{1,6})\}/g)) {
    if (!hasEvenPrecedingBackslashes(text, match.index)) continue
    const cp = Number.parseInt(match[1], 16)
    if (cp > PRINTABLE_ASCII_END && sourceCmap.has(cp)) {
      codepoints.add(cp)
    }
  }

  // 3. JS/TS/JSON \uXXXX escapes
  for (const match of text.matchAll(/\\u([0-9a-fA-F]{4})/g)) {
    if (!hasEvenPrecedingBackslashes(text, match.index)) continue
    const cp = Number.parseInt(match[1], 16)
    if (cp > PRINTABLE_ASCII_END && sourceCmap.has(cp)) {
      codepoints.add(cp)
    }
  }

  // 4. HTML/Markdown/JSX hex numeric entities (&#x00A9;)
  for (const match of text.matchAll(/&#[xX]([0-9a-fA-F]{1,6});/g)) {
    const cp = Number.parseInt(match[1], 16)
    if (cp > PRINTABLE_ASCII_END && sourceCmap.has(cp)) {
      codepoints.add(cp)
    }
  }

  // 5. HTML/Markdown/JSX decimal numeric entities (&#169;)
  for (const match of text.matchAll(/&#([0-9]{1,7});/g)) {
    const cp = Number.parseInt(match[1], 10)
    if (cp > PRINTABLE_ASCII_END && sourceCmap.has(cp)) {
      codepoints.add(cp)
    }
  }

  return codepoints
}

/**
 * Collects printable ASCII (U+0020-007E) plus all non-ASCII codepoints used in
 * site source files that are present in the upstream Inter WOFF2 cmap.
 *
 * @param {string} rootDir
 * @param {string} [sourceWoff2Path]
 */
function collectSiteInterCodepoints(rootDir, sourceWoff2Path = path.join(rootDir, INTER_SOURCE_REL)) {
  const sourceCmap = readWoff2CmapCodepoints(sourceWoff2Path)
  const fontsDirPrefix = path.join('app', 'fonts') + path.sep
  const files = SCAN_DIRS
    .flatMap((dir) => walkSourceFiles(rootDir, path.join(rootDir, dir)))
    .filter((filePath) => !path.relative(rootDir, filePath).startsWith(fontsDirPrefix))

  const codepoints = new Set()
  for (let cp = PRINTABLE_ASCII_START; cp <= PRINTABLE_ASCII_END; cp += 1) {
    if (sourceCmap.has(cp)) {
      codepoints.add(cp)
    }
  }

  const nonAsciiCodepoints = new Set()
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8')
    for (const cp of extractNonAsciiInterCodepointsFromText(content, sourceCmap)) {
      codepoints.add(cp)
      nonAsciiCodepoints.add(cp)
    }
  }

  return {
    files,
    sourceCmap,
    nonAsciiCodepoints: Array.from(nonAsciiCodepoints).sort((a, b) => a - b),
    codepoints: Array.from(codepoints).sort((a, b) => a - b),
  }
}

module.exports = {
  INTER_LICENSE_PUBLIC_REL,
  INTER_LICENSE_SOURCE_REL,
  INTER_MANIFEST_REL,
  INTER_MAX_WEIGHT,
  INTER_MIN_WEIGHT,
  INTER_PACKAGE_JSON_REL,
  INTER_SOURCE_REL,
  INTER_SUBSET_REL,
  MAX_INTER_SUBSET_BYTES,
  PRINTABLE_ASCII_END,
  PRINTABLE_ASCII_START,
  collectSiteInterCodepoints,
  extractNonAsciiInterCodepointsFromText,
}
