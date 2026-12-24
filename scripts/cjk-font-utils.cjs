const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const zlib = require('node:zlib')

const SCAN_DIRS = ['app', 'components', 'content', 'context', 'lib']
const SCAN_EXTENSIONS = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.md', '.mdx', '.json', '.css',
])
const GENERATED_CSS_REL = path.join('app', 'noto-sans-sc-subset.css')

// Broad CJK & fullwidth ranges covered by the on-demand fallback font.
const BROAD_CJK_RANGES = [
  [0x3000, 0x4dbf], // CJK Symbols/Punctuation, Kana/Bopomofo, CJK Unified Ideographs Ext A
  [0x4e00, 0x9fff], // CJK Unified Ideographs (BMP)
  [0xf900, 0xfaff], // CJK Compatibility Ideographs
  [0xfe30, 0xfe4f], // CJK Compatibility Forms
  [0xff00, 0xffef], // Halfwidth and Fullwidth Forms
  [0x20000, 0x2a6df], // CJK Unified Ideographs Extension B
]

const BROAD_CJK_UNICODE_RANGE = BROAD_CJK_RANGES
  .map(([start, end]) => `U+${formatHex(start)}-${formatHex(end)}`)
  .join(',')

// Matches CJK symbols/punctuation, CJK Unified Ideographs (BMP + Ext A/B),
// CJK Compatibility Ideographs/Forms, and Halfwidth/Fullwidth Forms.
const CJK_FULLWIDTH_RE =
  /[\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\ufe30-\ufe4f\uff00-\uffef\u{20000}-\u{2a6df}]/gu

function isCjkOrFullwidthCodepoint(cp) {
  if (!Number.isInteger(cp)) return false
  return (
    (cp >= 0x3000 && cp <= 0x303f) ||
    (cp >= 0x3400 && cp <= 0x4dbf) ||
    (cp >= 0x4e00 && cp <= 0x9fff) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe30 && cp <= 0xfe4f) ||
    (cp >= 0xff00 && cp <= 0xffef) ||
    (cp >= 0x20000 && cp <= 0x2a6df)
  )
}

function formatHex(cp) {
  return cp.toString(16).toUpperCase().padStart(4, '0')
}

function sha256Buffer(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex')
}

function sha256File(filePath) {
  return sha256Buffer(fs.readFileSync(filePath))
}

function hasEvenPrecedingBackslashes(text, index) {
  let backslashes = 0
  for (let i = index - 1; i >= 0 && text[i] === '\\'; i -= 1) {
    backslashes += 1
  }
  return backslashes % 2 === 0
}

/**
 * Extracts CJK & fullwidth codepoints from source/content text, including:
 * - Literal Unicode characters
 * - JS/TS/JSON `\uXXXX` (including surrogate pairs) and `\u{XXXXX}` escapes
 * - HTML/Markdown/JSX `&#xXXXX;` (hex) and `&#NNNNN;` (decimal) entities
 * - CSS `\XXXX` escapes (for `.css` files)
 */
