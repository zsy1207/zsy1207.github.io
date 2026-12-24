import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"

type Rgb = [number, number, number]

function parseHslToken(raw: string): [number, number, number] {
  const match = raw.trim().match(/^([\d.]+)\s+([\d.]+)%\s+([\d.]+)%$/)
  assert.ok(match, `Expected opaque HSL triplet "H S% L%", got: ${raw}`)
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

function hslToRgb([h, sPct, lPct]: [number, number, number]): Rgb {
  const s = sPct / 100
  const l = lPct / 100
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2

  let r = 0
  let g = 0
  let b = 0
  if (h < 60) [r, g, b] = [c, x, 0]
  else if (h < 120) [r, g, b] = [x, c, 0]
  else if (h < 180) [r, g, b] = [0, c, x]
  else if (h < 240) [r, g, b] = [0, x, c]
  else if (h < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]

  return [(r + m) * 255, (g + m) * 255, (b + m) * 255]
}

function blendOver(fg: Rgb, alpha: number, bg: Rgb): Rgb {
  return [
    fg[0] * alpha + bg[0] * (1 - alpha),
    fg[1] * alpha + bg[1] * (1 - alpha),
    fg[2] * alpha + bg[2] * (1 - alpha),
  ]
}

function relativeLuminance([r, g, b]: Rgb): number {
  const toLinear = (v: number) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)
}

function contrastRatio(a: Rgb, b: Rgb): number {
  const l1 = relativeLuminance(a)
  const l2 = relativeLuminance(b)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

function extractBlockTokens(css: string, selectorPattern: RegExp): Record<string, string> {
  const blockMatch = css.match(selectorPattern)
  assert.ok(blockMatch, `Could not find CSS block matching ${selectorPattern}`)
  const tokens: Record<string, string> = {}
  const declRe = /(--[a-z0-9-]+)\s*:\s*([^;]+);/g
  let match: RegExpExecArray | null
  while ((match = declRe.exec(blockMatch[1])) !== null) {
    tokens[match[1]] = match[2].trim()
  }
  return tokens
}

test("app/globals.css defines opaque --link-underline tokens with >= 3:1 contrast across surfaces", () => {
  const cssPath = path.resolve(__dirname, "..", "app", "globals.css")
  const css = fs.readFileSync(cssPath, "utf8")

  const lightTokens = extractBlockTokens(css, /:root\s*\{([^}]*--background:[^}]*)\}/)
  const darkTokens = extractBlockTokens(css, /\.dark\s*\{([^}]*--background:[^}]*)\}/)

  assert.equal(lightTokens["--link-underline"], "213 46% 50%")
  assert.equal(darkTokens["--link-underline"], "211 56% 50%")

  for (const [theme, tokens] of [
    ["light", lightTokens],
    ["dark", darkTokens],
  ] as const) {
    const underline = hslToRgb(parseHslToken(tokens["--link-underline"]))
    const accentInk = hslToRgb(parseHslToken(tokens["--accent-ink"]))
    const background = hslToRgb(parseHslToken(tokens["--background"]))
    const card = hslToRgb(parseHslToken(tokens["--card"]))
    const secondary = hslToRgb(parseHslToken(tokens["--secondary"]))
    const secondaryHalf = blendOver(secondary, 0.5, background)

    for (const [surfaceName, surfaceRgb] of [
      ["--background", background],
      ["--card", card],
      ["bg-secondary/50", secondaryHalf],
    ] as const) {
      const ratio = contrastRatio(underline, surfaceRgb)
      assert.ok(
        ratio >= 3.0,
        `${theme} --link-underline on ${surfaceName} has ${ratio.toFixed(2)}:1 contrast, expected >= 3.0:1`
      )
      assert.ok(
        ratio >= 4.0,
        `${theme} --link-underline on ${surfaceName} has ${ratio.toFixed(2)}:1 contrast, expected >= 4.0:1`
      )
    }

    const activeRatio = contrastRatio(accentInk, background)
    assert.ok(
      activeRatio >= 4.5,
      `${theme} --accent-ink on --background has ${activeRatio.toFixed(2)}:1 contrast, expected >= 4.5:1`
    )
  }
})

test(".interactive-link uses opaque --link-underline at rest and full --accent-ink on hover and focus-visible", () => {
  const cssPath = path.resolve(__dirname, "..", "app", "globals.css")
  const css = fs.readFileSync(cssPath, "utf8")

  const restingMatch = css.match(/\.interactive-link\s*\{([^}]+)\}/)
  assert.ok(restingMatch, "Expected .interactive-link rule in app/globals.css")
  const restingBody = restingMatch[1]

  assert.match(restingBody, /text-decoration-line:\s*underline\s*;/)
  assert.match(restingBody, /text-decoration-thickness:\s*1px\s*;/)
  assert.match(restingBody, /text-underline-offset:\s*0\.25em\s*;/)
  assert.match(restingBody, /text-decoration-color:\s*hsl\(var\(--link-underline\)\)\s*;/)

  const activeMatch = css.match(
    /\.interactive-link:hover\s*,\s*\.interactive-link:focus-visible\s*\{([^}]+)\}/
  )
  assert.ok(
    activeMatch,
    "Expected combined .interactive-link:hover, .interactive-link:focus-visible rule in app/globals.css"
  )
  assert.match(activeMatch[1], /text-decoration-color:\s*hsl\(var\(--accent-ink\)\)\s*;/)
})
