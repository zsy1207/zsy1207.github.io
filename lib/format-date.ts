import type { Language } from "@/content/types"

// Content dates are calendar days (YYYY-MM-DD), months (YYYY-MM), or years
// (YYYY). Format them in UTC so the visitor's time zone cannot shift the date.
const YEAR_RE = /^\d{4}$/
const YEAR_MONTH_RE = /^\d{4}-\d{2}$/

export function formatDate(date: string, language: Language) {
  if (YEAR_RE.test(date)) {
    return language === "en" ? date : `${date}年`
  }
  const isYearMonth = YEAR_MONTH_RE.test(date)
  return new Date(date).toLocaleDateString(language === "en" ? "en-US" : "zh-CN", {
    year: "numeric",
    month: "long",
    ...(isYearMonth ? {} : { day: "numeric" }),
    timeZone: "UTC",
  })
}
