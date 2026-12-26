import assert from "node:assert/strict"
import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { test } from "node:test"
import ts from "typescript"

type Rgb = [number, number, number]

interface OpacityViolation {
  filePath: string
  line: number
  token: string
}

const require = createRequire(__filename)
const { contrastRatio } = require("./contrast.cjs") as {
  contrastRatio: (fgRgb: Rgb, bgRgb: Rgb) => number
}

const UNTOKENIZED_OPACITY_RE =
  /(?:^|[\s"'`])((?:[a-zA-Z0-9_[\]()>-]+:)*(?:text-foreground|border-border|divide-border|ring-border)\/(?:\d+(?:\.\d+)?|\[[^\]]+\]))(?=[\s"'`]|$)/g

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

function hexToRgb(raw: string): Rgb {
  const match = raw.trim().match(/^#([0-9a-f]{6})$/i)
  assert.ok(match, `Expected 6-digit hex color "#rrggbb", got: ${raw}`)
  const hex = match[1]
  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
  ]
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

function findUntokenizedOpacityViolations(
  source: string,
  filePath: string
): OpacityViolation[] {
  const violations: OpacityViolation[] = []

  if (filePath.endsWith(".css")) {
    const lines = source.split(/\r?\n/)
    for (let i = 0; i < lines.length; i++) {
      UNTOKENIZED_OPACITY_RE.lastIndex = 0
      let match: RegExpExecArray | null
      while ((match = UNTOKENIZED_OPACITY_RE.exec(lines[i])) !== null) {
        violations.push({ filePath, line: i + 1, token: match[1] })
      }
    }
    return violations
  }

  const scriptKind = filePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const sourceFile = ts.createSourceFile(
    filePath,
    source,
    ts.ScriptTarget.Latest,
    true,
    scriptKind
  )

  function visit(node: ts.Node) {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      UNTOKENIZED_OPACITY_RE.lastIndex = 0
      let match: RegExpExecArray | null
      while ((match = UNTOKENIZED_OPACITY_RE.exec(node.text)) !== null) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(
          node.getStart(sourceFile)
        )
        violations.push({
          filePath,
          line: line + 1,
          token: match[1],
        })
      }
    }
    ts.forEachChild(node, visit)
  }

  visit(sourceFile)
  return violations
}

function collectSourceFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return []
  const results: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(fullPath))
    } else if (entry.isFile() && /\.(ts|tsx|css)$/.test(entry.name)) {
      results.push(fullPath)
    }
  }
  return results
}

test("app/globals.css defines semantic ink and hairline tokens with >= 4.5:1 body contrast in light, dark, and print themes", () => {
  const cssPath = path.resolve(__dirname, "..", "app", "globals.css")
  const css = fs.readFileSync(cssPath, "utf8")

  const lightTokens = extractBlockTokens(css, /:root\s*\{([^}]*--background:[^}]*)\}/)
  const darkTokens = extractBlockTokens(css, /\.dark\s*\{([^}]*--background:[^}]*)\}/)
  const printStart = css.indexOf("@media print")
  assert.ok(printStart !== -1, "Missing @media print block in app/globals.css")
  const printTokens = extractBlockTokens(
    css.slice(printStart),
    /:root,\s*\.dark\s*\{([^}]*--background:[^}]*)\}/
  )

  const requiredTokens = [
    "--body-foreground",
    "--rule-subtle",
    "--rule",
    "--rule-strong",
    "--code-surface",
  ] as const

  for (const [theme, tokens] of [
    ["light", lightTokens],
    ["dark", darkTokens],
    ["print", printTokens],
  ] as const) {
    for (const token of requiredTokens) {
      assert.ok(tokens[token], `Missing ${token} in ${theme} theme`)
      parseHslToken(tokens[token])
    }

    const bodyRgb = hslToRgb(parseHslToken(tokens["--body-foreground"]))
    const fgRgb = hslToRgb(parseHslToken(tokens["--foreground"]))
    const bgRgb = hslToRgb(parseHslToken(tokens["--background"]))
    const cardRgb = hslToRgb(parseHslToken(tokens["--card"]))
    const codeSurfaceRgb = hslToRgb(parseHslToken(tokens["--code-surface"]))

    for (const [surfaceName, surfaceRgb] of [
      ["--background", bgRgb],
      ["--card", cardRgb],
    ] as const) {
      const ratio = contrastRatio(bodyRgb, surfaceRgb)
      assert.ok(
        ratio >= 4.5,
        `${theme} --body-foreground on ${surfaceName} has ${ratio.toFixed(2)}:1 contrast, expected >= 4.5:1`
      )
    }

    const codeFgRatio = contrastRatio(fgRgb, codeSurfaceRgb)
    assert.ok(
      codeFgRatio >= 4.5,
      `${theme} --foreground on --code-surface has ${codeFgRatio.toFixed(2)}:1 contrast, expected >= 4.5:1`
    )
  }

  for (const token of requiredTokens) {
    assert.equal(
      printTokens[token],
      lightTokens[token],
      `@media print ${token} should match light theme value`
    )
  }
})

