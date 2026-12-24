import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import test from "node:test"
import { SWITCH_THUMB, SWITCH_TRACK } from "../components/theme-toggle"

test("SWITCH_TRACK and SWITCH_THUMB use proportional rem and percentage geometry without fixed pixel dimensions", () => {
  assert.match(SWITCH_TRACK, /\bh-7\b/, "SWITCH_TRACK uses rem-based height (h-7)")
  assert.match(SWITCH_THUMB, /\binset-y-0\.5\b/, "SWITCH_THUMB uses rem vertical insets (inset-y-0.5)")
  assert.match(SWITCH_THUMB, /\bleft-0\.5\b/, "SWITCH_THUMB uses rem left inset (left-0.5)")
  assert.match(SWITCH_THUMB, /\bw-\[calc\(50%-0\.125rem\)\]/, "SWITCH_THUMB spans half the inner track width minus inset")

  for (const forbidden of ["left-[2px]", "top-[2px]", "h-[22px]", "w-[22px]", "w-[41px]", "translate-x-[24px]", "translate-x-[41px]"]) {
    assert.equal(SWITCH_THUMB.includes(forbidden), false, `SWITCH_THUMB must not contain fixed-pixel token ${forbidden}`)
    assert.equal(SWITCH_TRACK.includes(forbidden), false, `SWITCH_TRACK must not contain fixed-pixel token ${forbidden}`)
  }
})

test("pre-hydration language thumb rule in app/globals.css uses proportional translation", () => {
  const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8")
  assert.match(css, /html:lang\(zh-CN\)\s+\.lang-switch-thumb\s*\{[^}]*transform:\s*translateX\(100%\)/)
  assert.equal(css.includes("translateX(41px)"), false, "app/globals.css must not hardcode translateX(41px)")
})
