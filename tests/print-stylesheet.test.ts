import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { PageHeader } from "../components/page-header"
import { ResumePage } from "../components/pages/resume-page"
import { RESUME_COPY } from "../content/academic"
import { LanguageProvider } from "../context/language-context"

// tsconfig.json uses "jsx": "preserve" without React imports in .tsx components.
;(globalThis as unknown as { React: typeof React }).React = React

test("RESUME_COPY.fudanPeriod uses explicit ongoing labels without dangling hyphens", () => {
  assert.equal(RESUME_COPY.fudanPeriod.en, "Sep 2025 - Present")
  assert.equal(RESUME_COPY.fudanPeriod.zh, "2025年09月 - 至今")
  assert.doesNotMatch(RESUME_COPY.fudanPeriod.en, /-\s*$/)
  assert.doesNotMatch(RESUME_COPY.fudanPeriod.zh, /-\s*$/)
})

test("app/globals.css defines @media print with @page margins, light token resets, and gradient/shadow removal", () => {
  const css = fs.readFileSync(path.join(process.cwd(), "app", "globals.css"), "utf8")
  const printStart = css.indexOf("@media print")
  assert.ok(printStart !== -1, "app/globals.css must define a @media print block")
  const printBlock = css.slice(printStart)

  assert.match(printBlock, /@page\s*\{[^}]*margin:/, "@media print must set @page margins")
  assert.match(printBlock, /:root,\s*\.dark\s*\{/, "@media print must reset both :root and .dark custom properties")
  assert.match(printBlock, /--background:\s*0 0% 100%;/, "@media print must force white --background")
  assert.match(printBlock, /--body-foreground:\s*220 16% 26%;/, "@media print must reset --body-foreground for light ink on white")
  assert.match(printBlock, /--rule-subtle:\s*216 14% 93\.5%;/, "@media print must reset --rule-subtle for light print hairlines")
  assert.match(printBlock, /--rule:\s*216 14% 91\.5%;/, "@media print must reset --rule for light print hairlines")
  assert.match(printBlock, /--rule-strong:\s*216 14% 87%;/, "@media print must reset --rule-strong for light print hairlines")
  assert.match(printBlock, /background-image:\s*none\s*!important;/, "@media print must remove the .dark body radial gradient")
  assert.match(printBlock, /animation:\s*none\s*!important;/, "@media print must disable animations")
  assert.match(printBlock, /box-shadow:\s*none\s*!important;/, "@media print must disable box shadows")
})

test("ResumePage hides PageHeader in print, removes duplicate print header rule, and localizes contact colons", () => {
  const html = renderToStaticMarkup(
    React.createElement(LanguageProvider, null, React.createElement(ResumePage)),
  )

  const printHeaderMatch = html.match(/<div data-testid="resume-print-header" class="([^"]+)">/)
  assert.ok(printHeaderMatch, "ResumePage must render resume-print-header")
  const printHeaderClasses = printHeaderMatch[1].split(/\s+/)
  assert.ok(printHeaderClasses.includes("hidden"), "resume-print-header must be hidden on screen")
  assert.ok(printHeaderClasses.includes("pb-6"), "resume-print-header must use pb-6 spacing")
  assert.ok(printHeaderClasses.includes("print:block"), "resume-print-header must display in print")
  assert.ok(!printHeaderClasses.includes("border-b"), "resume-print-header must not render a duplicate bottom border")
  assert.ok(!printHeaderClasses.includes("mb-6"), "resume-print-header must not add dead margin above the first section")

  assert.equal(
    html.match(/<h1\b/g)?.length,
    1,
    "ResumePage must render exactly one semantic <h1> shared across screen and print media",
  )

  const pageHeaderMatch = html.match(/<div class="([^"]*mb-8[^"]*)"><div class="min-w-0"><h1 class="([^"]+)">([\s\S]*?)<\/h1>/)
  assert.ok(pageHeaderMatch, "ResumePage must render PageHeader around <h1>")
  assert.ok(
    pageHeaderMatch[1].split(/\s+/).includes("print:mb-0"),
    "ResumePage PageHeader must collapse bottom margin in print",
  )
  const h1Classes = pageHeaderMatch[2].split(/\s+/)
  assert.ok(h1Classes.includes("leading-display"), "ResumePage <h1> must keep leading-display")
  assert.ok(h1Classes.includes("print:text-[1.75rem]"), "ResumePage <h1> must scale to 1.75rem in print")
  assert.match(
    pageHeaderMatch[3],
    /<span class="print:hidden">[\s\S]*?Resume[\s\S]*?简历[\s\S]*?<\/span><span class="hidden print:inline">[\s\S]*?Shiyang \(Zephyr\) Zhou[\s\S]*?周世扬[\s\S]*?<\/span>/,
    "ResumePage <h1> must hide the web title in print and reveal the localized candidate name in print",
  )
  assert.ok(
    html.indexOf(pageHeaderMatch[0]) < html.indexOf(printHeaderMatch[0]),
    "PageHeader <h1> must precede resume-print-header affiliation and contact metadata",
  )

  assert.match(
    html,
    /<span class="lang-en" lang="en">Email: <\/span><span class="lang-zh" lang="zh-CN">邮箱：<\/span><\/span><a href="mailto:zhoushiyang1207@outlook\.com"/,
    "Email contact label must localize colon separator to ': ' (EN) and '：' (ZH)",
  )
  assert.match(
    html,
    /<span class="lang-en" lang="en">GitHub: <\/span><span class="lang-zh" lang="zh-CN">GitHub：<\/span><\/span><a href="https:\/\/github\.com\/zsy1207"/,
    "GitHub contact label must localize colon separator to ': ' (EN) and '：' (ZH)",
  )
  assert.doesNotMatch(
    html,
    /邮箱:\s*/,
    "Chinese contact labels must not render an ASCII colon",
  )

  const defaultHeaderHtml = renderToStaticMarkup(
    React.createElement(PageHeader, { title: "Publications" }),
  )
  assert.doesNotMatch(
    defaultHeaderHtml,
    /print:hidden/,
    "PageHeader must not add print:hidden when className is omitted",
  )
})
