import assert from "node:assert/strict"
import test from "node:test"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { Bilingual } from "../components/bilingual"
import { LanguageProvider, useLanguagePruned } from "../context/language-context"
import { getContentLangAttribute, toBcp47LanguageTag } from "../lib/language"

;(globalThis as typeof globalThis & { React?: typeof React }).React = React

test("toBcp47LanguageTag maps site languages to valid BCP 47 tags", () => {
  assert.equal(toBcp47LanguageTag("en"), "en")
  assert.equal(toBcp47LanguageTag("zh"), "zh-CN")
})

test("getContentLangAttribute emits a BCP 47 tag only when content language differs from active language", () => {
  assert.equal(getContentLangAttribute("zh", "en"), "zh-CN")
  assert.equal(getContentLangAttribute("en", "zh"), "en")
  assert.equal(getContentLangAttribute("en", "en"), undefined)
  assert.equal(getContentLangAttribute("zh", "zh"), undefined)
})

test("getContentLangAttribute always emits an explicit BCP 47 tag before hydration (ready=false)", () => {
  assert.equal(getContentLangAttribute("en", "en", false), "en")
  assert.equal(getContentLangAttribute("zh", "en", false), "zh-CN")
  assert.equal(getContentLangAttribute("en", "zh", false), "en")
  assert.equal(getContentLangAttribute("zh", "zh", false), "zh-CN")
})

test("Bilingual SSR emits both language spans with stable class and lang attributes inside LanguageProvider", () => {
  const html = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(Bilingual, { en: "Hello", zh: "你好" }),
    ),
  )
  assert.equal(
    html,
    '<span class="lang-en" lang="en">Hello</span><span class="lang-zh" lang="zh-CN">你好</span>',
  )
})

test("useLanguagePruned throws outside LanguageProvider", () => {
  function Probe() {
    useLanguagePruned()
    return null
  }
  assert.throws(
    () => renderToStaticMarkup(React.createElement(Probe)),
    /useLanguagePruned requires LanguageProvider/,
  )
})
