import assert from "node:assert/strict"
import test from "node:test"
import { NEWS_ITEMS } from "../content/academic"
import { CANONICAL_STATIC_ROUTES, NAV_ITEMS } from "../content/navigation"
import { formatDate } from "../lib/format-date"

function normalizeText(text: string): string {
  return text.trim().replace(/[.。]+$/, "")
}

test("primary navigation stays within six items and includes Timeline (/news)", () => {
  assert.ok(NAV_ITEMS.length <= 6, `expected <= 6 nav items, got ${NAV_ITEMS.length}`)
  const timeline = NAV_ITEMS.find((item) => item.href === "/news")
  assert.deepEqual(timeline, {
    title: { en: "Timeline", zh: "时间线" },
    href: "/news",
  })
  assert.equal(
    NAV_ITEMS.some((item) => item.href === "/research"),
    false,
    "/research must not be present in NAV_ITEMS"
  )
})

test("timeline starts with the 2026 year-only publications milestone linking to /publications", () => {
  const latest = NEWS_ITEMS[0]
  assert.equal(latest.date, "2026")
  assert.match(latest.title.en, /three peer-reviewed climate studies/i)
  assert.match(latest.title.zh, /三篇气候研究论文/)
  assert.deepEqual(latest.link, {
    href: "/publications",
    label: { en: "View publications", zh: "查看出版物" },
  })
  assert.equal(NEWS_ITEMS[1].date, "2025-09-01")
})

test("no timeline item repeats its title verbatim as its body paragraph", () => {
  for (const item of NEWS_ITEMS) {
    if (!item.content) continue
    assert.notEqual(
      normalizeText(item.content.en),
      normalizeText(item.title.en),
      `${item.date} (en): body must not repeat title verbatim`
    )
    assert.notEqual(
      normalizeText(item.content.zh),
      normalizeText(item.title.zh),
      `${item.date} (zh): body must not repeat title verbatim`
    )
  }
})

test("formatDate formats YYYY, YYYY-MM, and YYYY-MM-DD dates in English and Chinese", () => {
  assert.equal(formatDate("2026", "en"), "2026")
  assert.equal(formatDate("2026", "zh"), "2026年")
  assert.equal(formatDate("2026-05", "en"), "May 2026")
  assert.equal(formatDate("2026-05", "zh"), "2026年5月")
  assert.equal(formatDate("2025-09-01", "en"), "September 1, 2025")
  assert.equal(formatDate("2025-09-01", "zh"), "2025年9月1日")
})

test("CANONICAL_STATIC_ROUTES matches indexable navigation routes and excludes /research", () => {
  assert.deepEqual(CANONICAL_STATIC_ROUTES, [
    "/",
    "/resume",
    "/publications",
    "/blogs",
    "/projects",
    "/news",
  ])
  assert.equal(
    CANONICAL_STATIC_ROUTES.includes("/research"),
    false,
    "canonical/sitemap route list must exclude legacy /research landing page"
  )
})

test("/research route metadata sets canonical to /resume and robots to noindex, follow", async () => {
  const { metadata } = await import("../app/(routes)/research/page")
  assert.equal(metadata.alternates?.canonical, "/resume")
  assert.deepEqual(metadata.robots, { index: false, follow: true })
})
