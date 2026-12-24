/**
 * Generates deterministic URL-safe heading slug IDs supporting both Latin and CJK text.
 */
export function slugifyHeading(text: string): string {
  const normalized = text
    .trim()
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}_\s-]/gu, " ")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "")

  return normalized || "section"
}

export function createHeadingSlugger() {
  const usedIds = new Set<string>()

  return function nextSlug(text: string): string {
    const base = slugifyHeading(text)
    if (!usedIds.has(base)) {
      usedIds.add(base)
      return base
    }

    let suffix = 2
    let candidate = `${base}-${suffix}`
    while (usedIds.has(candidate)) {
      suffix += 1
      candidate = `${base}-${suffix}`
    }

    usedIds.add(candidate)
    return candidate
  }
}
