import assert from "node:assert/strict"
import test from "node:test"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { HomePage } from "../components/pages/home-page"
import { LanguageProvider } from "../context/language-context"

;(globalThis as typeof globalThis & { React?: typeof React }).React = React

test("HomePage SSR emits a single /photo.webp img with language-tagged aria-labelledby instead of untagged English alt", () => {
  const html = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(HomePage),
    ),
  )

  const imgMatches = Array.from(html.matchAll(/<img\b[^>]*src="\/photo\.webp"[^>]*>/g))
  assert.equal(imgMatches.length, 1, `expected exactly one /photo.webp <img> to avoid duplicate requests: ${html}`)

  const imgTag = imgMatches[0][0]
  assert.doesNotMatch(imgTag, /\balt="Shiyang Zhou"/, `avatar must not emit untagged English alt in SSR: ${imgTag}`)
  assert.match(imgTag, /\balt=""/, `avatar must use empty alt before hydration so aria-labelledby supplies the localized name: ${imgTag}`)
  assert.match(imgTag, /\brole="img"/, `avatar must preserve role="img" while alt="" before hydration: ${imgTag}`)

  const labelledByMatch = imgTag.match(/\baria-labelledby="([^"]+)"/)
  assert.ok(labelledByMatch, `avatar must reference a localized sr-only label via aria-labelledby: ${imgTag}`)
  const labelId = labelledByMatch[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  assert.match(
    html,
    new RegExp(
      `<span id="${labelId}" class="sr-only"><span class="lang-en" lang="en">Shiyang Zhou</span><span class="lang-zh" lang="zh-CN">周世扬</span></span>`,
    ),
  )
})
