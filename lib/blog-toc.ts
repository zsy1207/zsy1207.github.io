export interface BlogHeading {
  id: string
  text: string
  level: 2 | 3 | 4
}

export function slugifyHeading(text: string): string {
  return text
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
}

export function createHeadingSlugger() {
  const used = new Set<string>()

  return (text: string): string => {
    const base = slugifyHeading(text) || "section"
    if (!used.has(base)) {
      used.add(base)
      return base
    }

    let suffix = 2
    while (used.has(`${base}-${suffix}`)) {
      suffix += 1
    }
    const unique = `${base}-${suffix}`
    used.add(unique)
    return unique
  }
}

function stripInlineMarkdown(raw: string): string {
  return raw
    .replace(/\s+#+\s*$/, "")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/(\*\*|__|~~)(.*?)\1/g, "$2")
    .replace(/(^|[^\w])\*([^*]+)\*(?=[^\w]|$)/g, "$1$2")
    .replace(/(^|[^\w])_([^_]+)_(?=[^\w]|$)/g, "$1$2")
    .replace(/\\([!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~])/g, "$1")
    .trim()
}

function mapHeadingLevel(hashes: number): 2 | 3 | 4 {
  if (hashes === 2 || hashes === 5) return 2
  if (hashes === 3) return 3
  return 4
}

export function extractBlogHeadings(markdown: string): BlogHeading[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n")
  const slugger = createHeadingSlugger()
  const headings: BlogHeading[] = []

  let fenceChar: "`" | "~" | null = null
  let fenceLength = 0

  for (const line of lines) {
    if (fenceChar) {
      const closeMatch = line.match(/^\s{0,3}(`{3,}|~{3,})\s*$/)
      if (closeMatch && closeMatch[1][0] === fenceChar && closeMatch[1].length >= fenceLength) {
        fenceChar = null
        fenceLength = 0
      }
      continue
    }

    const openMatch = line.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/)
    if (openMatch) {
      const marker = openMatch[1]
      const info = openMatch[2]
      if (marker[0] === "~" || !info.includes("`")) {
        fenceChar = marker[0] as "`" | "~"
        fenceLength = marker.length
        continue
      }
    }

    const headingMatch = line.match(/^\s{0,3}(#{2,5})\s+(.+?)\s*$/)
    if (!headingMatch) continue

    const text = stripInlineMarkdown(headingMatch[2])
    if (!text) continue

    headings.push({
      id: slugger(text),
      text,
      level: mapHeadingLevel(headingMatch[1].length),
    })
  }

  return headings
}
