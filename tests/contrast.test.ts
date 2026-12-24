import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { test } from "node:test"

interface ContrastHelper {
  parseRgba: (cssColor: string) => [number, number, number, number] | null
  blendOver: (
    fg: [number, number, number, number],
    bg: [number, number, number]
  ) => [number, number, number]
  relativeLuminance: (rgb: [number, number, number]) => number
  contrastRatio: (
    fgRgb: [number, number, number],
    bgRgb: [number, number, number]
  ) => number
  computeCompositedContrast: (
    fgColor: string,
    ancestorBgColors: string[]
  ) => {
    fgColor: string
    compositedBg: [number, number, number]
    ratio: number
  }
}

const require = createRequire(__filename)
const {
  relativeLuminance,
  contrastRatio,
  computeCompositedContrast,
} = require("./contrast.cjs") as ContrastHelper

test("relativeLuminance matches WCAG sRGB channel coefficients", () => {
  assert.equal(relativeLuminance([0, 0, 0]), 0)
  assert.equal(relativeLuminance([255, 255, 255]), 1)
  assert.ok(Math.abs(relativeLuminance([255, 0, 0]) - 0.2126) < 1e-6)
  assert.ok(Math.abs(relativeLuminance([0, 255, 0]) - 0.7152) < 1e-6)
  assert.ok(Math.abs(relativeLuminance([0, 0, 255]) - 0.0722) < 1e-6)
})

test("contrastRatio matches known WCAG color pairs including pure blue on black", () => {
  assert.equal(Math.round(contrastRatio([0, 0, 0], [255, 255, 255]) * 100) / 100, 21)
  assert.equal(Math.round(contrastRatio([255, 0, 0], [0, 0, 0]) * 100) / 100, 5.25)
  assert.equal(Math.round(contrastRatio([0, 255, 0], [0, 0, 0]) * 100) / 100, 15.3)
  assert.equal(Math.round(contrastRatio([0, 0, 255], [0, 0, 0]) * 100) / 100, 2.44)
  assert.equal(Math.round(contrastRatio([0, 0, 255], [255, 255, 255]) * 100) / 100, 8.59)
})

test("computeCompositedContrast composites translucent ancestors over white canvas", () => {
  const blueOnBlack = computeCompositedContrast("rgb(0, 0, 255)", [
    "rgb(0, 0, 0)",
    "rgba(0, 0, 0, 0)",
  ])
  assert.equal(blueOnBlack.ratio, 2.44)
  assert.deepEqual(blueOnBlack.compositedBg, [0, 0, 0])

  const translucentOverlay = computeCompositedContrast("rgb(0, 0, 0)", [
    "rgb(255, 255, 255)",
    "rgba(0, 0, 0, 0.5)",
  ])
  assert.deepEqual(translucentOverlay.compositedBg, [127.5, 127.5, 127.5])
  assert.equal(translucentOverlay.ratio, 5.28)
})
