import assert from "node:assert/strict"
import { test } from "node:test"
import { runInNewContext } from "node:vm"
import { THEME_INIT_SCRIPT } from "../lib/theme-init"

function runBootstrap({
  storedTheme = null,
  storedLanguage = null,
  systemDark = false,
  reducedMotion = false,
  storageBlocked = false,
  pathname = "/",
  initialTitle = "Shiyang (Zephyr) Zhou",
}: {
  storedTheme?: string | null
  storedLanguage?: string | null
  systemDark?: boolean
  reducedMotion?: boolean
  storageBlocked?: boolean
  pathname?: string
  initialTitle?: string
}) {
  const classUpdates: { name: string; enabled: boolean }[] = []
  const attributes = new Map<string, string>()
  const timers: { fn: () => void; delay: number }[] = []
  const documentElement = {
    lang: "en",
    classList: {
      toggle(name: string, enabled: boolean) { classUpdates.push({ name, enabled }) },
    },
    hasAttribute(name: string) { return attributes.has(name) },
    setAttribute(name: string, value: string) { attributes.set(name, value) },
    removeAttribute(name: string) { attributes.delete(name) },
  }
  const doc = { documentElement, title: initialTitle }

  runInNewContext(THEME_INIT_SCRIPT, {
    localStorage: {
      getItem(key: string) {
        assert.ok(key === "theme" || key === "language", `unexpected localStorage key: ${key}`)
        if (storageBlocked) throw new Error("Storage unavailable")
        return key === "theme" ? storedTheme : storedLanguage
      },
      setItem() { throw new Error("Preference bootstrap must not overwrite a preference") },
    },
    matchMedia(query: string) {
      if (query === "(prefers-color-scheme: dark)") return { matches: systemDark }
      if (query === "(prefers-reduced-motion: reduce)") return { matches: reducedMotion }
      assert.fail(`unexpected matchMedia query: ${query}`)
    },
    setTimeout(fn: () => void, delay: number) {
      timers.push({ fn, delay })
      return timers.length
    },
    location: { pathname },
    document: doc,
  })

  assert.equal(classUpdates.length, 1)
  assert.equal(classUpdates[0].name, "dark")
  return {
    dark: classUpdates[0].enabled,
    motion: attributes.get("data-motion"),
    get lang() { return documentElement.lang },
    get title() { return doc.title },
    documentElement,
    attributes,
    timers,
  }
}

function initialTheme(stored: string | null, systemDark: boolean, storageBlocked = false) {
  return runBootstrap({ storedTheme: stored, systemDark, storageBlocked }).dark
}

test("saved dark preference is applied synchronously before hydration", () => {
  assert.equal(initialTheme("dark", false), true)
})

test("saved light preference overrides a dark operating-system preference", () => {
  assert.equal(initialTheme("light", true), false)
})

test("a missing preference follows the operating system", () => {
  assert.equal(initialTheme(null, true), true)
  assert.equal(initialTheme(null, false), false)
})

test("invalid stored values are ignored rather than treated as a theme", () => {
  assert.equal(initialTheme("invalid", true), true)
  assert.equal(initialTheme("invalid", false), false)
})

test("unavailable local storage does not break the first paint", () => {
  const result = runBootstrap({ storedTheme: null, storedLanguage: "zh", systemDark: true, storageBlocked: true })
  assert.equal(result.dark, true)
  assert.equal(result.lang, "en")
  assert.equal(result.attributes.has("data-lang-pending"), false)
  assert.equal(initialTheme(null, false, true), false)
})

test("saved zh language sets html[lang='zh-CN'] synchronously without data-lang-pending or failsafe timers", () => {
  const result = runBootstrap({ storedLanguage: "zh" })
  assert.equal(result.lang, "zh-CN")
  assert.equal(result.attributes.has("data-lang-pending"), false)
  assert.equal(result.timers.length, 0)
})

test("saved en, missing, or invalid language defaults to html[lang='en'] without masking paint", () => {
  for (const storedLanguage of ["en", null, "fr"]) {
    const result = runBootstrap({ storedLanguage, pathname: "/publications", initialTitle: "Publications · Shiyang (Zephyr) Zhou" })
    assert.equal(result.lang, "en")
    assert.equal(result.title, "Publications · Shiyang (Zephyr) Zhou")
    assert.equal(result.attributes.has("data-lang-pending"), false)
    assert.equal(result.timers.length, 0)
  }
})

test("saved zh language synchronously localizes document.title for static, blog, and 404 routes", () => {
  assert.equal(runBootstrap({ storedLanguage: "zh", pathname: "/" }).title, "周世扬")
  assert.equal(runBootstrap({ storedLanguage: "zh", pathname: "/publications" }).title, "出版物 · 周世扬")
  assert.equal(runBootstrap({ storedLanguage: "zh", pathname: "/publications/" }).title, "出版物 · 周世扬")
  assert.equal(
    runBootstrap({ storedLanguage: "zh", pathname: "/blogs/codex-remote-guide" }).title,
    "Codex APP 远程连接HPC指南 · 周世扬",
  )
  assert.equal(runBootstrap({ storedLanguage: "zh", pathname: "/missing-page" }).title, "页面不存在 · 周世扬")
})

test("data-motion is initialized synchronously before first paint for normal and reduced motion", () => {
  const normal = runBootstrap({ reducedMotion: false })
  assert.equal(normal.motion, "full")

  const reduced = runBootstrap({ reducedMotion: true })
  assert.equal(reduced.motion, "reduced")

  const blockedStorageReduced = runBootstrap({ reducedMotion: true, storageBlocked: true })
  assert.equal(blockedStorageReduced.motion, "reduced")

  const blockedStorageNormal = runBootstrap({ reducedMotion: false, storageBlocked: true })
  assert.equal(blockedStorageNormal.motion, "full")
})
