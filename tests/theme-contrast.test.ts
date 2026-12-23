import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { test } from "node:test"

type Rgb = [number, number, number]

const REQUIRED_TOKENS = [
  "--background",
  "--card",
  "--muted",
  "--muted-foreground",
] as const

type TokenName = (typeof REQUIRED_TOKENS)[number]

function extractThemeTokens(css: string, selector: ":root" | ".dark"): Record<TokenName, string> {
  const escaped = selector.replace(".", "\\.")
  const blockPattern = new RegExp(`(?<![\\w.-])${escaped}\\s*\\{([^}]*)\\}`, "g")
  const declarations = new Map<string, string>()

  for (const match of css.matchAll(blockPattern)) {
    const body = match[1]
    for (const decl of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
      declarations.set(decl[1].trim(), decl[2].trim())
    }
  }

  const result = {} as Record<TokenName, string>
  for (const token of REQUIRED_TOKENS) {
    const value = declarations.get(token)
    assert.ok(value, `Expected ${selector} in app/globals.css to define ${token}`)
    result[token] = value
  }
  return result
}

function parseHslToRgb(hslToken: string): Rgb {
  const match = hslToken.match(/^(-?\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%$/)
  assert.ok(match, `Expected space-separated HSL token, received "${hslToken}"`)

  const h = ((Number(match[1]) % 360) + 360) % 360
  const s = Number(match[2]) / 100
  const l = Number(match[3]) / 100

  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2

  let rPrime = 0
  let gPrime = 0
  let bPrime = 0

  if (h < 60) {
    ;[rPrime, gPrime, bPrime] = [c, x, 0]
  } else if (h < 120) {
    ;[rPrime, gPrime, bPrime] = [x, c, 0]
  } else if (h < 180) {
    ;[rPrime, gPrime, bPrime] = [0, c, x]
  } else if (h < 240) {
    ;[rPrime, gPrime, bPrime] = [0, x, c]
  } else if (h < 300) {
    ;[rPrime, gPrime, bPrime] = [x, 0, c]
  } else {
    ;[rPrime, gPrime, bPrime] = [c, 0, x]
  }

  return [rPrime + m, gPrime + m, bPrime + m]
}

function alphaComposite(foreground: Rgb, background: Rgb, alpha: number): Rgb {
  return [
    foreground[0] * alpha + background[0] * (1 - alpha),
    foreground[1] * alpha + background[1] * (1 - alpha),
    foreground[2] * alpha + background[2] * (1 - alpha),
  ]
}

function srgbChannelToLinear(channel: number): number {
  return channel <= 0.04045
    ? channel / 12.92
    : Math.pow((channel + 0.055) / 1.055, 2.4)
}

function relativeLuminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map(srgbChannelToLinear)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrastRatio(foreground: Rgb, background: Rgb, alpha = 1): number {
  const effectiveForeground = alpha < 1 ? alphaComposite(foreground, background, alpha) : foreground
  const l1 = relativeLuminance(effectiveForeground)
  const l2 = relativeLuminance(background)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

const globalsCss = readFileSync(resolve(process.cwd(), "app/globals.css"), "utf8")
const lightTokens = extractThemeTokens(globalsCss, ":root")
const darkTokens = extractThemeTokens(globalsCss, ".dark")

const WCAG_AA_NORMAL_TEXT = 4.5

test("light-mode --muted-foreground meets WCAG AA contrast at 100% and 85% opacity", () => {
  const fg = parseHslToRgb(lightTokens["--muted-foreground"])
  const bg = parseHslToRgb(lightTokens["--background"])
  const card = parseHslToRgb(lightTokens["--card"])
  const muted = parseHslToRgb(lightTokens["--muted"])

  const checks: Array<[string, number]> = [
    ["light --muted-foreground on --background (100%)", contrastRatio(fg, bg, 1)],
    ["light --muted-foreground on --card (100%)", contrastRatio(fg, card, 1)],
    ["light --muted-foreground on --muted (100%)", contrastRatio(fg, muted, 1)],
    ["light --muted-foreground/85 on --background (85%)", contrastRatio(fg, bg, 0.85)],
    ["light --muted-foreground/85 on --card (85%)", contrastRatio(fg, card, 0.85)],
  ]

  for (const [label, ratio] of checks) {
    assert.ok(
      ratio >= WCAG_AA_NORMAL_TEXT,
      `Expected ${label} to be at least ${WCAG_AA_NORMAL_TEXT}:1, got ${ratio.toFixed(2)}:1`
    )
  }
})

test("dark-mode --muted-foreground meets WCAG AA contrast at 100% and 85% opacity", () => {
  const fg = parseHslToRgb(darkTokens["--muted-foreground"])
  const bg = parseHslToRgb(darkTokens["--background"])
  const card = parseHslToRgb(darkTokens["--card"])
  const muted = parseHslToRgb(darkTokens["--muted"])

  const checks: Array<[string, number]> = [
    ["dark --muted-foreground on --background (100%)", contrastRatio(fg, bg, 1)],
    ["dark --muted-foreground on --card (100%)", contrastRatio(fg, card, 1)],
    ["dark --muted-foreground on --muted (100%)", contrastRatio(fg, muted, 1)],
    ["dark --muted-foreground/85 on --background (85%)", contrastRatio(fg, bg, 0.85)],
    ["dark --muted-foreground/85 on --card (85%)", contrastRatio(fg, card, 0.85)],
    ["dark --muted-foreground/85 on --muted (85%)", contrastRatio(fg, muted, 0.85)],
  ]

  for (const [label, ratio] of checks) {
    assert.ok(
      ratio >= WCAG_AA_NORMAL_TEXT,
      `Expected ${label} to be at least ${WCAG_AA_NORMAL_TEXT}:1, got ${ratio.toFixed(2)}:1`
    )
  }
})
