import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import test from "node:test"
import { SWITCH_BUTTON, SWITCH_THUMB, SWITCH_TRACK } from "../components/theme-toggle"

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

test("ThemeToggle and LanguageSwitcher delegate 2px focus rings to 28px pills while keeping 44px hit targets and 200ms thumb motion", () => {
  assert.match(SWITCH_BUTTON, /\bh-11\b/, "SWITCH_BUTTON preserves 44px hit target height")
  assert.doesNotMatch(SWITCH_BUTTON, /\bfocus-ring\b/, "SWITCH_BUTTON delegates focus ring to SWITCH_TRACK")
  assert.match(SWITCH_BUTTON, /\bfocus-visible:\[outline:none\]/, "SWITCH_BUTTON suppresses outer outline in normal and forced-colors modes")

  const themeSource = readFileSync(join(process.cwd(), "components/theme-toggle.tsx"), "utf8")
  assert.match(themeSource, /group-focus-visible:\[outline:2px_solid_hsl\(var\(--ring\)\)\]/)
  assert.match(themeSource, /group-focus-visible:outline-offset-2/)
  assert.match(themeSource, /group-focus-visible:forced-colors:\[outline-color:Highlight\]/)
  assert.match(themeSource, /\bduration-200\b/, "ThemeToggle thumb uses --motion-normal (200ms)")
  assert.equal(themeSource.includes("duration-[180ms]"), false, "ThemeToggle must not use 180ms thumb transition")

  const langSource = readFileSync(join(process.cwd(), "components/language-switcher.tsx"), "utf8")
  assert.match(langSource, /\bh-11\b.*\bmin-w-11\b/, "LANGUAGE_BUTTON preserves 44x44px hit target")
  assert.doesNotMatch(langSource, /\bfocus-ring\b/, "LANGUAGE_BUTTON delegates focus ring to inner segment span")
  assert.match(langSource, /\bfocus-visible:\[outline:none\]/, "LANGUAGE_BUTTON suppresses outer outline in normal and forced-colors modes")
  assert.match(langSource, /\bh-7\b.*\brounded-full\b.*group-focus-visible:\[outline:2px_solid_hsl\(var\(--ring\)\)\]/)
  assert.match(langSource, /group-focus-visible:outline-offset-2/)
  assert.match(langSource, /group-focus-visible:forced-colors:\[outline-color:Highlight\]/)
  assert.match(langSource, /\blang-switch-thumb\b/)
  assert.match(langSource, /\blang-switch-en\b/)
  assert.match(langSource, /\blang-switch-zh\b/)
})

test("pre-hydration language thumb rule in app/globals.css uses proportional translation", () => {
  const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8")
  assert.match(css, /html:lang\(zh-CN\)\s+\.lang-switch-thumb\s*\{[^}]*transform:\s*translateX\(100%\)/)
  assert.equal(css.includes("translateX(41px)"), false, "app/globals.css must not hardcode translateX(41px)")
})
