import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { RESUME_COPY } from "../content/academic"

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
  assert.match(printBlock, /background-image:\s*none\s*!important;/, "@media print must remove the .dark body radial gradient")
  assert.match(printBlock, /animation:\s*none\s*!important;/, "@media print must disable animations")
  assert.match(printBlock, /box-shadow:\s*none\s*!important;/, "@media print must disable box shadows")
})