test("light --foreground and all six light .tok-* syntax colors achieve >= 4.5:1 contrast on --code-surface", () => {
  const cssPath = path.resolve(__dirname, "..", "app", "globals.css")
  const css = fs.readFileSync(cssPath, "utf8")

  const lightTokens = extractBlockTokens(css, /:root\s*\{([^}]*--background:[^}]*)\}/)
  assert.ok(lightTokens["--code-surface"], "Missing --code-surface in light theme")
  const codeSurfaceRgb = hslToRgb(parseHslToken(lightTokens["--code-surface"]))
  const fgRgb = hslToRgb(parseHslToken(lightTokens["--foreground"]))

  const fgRatio = contrastRatio(fgRgb, codeSurfaceRgb)
  assert.ok(
    fgRatio >= 4.5,
    `light --foreground on --code-surface has ${fgRatio.toFixed(2)}:1 contrast, expected >= 4.5:1`
  )

  const syntaxClasses = [
    "tok-comment",
    "tok-keyword",
    "tok-flag",
    "tok-string",
    "tok-variable",
    "tok-number",
  ] as const

  for (const cls of syntaxClasses) {
    const match = css.match(new RegExp(`^\\.${cls}\\s*\\{[^}]*color\\s*:\\s*(#[0-9a-fA-F]{6})`, "m"))
    assert.ok(match, `Missing light-mode .${cls} color rule in app/globals.css`)
    const ratio = contrastRatio(hexToRgb(match[1]), codeSurfaceRgb)
    assert.ok(
      ratio >= 4.5,
      `light .${cls} (${match[1]}) on --code-surface has ${ratio.toFixed(2)}:1 contrast, expected >= 4.5:1`
    )
  }
})

test("tailwind.config.js exposes body-foreground, code-surface, and rule semantic tokens under theme.extend.colors", () => {
  const configPath = path.resolve(__dirname, "..", "tailwind.config.js")
  const config = require(configPath) as {
    theme?: {
      extend?: {
        colors?: Record<string, unknown>
        lineHeight?: Record<string, unknown>
      }
    }
  }
  const colors = config.theme?.extend?.colors
  assert.ok(colors, "Expected theme.extend.colors in tailwind.config.js")
  assert.equal(colors["body-foreground"], "hsl(var(--body-foreground))")
  assert.equal(colors["code-surface"], "hsl(var(--code-surface))")
  assert.deepEqual(colors.rule, {
    DEFAULT: "hsl(var(--rule))",
    subtle: "hsl(var(--rule-subtle))",
    strong: "hsl(var(--rule-strong))",
  })
  assert.equal(
    config.theme?.extend?.lineHeight?.display,
    "var(--leading-display)",
    "Expected theme.extend.lineHeight.display to reference --leading-display",
  )
})

test("app/globals.css defines language-aware --leading-display token for English and Chinese", () => {
  const cssPath = path.resolve(__dirname, "..", "app", "globals.css")
  const css = fs.readFileSync(cssPath, "utf8")

  const enTokens = extractBlockTokens(css, /:where\(:root,\s*\[lang="en"\]\)\s*\{([^}]*)\}/)
  const zhTokens = extractBlockTokens(css, /:where\(\[lang="zh-CN"\]\)\s*\{([^}]*)\}/)

  assert.equal(enTokens["--leading-display"], "1.12")
  assert.equal(zhTokens["--leading-display"], "1.28")
})

test("app/, components/, and content/ contain no untokenized opacity modifiers on foreground ink or border/divide/ring rules", () => {
  const repoRoot = path.resolve(__dirname, "..")
  const scanDirs = [
    path.join(repoRoot, "app"),
    path.join(repoRoot, "components"),
    path.join(repoRoot, "content"),
  ]
  const files = scanDirs.flatMap(collectSourceFiles)
  assert.ok(files.length > 0, "Expected to scan source files in app/, components/, and content/")

  const violations: OpacityViolation[] = []
  for (const fullPath of files) {
    const relPath = path.relative(repoRoot, fullPath)
    const source = fs.readFileSync(fullPath, "utf8")
    violations.push(...findUntokenizedOpacityViolations(source, relPath))
  }

  assert.deepEqual(
    violations,
    [],
    `Found untokenized opacity modifiers on foreground/border tokens:\n${violations
      .map((v) => `  - ${v.filePath}:${v.line} (${v.token})`)
      .join("\n")}`
  )
})

test("guard rejects ad-hoc opacity modifiers and allows semantic tokens and surface alphas", () => {
  const badSample = `
    export function Bad() {
      return (
        <section className="border-t border-border/75 divide-y divide-border/60 ring-1 ring-border/90">
          <p className="text-foreground/[0.82] dark:text-foreground/80">Copy</p>
        </section>
      )
    }
  `
  assert.deepEqual(
    findUntokenizedOpacityViolations(badSample, "bad.tsx").map((v) => v.token),
    [
      "border-border/75",
      "divide-border/60",
      "ring-border/90",
      "text-foreground/[0.82]",
      "dark:text-foreground/80",
    ]
  )

  const goodSample = `
    export function Good() {
      return (
        <section className="border-t border-rule divide-y divide-rule-subtle ring-1 ring-rule-strong bg-background/85 hover:bg-accent/70">
          <p className="text-body-foreground bg-secondary/50">Copy</p>
          <h2 className="text-foreground">Heading</h2>
        </section>
      )
    }
  `
  assert.deepEqual(findUntokenizedOpacityViolations(goodSample, "good.tsx"), [])
})