function extractCjkCodepointsFromText(text, ext = '') {
  const codepoints = new Set()

  // 1. Literal characters
  for (const match of text.matchAll(CJK_FULLWIDTH_RE)) {
    codepoints.add(match[0].codePointAt(0))
  }

  // 2. JS/TS/JSON \u{XXXXX} escapes
  for (const match of text.matchAll(/\\u\{([0-9a-fA-F]{1,6})\}/g)) {
    if (!hasEvenPrecedingBackslashes(text, match.index)) continue
    const cp = Number.parseInt(match[1], 16)
    if (isCjkOrFullwidthCodepoint(cp)) {
      codepoints.add(cp)
    }
  }

  // 3. JS/TS/JSON \uXXXX escapes (including surrogate pairs \uD800-\uDBFF\uDC00-\uDFFF)
  const u4Matches = Array.from(text.matchAll(/\\u([0-9a-fA-F]{4})/g))
  for (let i = 0; i < u4Matches.length; i += 1) {
    const match = u4Matches[i]
    if (!hasEvenPrecedingBackslashes(text, match.index)) continue
    const val = Number.parseInt(match[1], 16)
    if (val >= 0xd800 && val <= 0xdbff && i + 1 < u4Matches.length) {
      const next = u4Matches[i + 1]
      if (next.index === match.index + 6) {
        const low = Number.parseInt(next[1], 16)
        if (low >= 0xdc00 && low <= 0xdfff) {
          const combined = 0x10000 + ((val - 0xd800) << 10) + (low - 0xdc00)
          if (isCjkOrFullwidthCodepoint(combined)) {
            codepoints.add(combined)
          }
          i += 1
          continue
        }
      }
    }
    if (isCjkOrFullwidthCodepoint(val)) {
      codepoints.add(val)
    }
  }

  // 4. HTML/Markdown/JSX hex numeric entities (&#x9F8D;)
  for (const match of text.matchAll(/&#[xX]([0-9a-fA-F]{1,6});/g)) {
    const cp = Number.parseInt(match[1], 16)
    if (isCjkOrFullwidthCodepoint(cp)) {
      codepoints.add(cp)
    }
  }

  // 5. HTML/Markdown/JSX decimal numeric entities (&#40845;)
  for (const match of text.matchAll(/&#([0-9]{1,7});/g)) {
    const cp = Number.parseInt(match[1], 10)
    if (isCjkOrFullwidthCodepoint(cp)) {
      codepoints.add(cp)
    }
  }

  // 6. CSS Unicode escapes (\9F8D)
  if (ext === '.css') {
    for (const match of text.matchAll(/\\([0-9a-fA-F]{4,6})\s?/g)) {
      if (!hasEvenPrecedingBackslashes(text, match.index)) continue
      const cp = Number.parseInt(match[1], 16)
      if (isCjkOrFullwidthCodepoint(cp)) {
        codepoints.add(cp)
      }
    }
  }

  return codepoints
}

function walkSourceFiles(rootDir, dir) {
  const results = []
  if (!fs.existsSync(dir)) return results
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  entries.sort((a, b) => a.name.localeCompare(b.name))
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...walkSourceFiles(rootDir, fullPath))
    } else if (entry.isFile() && SCAN_EXTENSIONS.has(path.extname(entry.name))) {
      const rel = path.relative(rootDir, fullPath)
      if (rel !== GENERATED_CSS_REL) {
        results.push(fullPath)
      }
    }
  }
  return results
}

function collectSiteCjkCodepoints(rootDir) {
  const files = SCAN_DIRS.flatMap((dir) => walkSourceFiles(rootDir, path.join(rootDir, dir)))
  const codepoints = new Set()
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8')
    const ext = path.extname(file)
    for (const cp of extractCjkCodepointsFromText(content, ext)) {
      codepoints.add(cp)
    }
  }
  return {
    files,
    codepoints: Array.from(codepoints).sort((a, b) => a - b),
  }
}

function toUnicodeRanges(sortedCodepoints) {
  if (sortedCodepoints.length === 0) return []
  const ranges = []
  let start = sortedCodepoints[0]
  let prev = sortedCodepoints[0]
  for (let i = 1; i < sortedCodepoints.length; i += 1) {
    const cp = sortedCodepoints[i]
    if (cp === prev + 1) {
      prev = cp
    } else {
      ranges.push(start === prev ? `U+${formatHex(start)}` : `U+${formatHex(start)}-${formatHex(prev)}`)
      start = cp
      prev = cp
    }
  }
  ranges.push(start === prev ? `U+${formatHex(start)}` : `U+${formatHex(start)}-${formatHex(prev)}`)
  return ranges
}

function parseUnicodeRangeValue(rangeValue) {
  const ranges = []
  for (const rawToken of rangeValue.split(',')) {
    const token = rawToken.trim()
    if (!token) continue
    const rangeMatch = /^U\+([0-9a-f]+)(?:-([0-9a-f]+))?$/i.exec(token)
    if (!rangeMatch) {
      throw new Error(`Invalid unicode-range token: ${token}`)
    }
    const start = Number.parseInt(rangeMatch[1], 16)
    const end = rangeMatch[2] ? Number.parseInt(rangeMatch[2], 16) : start
    ranges.push([start, end])
  }
  return ranges
}

