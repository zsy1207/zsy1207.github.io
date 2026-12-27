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
  /(?:^|[\s"'`])((?:(?:\[[^\]]+\]|[a-zA-Z0-9_()>-]+):)*text-muted-foreground\/(\d+(?:\.\d+)?|\[[^\]]+\]))(?=[\s"'`]|$)/g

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

function splitVariants(prefix: string): string[] {
  return prefix.match(/(?:\[[^\]]+\]|[^:]+)/g) ?? []
}

function hasMarkerVariant(token: string): boolean {
  const prefixEnd = token.lastIndexOf("text-muted-foreground/")
  if (prefixEnd <= 0) return false
  const variants = splitVariants(token.slice(0, prefixEnd))
  return variants.some(
    (variant) => variant === "marker" || variant === "[&>li::marker]"
  )
}

function isOnUnorderedListElement(node: ts.Node): boolean {
  let current: ts.Node | undefined = node.parent
  while (current) {
    if (ts.isJsxOpeningElement(current) || ts.isJsxSelfClosingElement(current)) {
      return ts.isIdentifier(current.tagName) && current.tagName.text === "ul"
    }
    if (ts.isJsxElement(current)) {
      return false
    }
    current = current.parent
  }
  return false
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

function decodeJsxText(raw: string): string {
  return raw
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const cp = Number.parseInt(hex, 16)
      return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : ""
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const cp = Number.parseInt(dec, 10)
      return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : ""
    })
    .replace(/&[a-zA-Z][a-zA-Z0-9]*;/g, "")
}

function expressionHasProvableAlphanumericText(expr: ts.Expression): boolean {
  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
    return ALPHANUMERIC_RE.test(expr.text)
  }
  if (ts.isTemplateExpression(expr)) {
    if (ALPHANUMERIC_RE.test(expr.head.text)) return true
    return expr.templateSpans.some(
      (span) =>
        expressionHasProvableAlphanumericText(span.expression) ||
        ALPHANUMERIC_RE.test(span.literal.text)
    )
  }
  if (ts.isNumericLiteral(expr) || ts.isBigIntLiteral(expr)) {
    return true
  }
  if (
    ts.isParenthesizedExpression(expr) ||
    ts.isAsExpression(expr) ||
    ts.isSatisfiesExpression(expr) ||
    ts.isNonNullExpression(expr)
  ) {
    return expressionHasProvableAlphanumericText(expr.expression)
  }
  if (ts.isConditionalExpression(expr)) {
    return (
      expressionHasProvableAlphanumericText(expr.whenTrue) ||
      expressionHasProvableAlphanumericText(expr.whenFalse)
    )
  }
  if (ts.isBinaryExpression(expr)) {
    const op = expr.operatorToken.kind
    if (op === ts.SyntaxKind.AmpersandAmpersandToken) {
      return expressionHasProvableAlphanumericText(expr.right)
    }
    if (
      op === ts.SyntaxKind.BarBarToken ||
      op === ts.SyntaxKind.QuestionQuestionToken
    ) {
      return (
        expressionHasProvableAlphanumericText(expr.left) ||
        expressionHasProvableAlphanumericText(expr.right)
      )
    }
  }
  if (ts.isJsxElement(expr) || ts.isJsxFragment(expr)) {
    return jsxChildrenHaveProvableAlphanumericText(expr.children)
  }
  return false
}

function jsxChildrenHaveProvableAlphanumericText(
  children: ts.NodeArray<ts.JsxChild>
): boolean {
  for (const child of children) {
    if (ts.isJsxText(child)) {
      if (ALPHANUMERIC_RE.test(decodeJsxText(child.text))) return true
    } else if (ts.isJsxExpression(child)) {
      if (
        child.expression &&
        expressionHasProvableAlphanumericText(child.expression)
      ) {
        return true
      }
    } else if (ts.isJsxElement(child) || ts.isJsxFragment(child)) {
      if (jsxChildrenHaveProvableAlphanumericText(child.children)) return true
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
          !jsxChildrenHaveProvableAlphanumericText(current.parent.children)
        )
      }
    } else if (ts.isJsxElement(current)) {
      if (hasAriaHiddenTrue(current.openingElement.attributes)) {
        return !jsxChildrenHaveProvableAlphanumericText(current.children)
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
        if (hasMarkerVariant(token) && isOnUnorderedListElement(node)) continue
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

test("guard rejects sub-100% opacity modifiers on readable text, placeholders, ordered list markers, and aria-hidden alphanumeric text", () => {
  const sample = `
    export function Example() {
      return (
        <div>
          <p className="text-muted-foreground/85">Footer note</p>
          <input className="placeholder:text-muted-foreground/85" />
          <span className="text-muted-foreground/[0.85]">Arbitrary</span>
          <span className="dark:text-muted-foreground/70">Dark muted</span>
          <ol className="list-decimal marker:text-muted-foreground/60">
            <li>Step one</li>
          </ol>
          <ol className="list-decimal [&>li::marker]:text-muted-foreground/60">
            <li>Scoped ordered step</li>
          </ol>
          <ul className="list-disc [&>li::marker]:text-muted-foreground/60 [&>li]:text-muted-foreground/60">
            <li>
              Parent
              <ol className="list-decimal dark:[&>li::marker]:text-muted-foreground/60">
                <li>Nested step</li>
              </ol>
            </li>
          </ul>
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
      "marker:text-muted-foreground/60",
      "[&>li::marker]:text-muted-foreground/60",
      "[&>li]:text-muted-foreground/60",
      "dark:[&>li::marker]:text-muted-foreground/60",
      "text-muted-foreground/35",
    ]
  )
})

test("guard allows aria-hidden decorative elements, unordered list markers, and 100% opacity", () => {
  const sample = `
    export function Decorative({ active }: { active: boolean }) {
      return (
        <div>
          <span aria-hidden="true" className="text-muted-foreground/50">·</span>
          <span aria-hidden="true" className="text-muted-foreground/50">&middot;</span>
          <span aria-hidden="true" className="text-muted-foreground/50">&#183;</span>
          <span aria-hidden="true" className="text-muted-foreground/50">{active ? <Moon /> : <Sun />}</span>
          <span aria-hidden="true" className="text-muted-foreground/50">{false}</span>
          <svg aria-hidden="true" className="text-muted-foreground/50"><path d="M0 0" /></svg>
          <ul className="list-disc [&>li::marker]:text-muted-foreground/60">
            <li className="text-muted-foreground/100">Opaque</li>
            <li className="text-muted-foreground/[1]">Opaque decimal</li>
            <li className="text-muted-foreground/[100%]">Opaque percent</li>
          </ul>
          <ul className="list-disc marker:text-muted-foreground/50">
            <li>Flat unordered bullet</li>
          </ul>
          <ol className="list-decimal [&>li::marker]:text-muted-foreground">
            <li>Full opacity ordered marker</li>
          </ol>
        </div>
      )
    }
  `

  const violations = findMutedTextOpacityViolations(sample, "decorative.tsx")
  assert.deepEqual(violations, [])
})
