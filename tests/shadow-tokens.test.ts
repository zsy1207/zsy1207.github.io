import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"

const SEMANTIC_SHADOW_KEYS = [
  "control-subtle",
  "control-outline",
  "control",
  "surface",
  "media",
  "avatar",
  "header",
  "drawer",
  "switch-track",
  "switch-thumb",
] as const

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

function collectSourceFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return []
  const results: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(fullPath))
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      results.push(fullPath)
    }
  }
  return results
}

test("app/globals.css defines --shadow-color and semantic elevation shadow tokens in :root and .dark", () => {
  const cssPath = path.resolve(__dirname, "..", "app", "globals.css")
  const css = fs.readFileSync(cssPath, "utf8")

  const lightTokens = extractBlockTokens(css, /:root\s*\{([^}]*--background:[^}]*)\}/)
  const darkTokens = extractBlockTokens(css, /\.dark\s*\{([^}]*--background:[^}]*)\}/)

  assert.equal(lightTokens["--shadow-color"], "220 22% 11%")
  assert.equal(darkTokens["--shadow-color"], "0 0% 0%")

  const alphaRe = /hsl\(var\(--shadow-color\)\s*\/\s*([\d.]+)\)/
  for (const key of SEMANTIC_SHADOW_KEYS) {
    const varName = `--shadow-${key}`
    const lightVal = lightTokens[varName]
    const darkVal = darkTokens[varName]

    assert.ok(lightVal, `Expected ${varName} in :root`)
    assert.ok(darkVal, `Expected ${varName} in .dark`)

    const lightAlphaMatch = lightVal.match(alphaRe)
    const darkAlphaMatch = darkVal.match(alphaRe)
    assert.ok(lightAlphaMatch, `Expected :root ${varName} to reference var(--shadow-color), got: ${lightVal}`)
    assert.ok(darkAlphaMatch, `Expected .dark ${varName} to reference var(--shadow-color), got: ${darkVal}`)

    const lightAlpha = Number.parseFloat(lightAlphaMatch[1])
    const darkAlpha = Number.parseFloat(darkAlphaMatch[1])
    assert.ok(
      darkAlpha > lightAlpha,
      `Expected .dark ${varName} opacity (${darkAlpha}) to exceed :root opacity (${lightAlpha})`,
    )
  }
})

test("tailwind.config.js exposes all semantic boxShadow utilities under theme.extend", () => {
  const configPath = path.resolve(__dirname, "..", "tailwind.config.js")
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const tailwindConfig = require(configPath) as {
    theme?: { extend?: { boxShadow?: Record<string, string> } }
  }
  const boxShadow = tailwindConfig.theme?.extend?.boxShadow
  assert.ok(boxShadow, "Expected theme.extend.boxShadow in tailwind.config.js")

  for (const key of SEMANTIC_SHADOW_KEYS) {
    assert.equal(
      boxShadow[key],
      `var(--shadow-${key})`,
      `Expected theme.extend.boxShadow["${key}"] to reference var(--shadow-${key})`,
    )
  }
})

test("components/ and app/ do not reference --foreground inside arbitrary shadow-[...] utilities", () => {
  const repoRoot = path.resolve(__dirname, "..")
  const files = [
    ...collectSourceFiles(path.join(repoRoot, "components")),
    ...collectSourceFiles(path.join(repoRoot, "app")),
  ]
  assert.ok(files.length > 0, "Expected to scan source files in app/ and components/")

  const forbiddenShadowRe = /shadow-\[[^\]]*var\(--foreground\)[^\]]*\]/g
  const violations: string[] = []
  for (const fullPath of files) {
    const relPath = path.relative(repoRoot, fullPath)
    const content = fs.readFileSync(fullPath, "utf8")
    const matches = content.match(forbiddenShadowRe)
    if (matches) {
      violations.push(`${relPath}: ${matches.join(", ")}`)
    }
  }

  assert.deepEqual(
    violations,
    [],
    `Found arbitrary shadow-[...] utilities referencing --foreground:\n${violations.join("\n")}`,
  )
})