function parseFontFaceRules(cssText) {
  const rules = []
  const ruleRe = /@font-face\s*\{([^}]*)\}/gi
  for (const match of cssText.matchAll(ruleRe)) {
    const body = match[1]
    const familyMatch = /font-family\s*:\s*['"]?([^'";]+)['"]?\s*;/i.exec(body)
    const weightMatch = /font-weight\s*:\s*([^;]+);/i.exec(body)
    const displayMatch = /font-display\s*:\s*([^;]+);/i.exec(body)
    const srcMatch = /src\s*:\s*url\(['"]?([^'")]+)['"]?\)/i.exec(body)
    const rangeMatch = /unicode-range\s*:\s*([^;]+);/i.exec(body)
    rules.push({
      fontFamily: familyMatch ? familyMatch[1].trim() : null,
      fontWeight: weightMatch ? weightMatch[1].trim() : null,
      fontDisplay: displayMatch ? displayMatch[1].trim() : null,
      src: srcMatch ? srcMatch[1].trim() : null,
      unicodeRangeRaw: rangeMatch ? rangeMatch[1].trim() : null,
      unicodeRanges: rangeMatch ? parseUnicodeRangeValue(rangeMatch[1]) : [],
    })
  }
  return rules
}

function isCodepointInRanges(cp, ranges) {
  return ranges.some(([start, end]) => cp >= start && cp <= end)
}

// W3C WOFF2 Known Table Tags (Table 5 of WOFF2 specification)
const WOFF2_KNOWN_TAGS = [
  'cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post',
  'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT',
  'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea',
  'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH',
  'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar',
  'bdat', 'bloc', 'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar',
  'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop',
  'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill',
]

function readUIntBase128(buf, state) {
  let accum = 0
  for (let i = 0; i < 5; i += 1) {
    if (state.offset >= buf.length) {
      throw new Error('Unexpected EOF reading WOFF2 UIntBase128')
    }
    const byte = buf[state.offset]
    state.offset += 1
    if (i === 0 && byte === 0x80) {
      throw new Error('Invalid WOFF2 UIntBase128 leading zero')
    }
    accum = (accum << 7) | (byte & 0x7f)
    if ((byte & 0x80) === 0) {
      return accum >>> 0
    }
  }
  throw new Error('WOFF2 UIntBase128 exceeds 5 bytes')
}

function parseOpenTypeCmap(cmapBuf) {
  const codepoints = new Set()
  const numSubtables = cmapBuf.readUInt16BE(2)
  const visitedOffsets = new Set()

  for (let i = 0; i < numSubtables; i += 1) {
    const recOffset = 4 + i * 8
    const platformId = cmapBuf.readUInt16BE(recOffset)
    const encodingId = cmapBuf.readUInt16BE(recOffset + 2)
    const subOffset = cmapBuf.readUInt32BE(recOffset + 4)

    const isUnicodeSubtable =
      platformId === 0 || (platformId === 3 && (encodingId === 1 || encodingId === 10))
    if (!isUnicodeSubtable || visitedOffsets.has(subOffset)) continue
    visitedOffsets.add(subOffset)

    const format = cmapBuf.readUInt16BE(subOffset)
    if (format === 4) {
      const segCountX2 = cmapBuf.readUInt16BE(subOffset + 6)
      const segCount = segCountX2 / 2
      const endCodesOffset = subOffset + 14
      const startCodesOffset = endCodesOffset + segCountX2 + 2
      const idDeltaOffset = startCodesOffset + segCountX2
      const idRangeOffsetOffset = idDeltaOffset + segCountX2

      for (let s = 0; s < segCount; s += 1) {
        const endCode = cmapBuf.readUInt16BE(endCodesOffset + s * 2)
        const startCode = cmapBuf.readUInt16BE(startCodesOffset + s * 2)
        if (startCode === 0xffff && endCode === 0xffff) continue
        const idDelta = cmapBuf.readInt16BE(idDeltaOffset + s * 2)
        const idRangePos = idRangeOffsetOffset + s * 2
        const idRangeOffset = cmapBuf.readUInt16BE(idRangePos)

        for (let cp = startCode; cp <= endCode; cp += 1) {
          let glyphId = 0
          if (idRangeOffset === 0) {
            glyphId = (cp + idDelta) & 0xffff
          } else {
            const glyphPos = idRangePos + idRangeOffset + (cp - startCode) * 2
            const rawGlyph = cmapBuf.readUInt16BE(glyphPos)
            glyphId = rawGlyph === 0 ? 0 : (rawGlyph + idDelta) & 0xffff
          }
          if (glyphId !== 0) {
            codepoints.add(cp)
          }
        }
      }
    } else if (format === 12) {
      const numGroups = cmapBuf.readUInt32BE(subOffset + 12)
      let groupPos = subOffset + 16
      for (let g = 0; g < numGroups; g += 1) {
        const startCharCode = cmapBuf.readUInt32BE(groupPos)
        const endCharCode = cmapBuf.readUInt32BE(groupPos + 4)
        const startGlyphId = cmapBuf.readUInt32BE(groupPos + 8)
        groupPos += 12
        for (let cp = startCharCode; cp <= endCharCode; cp += 1) {
          if (startGlyphId + (cp - startCharCode) !== 0) {
            codepoints.add(cp)
          }
        }
      }
    }
  }

  return codepoints
}

