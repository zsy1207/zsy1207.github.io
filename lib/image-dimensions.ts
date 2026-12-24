import fs from "node:fs"
import path from "node:path"

export interface ImageDimensions {
  width: number
  height: number
}

export const SUPPORTED_DIMENSION_EXTENSIONS: ReadonlySet<string> = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".bmp",
])

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

const JPEG_SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3,
  0xc5, 0xc6, 0xc7,
  0xc9, 0xca, 0xcb,
  0xcd, 0xce, 0xcf,
])

function parsePngDimensions(buffer: Buffer): ImageDimensions | null {
  if (buffer.length < 24) return null
  if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) return null
  if (buffer.toString("ascii", 12, 16) !== "IHDR") return null

  const width = buffer.readUInt32BE(16)
  const height = buffer.readUInt32BE(20)
  return width > 0 && height > 0 ? { width, height } : null
}

function parseJpegDimensions(buffer: Buffer): ImageDimensions | null {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return null

  let offset = 2
  while (offset + 1 < buffer.length) {
    if (buffer[offset] !== 0xff) return null
    while (offset < buffer.length && buffer[offset] === 0xff) offset++
    if (offset >= buffer.length) return null

    const marker = buffer[offset++]
    if (marker === 0xd9 || marker === 0xda) return null
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue

    if (offset + 2 > buffer.length) return null
    const segmentLength = buffer.readUInt16BE(offset)
    if (segmentLength < 2 || offset + segmentLength > buffer.length) return null

    if (JPEG_SOF_MARKERS.has(marker) && segmentLength >= 7) {
      const height = buffer.readUInt16BE(offset + 3)
      const width = buffer.readUInt16BE(offset + 5)
      return width > 0 && height > 0 ? { width, height } : null
    }

    offset += segmentLength
  }

  return null
}

function parseWebpDimensions(buffer: Buffer): ImageDimensions | null {
  if (buffer.length < 12) return null
  if (buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WEBP") {
    return null
  }

  let offset = 12
  while (offset + 8 <= buffer.length) {
    const chunkType = buffer.toString("ascii", offset, offset + 4)
    const chunkSize = buffer.readUInt32LE(offset + 4)
    const payloadOffset = offset + 8

    if (chunkType === "VP8X" && chunkSize >= 10 && payloadOffset + 10 <= buffer.length) {
      const width =
        (buffer[payloadOffset + 4] |
          (buffer[payloadOffset + 5] << 8) |
          (buffer[payloadOffset + 6] << 16)) +
        1
      const height =
        (buffer[payloadOffset + 7] |
          (buffer[payloadOffset + 8] << 8) |
          (buffer[payloadOffset + 9] << 16)) +
        1
      return width > 0 && height > 0 ? { width, height } : null
    }

    if (chunkType === "VP8L" && chunkSize >= 5 && payloadOffset + 5 <= buffer.length) {
      if (buffer[payloadOffset] !== 0x2f) return null
      const bits = buffer.readUInt32LE(payloadOffset + 1)
      const width = (bits & 0x3fff) + 1
      const height = ((bits >>> 14) & 0x3fff) + 1
      return width > 0 && height > 0 ? { width, height } : null
    }

    if (chunkType === "VP8 " && chunkSize >= 10 && payloadOffset + 10 <= buffer.length) {
      if (
        buffer[payloadOffset + 3] === 0x9d &&
        buffer[payloadOffset + 4] === 0x01 &&
        buffer[payloadOffset + 5] === 0x2a
      ) {
        const width = buffer.readUInt16LE(payloadOffset + 6) & 0x3fff
        const height = buffer.readUInt16LE(payloadOffset + 8) & 0x3fff
        return width > 0 && height > 0 ? { width, height } : null
      }
      return null
    }

    offset = payloadOffset + chunkSize + (chunkSize % 2)
  }

  return null
}

function parseGifDimensions(buffer: Buffer): ImageDimensions | null {
  if (buffer.length < 10) return null
  const header = buffer.toString("ascii", 0, 6)
  if (header !== "GIF87a" && header !== "GIF89a") return null

  const width = buffer.readUInt16LE(6)
  const height = buffer.readUInt16LE(8)
  return width > 0 && height > 0 ? { width, height } : null
}

