import type { ReactNode } from "react"

export type SyntaxTokenType =
  | "plain"
  | "comment"
  | "keyword"
  | "flag"
  | "string"
  | "variable"
  | "number"

export interface SyntaxToken {
  type: SyntaxTokenType
  value: string
}

const TOKEN_CLASS: Record<Exclude<SyntaxTokenType, "plain">, string> = {
  comment: "tok-comment",
  keyword: "tok-keyword",
  flag: "tok-flag",
  string: "tok-string",
  variable: "tok-variable",
  number: "tok-number",
}

const POWERSHELL_KEYWORDS = new Set([
  "if",
  "else",
  "elseif",
  "foreach",
  "for",
  "while",
  "do",
  "switch",
  "function",
  "param",
  "return",
  "try",
  "catch",
  "finally",
])

const BASH_KEYWORDS = new Set([
  "export",
  "local",
  "readonly",
  "if",
  "then",
  "else",
  "elif",
  "fi",
  "for",
  "in",
  "do",
  "done",
  "while",
  "case",
  "esac",
  "function",
  "return",
  "set",
  "unset",
])

const SSH_CONFIG_BOOLEANS = new Set(["yes", "no", "none", "auto", "ask", "always"])

function pushToken(tokens: SyntaxToken[], type: SyntaxTokenType, value: string) {
  if (!value) return
  const prev = tokens[tokens.length - 1]
  if (prev && prev.type === type) {
    prev.value += value
  } else {
    tokens.push({ type, value })
  }
}

function tokenizeShellLine(line: string, mode: "powershell" | "bash"): SyntaxToken[] {
  const tokens: SyntaxToken[] = []
  let i = 0
  let expectCommand = true

  while (i < line.length) {
    // Whitespace
    if (line[i] === " " || line[i] === "\t") {
      let j = i
      while (j < line.length && (line[j] === " " || line[j] === "\t")) j++
      pushToken(tokens, "plain", line.slice(i, j))
      i = j
      continue
    }

    // Comment (# to end of line, only at start or after whitespace)
    if (line[i] === "#" && (i === 0 || /\s/.test(line[i - 1]))) {
      pushToken(tokens, "comment", line.slice(i))
      break
    }

    // Quoted strings ("..." or '...')
    if (line[i] === '"' || line[i] === "'") {
      const quote = line[i]
      let j = i + 1
      while (j < line.length) {
        if (line[j] === "\\" && quote === '"' && j + 1 < line.length) {
          j += 2
          continue
        }
        if (line[j] === quote) {
          j++
          break
        }
        j++
      }
      pushToken(tokens, "string", line.slice(i, j))
      expectCommand = false
      i = j
      continue
    }

    // Pipe / logical operators reset command position
    if (
      line.startsWith("&&", i) ||
      line.startsWith("||", i) ||
      line[i] === "|" ||
      line[i] === ";"
    ) {
      const op = line.startsWith("&&", i) || line.startsWith("||", i) ? line.slice(i, i + 2) : line[i]
      pushToken(tokens, "plain", op)
      expectCommand = true
      i += op.length
      continue
    }

    // Variables ($env:USERPROFILE, $HOME, $SLURM_SUBMIT_DIR, ${VAR})
    if (line[i] === "$") {
      const varMatch =
        mode === "powershell"
          ? /^\$(?:[A-Za-z_][A-Za-z0-9_]*:[A-Za-z_][A-Za-z0-9_]*|[A-Za-z_][A-Za-z0-9_]*|\{[^}]+\})/.exec(
              line.slice(i),
            )
          : /^\$(?:\{[^}]+\}|[A-Za-z_][A-Za-z0-9_]*|[0-9@#?$!*_-])/.exec(line.slice(i))
      if (varMatch) {
        pushToken(tokens, "variable", varMatch[0])
        expectCommand = false
        i += varMatch[0].length
        continue
      }
    }

    // Read a single non-whitespace word (stopping before quotes/pipes/semicolons)
    let j = i
    while (
      j < line.length &&
      line[j] !== " " &&
      line[j] !== "\t" &&
      line[j] !== '"' &&
      line[j] !== "'" &&
      line[j] !== "|" &&
      line[j] !== ";" &&
      !line.startsWith("&&", j) &&
      !line.startsWith("||", j)
    ) {
      j++
    }
    const word = line.slice(i, j)
    i = j

    // Flags (--option, --option=val, -t, -StartupType)
    if (/^-{1,2}[A-Za-z][A-Za-z0-9_-]*(?:=.*)?$/.test(word) && !expectCommand) {
      const eqIdx = word.indexOf("=")
      if (eqIdx !== -1) {
        pushToken(tokens, "flag", word.slice(0, eqIdx))
        pushToken(tokens, "plain", "=")
        const rhs = word.slice(eqIdx + 1)
        if (/^\d+$/.test(rhs)) {
          pushToken(tokens, "number", rhs)
        } else {
          pushToken(tokens, "string", rhs)
        }
      } else {
        pushToken(tokens, "flag", word)
      }
      continue
    }

    // Bash variable assignment (e.g. http_proxy=http://127.0.0.1:1xxxx)
    if (mode === "bash") {
      const assignMatch = /^([A-Za-z_][A-Za-z0-9_]*)(=)(.*)$/.exec(word)
      if (assignMatch) {
        pushToken(tokens, "variable", assignMatch[1])
        pushToken(tokens, "plain", assignMatch[2])
        if (assignMatch[3]) {
          pushToken(tokens, "string", assignMatch[3])
        }
        expectCommand = false
        continue
      }
    }

    // Command or keyword at start of statement
    if (expectCommand) {
      const lower = word.toLowerCase()
      const keywords = mode === "powershell" ? POWERSHELL_KEYWORDS : BASH_KEYWORDS
      if (keywords.has(lower)) {
        pushToken(tokens, "keyword", word)
        // After `export` in bash, the next token is an assignment, not a command
        expectCommand = false
      } else if (/^[A-Za-z_][A-Za-z0-9._-]*$/.test(word)) {
        pushToken(tokens, "keyword", word)
        expectCommand = false
      } else {
        pushToken(tokens, "plain", word)
        expectCommand = false
      }
      continue
    }

    // Pure numbers (e.g. 700, 600, 22)
    if (/^\d+$/.test(word)) {
      pushToken(tokens, "number", word)
      continue
    }

    // Embedded $env: or $VAR inside a path word (e.g. $env:USERPROFILE\.ssh\id_ed25519)
    if (word.includes("$")) {
      const parts = word.split(/(\$(?:[A-Za-z_][A-Za-z0-9_]*:[A-Za-z_][A-Za-z0-9_]*|[A-Za-z_][A-Za-z0-9_]*))/g)
      for (const part of parts) {
        if (!part) continue
        if (part.startsWith("$")) {
          pushToken(tokens, "variable", part)
        } else {
          pushToken(tokens, "plain", part)
        }
      }
      continue
    }

    pushToken(tokens, "plain", word)
  }

  return tokens
}