/**
 * Parses the real OpenType `cmap` table from a WOFF2 binary using Node's
 * built-in Brotli decompressor. Returns a Set of mapped Unicode codepoints.
 */
function readWoff2CmapCodepoints(woff2Path) {
  const buf = fs.readFileSync(woff2Path)
  if (buf.length < 48 || buf.toString('ascii', 0, 4) !== 'wOF2') {
    throw new Error(`Not a valid WOFF2 file: ${woff2Path}`)
  }

  const numTables = buf.readUInt16BE(12)
  const totalCompressedSize = buf.readUInt32BE(20)

  const state = { offset: 48 }
  let streamOffset = 0
  let cmapEntry = null

  for (let i = 0; i < numTables; i += 1) {
    const flags = buf[state.offset]
    state.offset += 1
    const tagIndex = flags & 0x3f
    const transformVersion = (flags >> 6) & 0x03
    let tag
    if (tagIndex === 63) {
      tag = buf.toString('ascii', state.offset, state.offset + 4)
      state.offset += 4
    } else {
      tag = WOFF2_KNOWN_TAGS[tagIndex]
    }
    const origLength = readUIntBase128(buf, state)
    const isGlyfOrLoca = tag === 'glyf' || tag === 'loca'
    const hasTransform = isGlyfOrLoca ? transformVersion === 0 : transformVersion !== 0
    const streamLength = hasTransform ? readUIntBase128(buf, state) : origLength

    if (tag === 'cmap') {
      if (hasTransform) {
        throw new Error(`Unexpected WOFF2 transform on cmap table in ${woff2Path}`)
      }
      cmapEntry = { streamOffset, streamLength }
    }
    streamOffset += streamLength
  }

  if (!cmapEntry) {
    throw new Error(`No cmap table found in WOFF2 file: ${woff2Path}`)
  }

  const compressedStream = buf.subarray(state.offset, state.offset + totalCompressedSize)
  const decompressed = zlib.brotliDecompressSync(compressedStream)
  const cmapBuf = decompressed.subarray(
    cmapEntry.streamOffset,
    cmapEntry.streamOffset + cmapEntry.streamLength,
  )
  return parseOpenTypeCmap(cmapBuf)
}

module.exports = {
  BROAD_CJK_RANGES,
  BROAD_CJK_UNICODE_RANGE,
  CJK_FULLWIDTH_RE,
  GENERATED_CSS_REL,
  SCAN_DIRS,
  SCAN_EXTENSIONS,
  collectSiteCjkCodepoints,
  extractCjkCodepointsFromText,
  formatHex,
  isCjkOrFullwidthCodepoint,
  isCodepointInRanges,
  parseFontFaceRules,
  parseUnicodeRangeValue,
  readWoff2CmapCodepoints,
  sha256Buffer,
  sha256File,
  toUnicodeRanges,
  walkSourceFiles,
}