function parseBmpDimensions(buffer: Buffer): ImageDimensions | null {
  if (buffer.length < 26) return null
  if (buffer[0] !== 0x42 || buffer[1] !== 0x4d) return null

  const dibHeaderSize = buffer.readUInt32LE(14)
  if (dibHeaderSize === 12) {
    const width = buffer.readUInt16LE(18)
    const height = buffer.readUInt16LE(20)
    return width > 0 && height > 0 ? { width, height } : null
  }

  if (dibHeaderSize >= 40) {
    const width = buffer.readInt32LE(18)
    const rawHeight = buffer.readInt32LE(22)
    const height = rawHeight === -2147483648 ? 0 : Math.abs(rawHeight)
    return width > 0 && height > 0 ? { width, height } : null
  }

  return null
}

export function parseImageDimensions(buffer: Buffer): ImageDimensions | null {
  return (
    parsePngDimensions(buffer) ??
    parseJpegDimensions(buffer) ??
    parseWebpDimensions(buffer) ??
    parseGifDimensions(buffer) ??
    parseBmpDimensions(buffer)
  )
}

export function resolvePublicImagePath(
  src: string | undefined,
  publicDir: string = path.join(process.cwd(), "public"),
): string | null {
  if (!src || !src.startsWith("/") || src.startsWith("//")) return null

  const cleanPath = src.split(/[?#]/, 1)[0]
  let decodedPath: string
  try {
    decodedPath = decodeURIComponent(cleanPath)
  } catch {
    return null
  }

  const resolvedPublicDir = path.resolve(publicDir)
  const resolvedFile = path.resolve(resolvedPublicDir, decodedPath.slice(1))
  if (!resolvedFile.startsWith(resolvedPublicDir + path.sep)) return null

  try {
    const stat = fs.statSync(resolvedFile)
    if (!stat.isFile()) return null
    return resolvedFile
  } catch {
    return null
  }
}

function readImageDimensionsFromFile(filePath: string): ImageDimensions | null {
  try {
    const buffer = fs.readFileSync(filePath)
    return parseImageDimensions(buffer)
  } catch {
    return null
  }
}

export function getPublicImageDimensions(
  src: string | undefined,
  publicDir: string = path.join(process.cwd(), "public"),
): ImageDimensions | null {
  const resolvedFile = resolvePublicImagePath(src, publicDir)
  if (!resolvedFile) return null

  return readImageDimensionsFromFile(resolvedFile)
}

export function getPublicResponsiveSrcSet(
  src: string | undefined,
  publicDir: string = path.join(process.cwd(), "public"),
): string | undefined {
  if (!src || !src.startsWith("/") || src.startsWith("//") || /[?#\s,]/.test(src)) {
    return undefined
  }

  const resolvedBaseFile = resolvePublicImagePath(src, publicDir)
  if (!resolvedBaseFile) return undefined

  const ext = path.extname(resolvedBaseFile)
  if (!SUPPORTED_DIMENSION_EXTENSIONS.has(ext.toLowerCase())) return undefined

  const baseDimensions = readImageDimensionsFromFile(resolvedBaseFile)
  if (!baseDimensions) return undefined

  const dir = path.dirname(resolvedBaseFile)
  const baseName = path.basename(resolvedBaseFile, ext)
  const urlDir = path.posix.dirname(src)

  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return undefined
  }

  const candidates = new Map<number, string>()
  const prefix = `${baseName}-`

  for (const entry of entries) {
    if (!entry.isFile()) continue
    const fileName = entry.name
    if (!fileName.startsWith(prefix) || !fileName.endsWith(ext)) continue

    const widthPart = fileName.slice(prefix.length, fileName.length - ext.length)
    const widthMatch = /^([1-9]\d*)w$/.exec(widthPart)
    if (!widthMatch) continue

    const declaredWidth = Number.parseInt(widthMatch[1], 10)
    if (declaredWidth === baseDimensions.width) continue

    const candidateSrc =
      urlDir === "/"
        ? `/${encodeURIComponent(fileName)}`
        : `${urlDir}/${encodeURIComponent(fileName)}`
    const resolvedVariantFile = resolvePublicImagePath(candidateSrc, publicDir)
    if (!resolvedVariantFile) continue

    const variantDimensions = readImageDimensionsFromFile(resolvedVariantFile)
    if (!variantDimensions || variantDimensions.width !== declaredWidth) continue

    candidates.set(declaredWidth, candidateSrc)
  }

  if (candidates.size === 0) return undefined

  candidates.set(baseDimensions.width, src)

  return Array.from(candidates.entries())
    .sort(([widthA], [widthB]) => widthA - widthB)
    .map(([width, candidateSrc]) => `${candidateSrc} ${width}w`)
    .join(", ")
}