function tokenizeSshConfigLine(line: string): SyntaxToken[] {
  const tokens: SyntaxToken[] = []
  const leadingMatch = /^(\s*)(.*)$/.exec(line)
  if (!leadingMatch) return [{ type: "plain", value: line }]
  const [, indent, rest] = leadingMatch
  if (indent) pushToken(tokens, "plain", indent)
  if (!rest) return tokens

  if (rest.startsWith("#")) {
    pushToken(tokens, "comment", rest)
    return tokens
  }

  const directiveMatch = /^([A-Za-z][A-Za-z0-9]*)(\s+)(.*)$/.exec(rest)
  if (!directiveMatch) {
    pushToken(tokens, "plain", rest)
    return tokens
  }

  const [, directive, space, value] = directiveMatch
  pushToken(tokens, "keyword", directive)
  pushToken(tokens, "plain", space)

  // Tokenize directive arguments
  let i = 0
  while (i < value.length) {
    if (value[i] === " " || value[i] === "\t") {
      let j = i
      while (j < value.length && (value[j] === " " || value[j] === "\t")) j++
      pushToken(tokens, "plain", value.slice(i, j))
      i = j
      continue
    }
    if (value[i] === '"') {
      let j = i + 1
      while (j < value.length && value[j] !== '"') j++
      if (j < value.length) j++
      pushToken(tokens, "string", value.slice(i, j))
      i = j
      continue
    }
    let j = i
    while (j < value.length && value[j] !== " " && value[j] !== "\t" && value[j] !== '"') j++
    const word = value.slice(i, j)
    i = j

    if (SSH_CONFIG_BOOLEANS.has(word.toLowerCase())) {
      pushToken(tokens, "flag", word)
    } else if (/^\d+(?::\d+)?$/.test(word) || /^\d+\.\d+\.\d+\.\d+(?::\d+)?$/.test(word)) {
      pushToken(tokens, "number", word)
    } else {
      pushToken(tokens, "string", word)
    }
  }

  return tokens
}

function tokenizeMarkdownInline(text: string): SyntaxToken[] {
  const tokens: SyntaxToken[] = []
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|<\/?[A-Za-z][^>]*>)/g
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      pushToken(tokens, "plain", text.slice(lastIndex, match.index))
    }
    const matched = match[0]
    if (matched.startsWith("`")) {
      pushToken(tokens, "flag", matched)
    } else if (matched.startsWith("**")) {
      pushToken(tokens, "keyword", matched)
    } else {
      pushToken(tokens, "variable", matched)
    }
    lastIndex = pattern.lastIndex
  }

  if (lastIndex < text.length) {
    pushToken(tokens, "plain", text.slice(lastIndex))
  }

  return tokens
}

