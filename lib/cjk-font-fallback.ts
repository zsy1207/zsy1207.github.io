export const NATIVE_CJK_FONT_STACK =
  '"PingFang SC", "Hiragino Sans GB", "Source Han Sans SC", "Noto Sans CJK SC", "Microsoft YaHei", ui-sans-serif, system-ui, sans-serif'

export const CJK_PROBE_CHARS = ["项", "目", "中"] as const

const CANVAS_SIZE = 48
const ALPHA_THRESHOLD = 16
const MIN_INKED_PIXELS = 20
const MIN_DIFF_PIXELS = 20

export function countInkedPixels(rgba: Uint8ClampedArray): number {
  let inked = 0
  for (let i = 3; i < rgba.length; i += 4) {
    if (rgba[i] > ALPHA_THRESHOLD) inked += 1
  }
  return inked
}

export function countAlphaDifferences(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  const length = Math.min(a.length, b.length)
  let diffs = 0
  for (let i = 3; i < length; i += 4) {
    if (Math.abs(a[i] - b[i]) > ALPHA_THRESHOLD) diffs += 1
  }
  return diffs
}

export function areGlyphBitmapsDistinctAndInked(bitmaps: readonly Uint8ClampedArray[]): boolean {
  if (bitmaps.length < 2) return false
  for (const bitmap of bitmaps) {
    if (countInkedPixels(bitmap) < MIN_INKED_PIXELS) return false
  }
  for (let i = 0; i < bitmaps.length; i += 1) {
    for (let j = i + 1; j < bitmaps.length; j += 1) {
      if (countAlphaDifferences(bitmaps[i], bitmaps[j]) < MIN_DIFF_PIXELS) return false
    }
  }
  return true
}

export function hasNativeCjkFont(doc: Document = document): boolean {
  try {
    const canvas = doc.createElement("canvas")
    canvas.width = CANVAS_SIZE
    canvas.height = CANVAS_SIZE
    const ctx = canvas.getContext("2d", { willReadFrequently: true })
    if (!ctx) return false

    const bitmaps = CJK_PROBE_CHARS.map((ch) => {
      ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)
      ctx.font = `32px ${NATIVE_CJK_FONT_STACK}`
      ctx.textBaseline = "top"
      ctx.fillStyle = "#000"
      ctx.fillText(ch, 4, 4)
      return ctx.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE).data
    })

    return areGlyphBitmapsDistinctAndInked(bitmaps)
  } catch {
    return false
  }
}

let fallbackLoadPromise: Promise<unknown> | null = null

export function ensureCjkFontFallback(
  loader: () => Promise<unknown> = () => import("@fontsource-variable/noto-sans-sc/wght.css"),
  doc: Document = document,
): Promise<boolean> {
  if (hasNativeCjkFont(doc)) {
    return Promise.resolve(false)
  }
  if (!fallbackLoadPromise) {
    fallbackLoadPromise = loader().catch((error) => {
      fallbackLoadPromise = null
      throw error
    })
  }
  return fallbackLoadPromise.then(() => true)
}
