import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"

export interface BlogHeading {
  id: string
  text: string
  level: 2 | 3 | 4
}

interface HastNode {
  type?: string
  tagName?: string
  value?: string
  properties?: Record<string, unknown>
  children?: HastNode[]
}

export function slugifyHeading(text: string): string {
  const normalized = text
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")

  return normalized || "section"
}

export function createHeadingSlugger(reservedIds?: Iterable<string>) {
  const used = new Set<string>()
  if (reservedIds) {
    for (const id of reservedIds) {
      const trimmed = id.trim()
      if (trimmed) {
        used.add(trimmed)
      }
    }
  }

  return (text: string): string => {
    const base = slugifyHeading(text)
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

function mapHeadingTagLevel(tagName: string | undefined): 2 | 3 | 4 | null {
  if (tagName === "h2" || tagName === "h5") return 2
  if (tagName === "h3") return 3
  if (tagName === "h4") return 4
  return null
}

function getExistingId(properties: Record<string, unknown> | undefined): string | null {
  const rawId = properties?.id
  if (typeof rawId === "string") {
    const trimmed = rawId.trim()
    return trimmed || null
  }
  if (typeof rawId === "number") {
    return String(rawId)
  }
  return null
}

function hasSrOnlyClass(className: unknown): boolean {
  if (Array.isArray(className)) {
    return className.some((item) => String(item).split(/\s+/).includes("sr-only"))
  }
  if (typeof className === "string") {
    return className.split(/\s+/).includes("sr-only")
  }
  return false
}

function extractHastText(node: HastNode): string {
  if ((node.type === "text" || node.type === "raw") && typeof node.value === "string") {
    return node.value
  }
  if (Array.isArray(node.children)) {
    return node.children.map(extractHastText).join("")
  }
  return ""
}

export function rehypeBlogHeadings(headings?: BlogHeading[]) {
  return function transform(tree: HastNode) {
    const reservedIds = new Set<string>()

    function collectExistingIds(node: HastNode) {
      if (node.type === "element") {
        const existingId = getExistingId(node.properties)
        if (existingId) {
          reservedIds.add(existingId)
        }
      }

      if (Array.isArray(node.children)) {
        for (const child of node.children) {
          collectExistingIds(child)
        }
      }
    }

    collectExistingIds(tree)

    const slugger = createHeadingSlugger(reservedIds)

    function assignHeadingIds(node: HastNode) {
      if (node.type === "element") {
        const level = mapHeadingTagLevel(node.tagName)
        if (level !== null) {
          const properties = node.properties ?? {}
          const existingId = getExistingId(properties)
          if (!existingId && !hasSrOnlyClass(properties.className)) {
            const text = extractHastText(node).trim()
            if (text) {
              const id = slugger(text)
              node.properties = { ...properties, id }
              headings?.push({ id, text, level })
            }
          }
          return
        }
      }

      if (Array.isArray(node.children)) {
        for (const child of node.children) {
          assignHeadingIds(child)
        }
      }
    }

    assignHeadingIds(tree)
  }
}

export function extractBlogHeadings(markdown: string): BlogHeading[] {
  const headings: BlogHeading[] = []
  ReactMarkdown({
    children: markdown,
    remarkPlugins: [remarkGfm],
    rehypePlugins: [[rehypeBlogHeadings, headings]],
  })
  return headings
}