function tokenizeMarkdown(code: string): SyntaxToken[][] {
  const lines = code.split("\n")
  const result: SyntaxToken[][] = []
  let nestedLang: string | null = null

  for (const line of lines) {
    const fenceMatch = /^(\s*)(`{3,}|~{3,})([A-Za-z0-9_-]*)(\s*)$/.exec(line)
    if (fenceMatch) {
      const [, indent, fence, lang, trailing] = fenceMatch
      const lineTokens: SyntaxToken[] = []
      if (indent) pushToken(lineTokens, "plain", indent)
      pushToken(lineTokens, "comment", fence)
      if (lang) pushToken(lineTokens, "variable", lang)
      if (trailing) pushToken(lineTokens, "plain", trailing)
      result.push(lineTokens)
      nestedLang = nestedLang ? null : lang.toLowerCase() || "plain"
      continue
    }

    if (nestedLang) {
      if (nestedLang === "bash" || nestedLang === "sh" || nestedLang === "shell") {
        result.push(tokenizeShellLine(line, "bash"))
      } else if (nestedLang === "powershell" || nestedLang === "ps1" || nestedLang === "pwsh") {
        result.push(tokenizeShellLine(line, "powershell"))
      } else if (nestedLang === "ssh-config" || nestedLang === "sshconfig") {
        result.push(tokenizeSshConfigLine(line))
      } else {
        result.push([{ type: "plain", value: line }])
      }
      continue
    }

    // Markdown headings
    if (/^\s*#{1,6}\s+/.test(line)) {
      result.push([{ type: "keyword", value: line }])
      continue
    }

    // Standalone XML/HTML-like tag lines (e.g. <extremely important>)
    if (/^\s*<\/?[A-Za-z][^>]*>\s*$/.test(line)) {
      result.push([{ type: "variable", value: line }])
      continue
    }

    // List item marker (- or *)
    const listMatch = /^(\s*)([-*+]|\d+\.)(\s+)(.*)$/.exec(line)
    if (listMatch) {
      const [, indent, marker, space, content] = listMatch
      const lineTokens: SyntaxToken[] = []
      if (indent) pushToken(lineTokens, "plain", indent)
      pushToken(lineTokens, "number", marker)
      pushToken(lineTokens, "plain", space)
      for (const tok of tokenizeMarkdownInline(content)) {
        pushToken(lineTokens, tok.type, tok.value)
      }
      result.push(lineTokens)
      continue
    }

    result.push(tokenizeMarkdownInline(line))
  }

  return result
}

export function tokenizeCode(code: string, language?: string): SyntaxToken[][] {
  const normalized = language?.trim().toLowerCase() ?? ""

  if (normalized === "powershell" || normalized === "ps1" || normalized === "pwsh") {
    return code.split("\n").map((line) => tokenizeShellLine(line, "powershell"))
  }

  if (normalized === "bash" || normalized === "sh" || normalized === "shell" || normalized === "zsh") {
    return code.split("\n").map((line) => tokenizeShellLine(line, "bash"))
  }

  if (normalized === "ssh-config" || normalized === "sshconfig") {
    return code.split("\n").map((line) => tokenizeSshConfigLine(line))
  }

  if (normalized === "md" || normalized === "markdown") {
    return tokenizeMarkdown(code)
  }

  return code.split("\n").map((line) => [{ type: "plain", value: line }])
}

export function renderHighlightedCode(code: string, language?: string): ReactNode {
  const normalized = language?.trim().toLowerCase() ?? ""
  if (!normalized) return code

  const lines = tokenizeCode(code, normalized)
  const hasStyledTokens = lines.some((line) => line.some((token) => token.type !== "plain"))
  if (!hasStyledTokens) return code

  const nodes: ReactNode[] = []
  let plainBuffer = ""
  let spanKey = 0

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const lineTokens = lines[lineIndex]
    for (const token of lineTokens) {
      if (token.type === "plain") {
        plainBuffer += token.value
      } else {
        if (plainBuffer) {
          nodes.push(plainBuffer)
          plainBuffer = ""
        }
        nodes.push(
          <span key={spanKey++} className={TOKEN_CLASS[token.type]}>
            {token.value}
          </span>,
        )
      }
    }
    if (lineIndex < lines.length - 1) {
      plainBuffer += "\n"
    }
  }

  if (plainBuffer) {
    nodes.push(plainBuffer)
  }

  return nodes
}
