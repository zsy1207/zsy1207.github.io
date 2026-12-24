import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import ts from "typescript"

interface OpacityViolation {
  filePath: string
  line: number
  token: string
}

const MUTED_OPACITY_TOKEN_RE =
  /(?:^|[\s"'`])((?:[a-zA-Z0-9_[\]()>-]+:)*text-muted-foreground\/(\d+(?:\.\d+)?|\[[^\]]+\]))(?=[\s"'`]|$)/g

function isSubFullOpacity(rawOpacity: string): boolean {
  if (rawOpacity.startsWith("[") && rawOpacity.endsWith("]")) {
    const inner = rawOpacity.slice(1, -1).trim()
    if (inner.endsWith("%")) {
      const pct = Number.parseFloat(inner.slice(0, -1))
      return Number.isNaN(pct) || pct < 100
    }
    const num = Number.parseFloat(inner)
    return Number.isNaN(num) || num < 1
  }

  const pct = Number.parseFloat(rawOpacity)
  return Number.isNaN(pct) || pct < 100
}

function hasMarkerVariant(token: string): boolean {
  const prefixEnd = token.lastIndexOf("text-muted-foreground/")
  if (prefixEnd <= 0) return false
  const variants = token.slice(0, prefixEnd).split(":").filter(Boolean)
  return variants.includes("marker")
}

function hasAriaHiddenTrue(
  attributes: ts.JsxAttributes
): boolean {
  for (const prop of attributes.properties) {
    if (!ts.isJsxAttribute(prop)) continue
    if (prop.name.getText() !== "aria-hidden") continue
    const init = prop.initializer
    if (!init) return true
    if (ts.isStringLiteral(init) && init.text === "true") return true
    if (
      ts.isJsxExpression(init) &&
      init.expression &&
      init.expression.kind === ts.SyntaxKind.TrueKeyword
    ) {
      return true
    }
  }
  return false
}

const ALPHANUMERIC_RE = /[\p{L}\p{N}]/u

function expressionHasVisibleAlphanumericText(expr: ts.Expression): boolean {
  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
    return ALPHANUMERIC_RE.test(expr.text)
  }
  if (ts.isTemplateExpression(expr)) {
    if (ALPHANUMERIC_RE.test(expr.head.text)) return true
    return expr.templateSpans.some(
      (span) =>
        expressionHasVisibleAlphanumericText(span.expression) ||
        ALPHANUMERIC_RE.test(span.literal.text)
    )
  }
  if (ts.isNumericLiteral(expr)) {
    return true
  }
  if (ts.isParenthesizedExpression(expr)) {
    return expressionHasVisibleAlphanumericText(expr.expression)
  }
  return true
}

function jsxChildrenHaveAlphanumericText(
  children: ts.NodeArray<ts.JsxChild>
): boolean {
  for (const child of children) {
    if (ts.isJsxText(child)) {
      if (ALPHANUMERIC_RE.test(child.text)) return true
    } else if (ts.isJsxExpression(child)) {
      if (child.expression && expressionHasVisibleAlphanumericText(child.expression)) {
        return true
      }
    } else if (ts.isJsxElement(child)) {
      if (jsxChildrenHaveAlphanumericText(child.children)) return true
    } else if (ts.isJsxFragment(child)) {
      if (jsxChildrenHaveAlphanumericText(child.children)) return true
    }
  }
  return false
}

function isInsideDecorativeAriaHiddenElement(node: ts.Node): boolean {
  let current: ts.Node | undefined = node.parent
  while (current) {
    if (ts.isJsxSelfClosingElement(current)) {
      if (hasAriaHiddenTrue(current.attributes)) {
        return true
      }
    } else if (ts.isJsxOpeningElement(current)) {
      if (hasAriaHiddenTrue(current.attributes)) {
        return (
          !ts.isJsxElement(current.parent) ||
          !jsxChildrenHaveAlphanumericText(current.parent.children)
        )
      }
    } else if (ts.isJsxElement(current)) {
      if (hasAriaHiddenTrue(current.openingElement.attributes)) {
        return !jsxChildrenHaveAlphanumericText(current.children)
      }
    }
    current = current.parent
  }
  return false
}

function findMutedTextOpacityViolations(
  source: string,
  filePath: string
): OpacityViolation[] {
  const scriptKind = filePath.endsWith(".tsx")
    ? ts.ScriptKind.TSX
    : ts.ScriptKind.TS
  const sourceFile = ts.createSourceFile(
    filePath,
    source,
    ts.ScriptTarget.Latest,
    true,
    scriptKind
  )

  const violations: OpacityViolation[] = []

  function visit(node: ts.Node) {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      const text = node.text
      MUTED_OPACITY_TOKEN_RE.lastIndex = 0
      let match: RegExpExecArray | null
      while ((match = MUTED_OPACITY_TOKEN_RE.exec(text)) !== null) {
        const token = match[1]
        const rawOpacity = match[2]

        if (!isSubFullOpacity(rawOpacity)) continue
        if (hasMarkerVariant(token)) continue
        if (isInsideDecorativeAriaHiddenElement(node)) continue

        const { line } = sourceFile.getLineAndCharacterOfPosition(
          node.getStart(sourceFile)
        )
        violations.push({
          filePath,
          line: line + 1,
          token,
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
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      results.push(fullPath)
    }
  }
  return results
}

test("readable text in app/ and components/ does not use sub-100% opacity on text-muted-foreground", () => {
  const repoRoot = path.resolve(__dirname, "..")
  const scanDirs = [path.join(repoRoot, "app"), path.join(repoRoot, "components")]
  const files = scanDirs.flatMap(collectSourceFiles)
  assert.ok(files.length > 0, "Expected to scan source files in app/ and components/")

  const violations: OpacityViolation[] = []
  for (const fullPath of files) {
    const relPath = path.relative(repoRoot, fullPath)
    const source = fs.readFileSync(fullPath, "utf8")
    violations.push(...findMutedTextOpacityViolations(source, relPath))
  }

  assert.deepEqual(
    violations,
    [],
    `Found sub-100% opacity text-muted-foreground classes on readable text:\n${violations
      .map((v) => `  - ${v.filePath}:${v.line} (${v.token})`)
      .join("\n")}`
  )
})

test("guard rejects sub-100% opacity modifiers on readable text, placeholders, and aria-hidden alphanumeric text", () => {
  const sample = `
    export function Example() {
      return (
        <div>
          <p className="text-muted-foreground/85">Footer note</p>
          <input className="placeholder:text-muted-foreground/85" />
          <span className="text-muted-foreground/[0.85]">Arbitrary</span>
          <span className="dark:text-muted-foreground/70">Dark muted</span>
          <p
            aria-hidden={true}
            className="select-none text-5xl text-muted-foreground/35"
          >
            404
          </p>
        </div>
      )
    }
  `

  const violations = findMutedTextOpacityViolations(sample, "sample.tsx")
  assert.deepEqual(
    violations.map((v) => v.token),
    [
      "text-muted-foreground/85",
      "placeholder:text-muted-foreground/85",
      "text-muted-foreground/[0.85]",
      "dark:text-muted-foreground/70",
      "text-muted-foreground/35",
    ]
  )
})

test("guard allows aria-hidden decorative elements, list markers, and 100% opacity", () => {
  const sample = `
    export function Decorative() {
      return (
        <div>
          <span aria-hidden="true" className="text-muted-foreground/50">·</span>
          <svg aria-hidden="true" className="text-muted-foreground/50"><path d="M0 0" /></svg>
          <ul className="list-disc marker:text-muted-foreground/60">
            <li className="text-muted-foreground/100">Opaque</li>
            <li className="text-muted-foreground/[1]">Opaque decimal</li>
            <li className="text-muted-foreground/[100%]">Opaque percent</li>
          </ul>
        </div>
      )
    }
  `

  const violations = findMutedTextOpacityViolations(sample, "decorative.tsx")
  assert.deepEqual(violations, [])
})
