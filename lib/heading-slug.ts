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
  const counts = new Map<string, number>()

  return function nextSlug(text: string): string {
    const base = slugifyHeading(text)
    const seen = counts.get(base) ?? 0
    counts.set(base, seen + 1)
    return seen === 0 ? base : `${base}-${seen + 1}`
  }
}
