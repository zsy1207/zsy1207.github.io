import assert from "node:assert/strict"
import test from "node:test"
import { getContentLangAttribute, toBcp47LanguageTag } from "../lib/language"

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
