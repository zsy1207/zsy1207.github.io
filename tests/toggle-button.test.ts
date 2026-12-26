import assert from "node:assert/strict"
import test from "node:test"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { CodeBlock } from "../components/blog-posts/code-block"
import { ToggleButton, buildToggleAriaLabel } from "../components/ui/toggle-button"
import { LanguageProvider } from "../context/language-context"

;(globalThis as typeof globalThis & { React?: typeof React }).React = React

test("buildToggleAriaLabel keeps visible label as a contiguous prefix", () => {
  assert.equal(buildToggleAriaLabel("Wrap", "powershell code lines"), "Wrap powershell code lines")
  assert.equal(buildToggleAriaLabel("换行", "powershell 代码", "："), "换行：powershell 代码")
  assert.equal(buildToggleAriaLabel("Zoom"), "Zoom")
  assert.equal(buildToggleAriaLabel("放大", "   "), "放大")
  assert.equal(buildToggleAriaLabel("  Wrap  ", "  bash code lines  "), "Wrap bash code lines")
  assert.ok(buildToggleAriaLabel("Wrap", "bash code lines").startsWith("Wrap"))
  assert.ok(buildToggleAriaLabel("换行", "bash 代码", "：").startsWith("换行"))
})

test("ToggleButton renders static aria-label prefixed with visibleText and omits aria-label when no detail is provided", () => {
  const extendedHtml = renderToStaticMarkup(
    React.createElement(ToggleButton, {
      pressed: true,
      label: "Wrap",
      visibleText: "Wrap",
      accessibleDetail: "bash code lines",
      pressedClassName: "is-pressed",
      unpressedClassName: "is-unpressed",
    }),
  )
  assert.match(extendedHtml, /\btype="button"/)
  assert.match(extendedHtml, /\baria-pressed="true"/)
  assert.match(extendedHtml, /\baria-label="Wrap bash code lines"/)
  assert.match(extendedHtml, /\bis-pressed\b/)
  assert.doesNotMatch(extendedHtml, /\bis-unpressed\b/)
  assert.match(extendedHtml, /<span>Wrap<\/span>/)

  const plainHtml = renderToStaticMarkup(
    React.createElement(ToggleButton, {
      pressed: false,
      label: "Zoom",
      pressedClassName: "is-pressed",
      unpressedClassName: "is-unpressed",
    }),
  )
  assert.match(plainHtml, /\baria-pressed="false"/)
  assert.doesNotMatch(plainHtml, /\baria-label=/)
  assert.match(plainHtml, /\bis-unpressed\b/)
  assert.match(plainHtml, /<span>Zoom<\/span>/)

  const preHydrationHtml = renderToStaticMarkup(
    React.createElement(ToggleButton, {
      pressed: undefined,
      "aria-labelledby": "wrap-label-id",
      label: "Wrap",
      visibleText: "Wrap",
      accessibleDetail: "bash code lines",
    }),
  )
  assert.doesNotMatch(preHydrationHtml, /\baria-pressed=/)
  assert.doesNotMatch(preHydrationHtml, /\baria-label=/)
  assert.match(preHydrationHtml, /\baria-labelledby="wrap-label-id"/)
})

test("CodeBlock SSR emits static wrap label prefixed by visible text in EN and ZH", () => {
  const html = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(CodeBlock, { language: "bash", children: "echo hello" }),
    ),
  )

  const wrapButtonMatch = html.match(/<button\b([^>]*aria-labelledby="([^"]+)"[^>]*)>[\s\S]*?<span class="lang-en" lang="en">Wrap<\/span><span class="lang-zh" lang="zh-CN">换行<\/span>[\s\S]*?<\/button>/)
  assert.ok(wrapButtonMatch, `expected SSR wrap button with static Wrap/换行 label and aria-labelledby: ${html}`)
  assert.doesNotMatch(wrapButtonMatch[1], /\baria-pressed=/)
  assert.doesNotMatch(wrapButtonMatch[1], /\baria-label=/)
  assert.match(wrapButtonMatch[1], /\baria-disabled="true"/)

  const wrapLabelId = wrapButtonMatch[2].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  assert.match(
    html,
    new RegExp(
      `<span id="${wrapLabelId}" class="sr-only"><span class="lang-en" lang="en">Wrap bash code lines</span><span class="lang-zh" lang="zh-CN">换行：bash 代码</span></span>`,
    ),
  )
})
