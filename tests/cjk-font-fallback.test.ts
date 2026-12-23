import assert from "node:assert/strict"
import test from "node:test"
import {
  areGlyphBitmapsDistinctAndInked,
  countAlphaDifferences,
  countInkedPixels,
} from "../lib/cjk-font-fallback"

function makeBitmap(inkedIndices: readonly number[], pixelCount = 256): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(pixelCount * 4)
  for (const idx of inkedIndices) {
    rgba[idx * 4 + 3] = 255
  }
  return rgba
}

test("countInkedPixels counts pixels with alpha above threshold", () => {
  const empty = makeBitmap([])
  assert.equal(countInkedPixels(empty), 0)

  const twentyFive = makeBitmap(Array.from({ length: 25 }, (_, i) => i))
  assert.equal(countInkedPixels(twentyFive), 25)
})

test("countAlphaDifferences counts pixels whose alpha differs significantly", () => {
  const a = makeBitmap(Array.from({ length: 30 }, (_, i) => i))
  const b = makeBitmap(Array.from({ length: 30 }, (_, i) => i))
  assert.equal(countAlphaDifferences(a, b), 0)

  const c = makeBitmap(Array.from({ length: 30 }, (_, i) => i + 40))
  assert.equal(countAlphaDifferences(a, c), 60)
})

test("areGlyphBitmapsDistinctAndInked rejects empty or identical missing-glyph boxes", () => {
  const empty = makeBitmap([])
  assert.equal(areGlyphBitmapsDistinctAndInked([empty, empty, empty]), false)

  // Identical .notdef tofu box rendered for 项 / 目 / 中
  const tofu = makeBitmap(Array.from({ length: 50 }, (_, i) => i))
  assert.equal(areGlyphBitmapsDistinctAndInked([tofu, tofu, tofu]), false)
})

test("areGlyphBitmapsDistinctAndInked accepts three distinct inked CJK glyph bitmaps", () => {
  const g1 = makeBitmap(Array.from({ length: 40 }, (_, i) => i))
  const g2 = makeBitmap(Array.from({ length: 40 }, (_, i) => i + 60))
  const g3 = makeBitmap(Array.from({ length: 40 }, (_, i) => i + 120))
  assert.equal(areGlyphBitmapsDistinctAndInked([g1, g2, g3]), true)
})
