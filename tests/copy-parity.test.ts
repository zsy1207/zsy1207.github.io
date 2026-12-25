import assert from "node:assert/strict"
import test from "node:test"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { BlogPostPage } from "../components/blog-posts/blog-post-page"
import { BlogsPage } from "../components/pages/blogs-page"
import { RESUME_COPY } from "../content/academic"
import { codexRemoteHpcGuidePost } from "../content/blog-posts/codex-remote-guide"
import { getSocialLinkLabel, SOCIAL_LINKS } from "../content/home"
import { LanguageProvider } from "../context/language-context"

;(globalThis as typeof globalThis & { React?: typeof React }).React = React

test("BlogsPage shows language badge and localized action label when post contentLanguage differs from active language", () => {
  const { markdown: _markdown, ...postWithoutMarkdown } = codexRemoteHpcGuidePost
  const html = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(BlogsPage, { posts: [postWithoutMarkdown] }),
    ),
  )

  assert.match(html, /Chinese only/)
  assert.match(html, /Read in Chinese/)
  assert.doesNotMatch(html, /Read more/)
})

test("BlogPostPage renders the Chinese article directly with an explicit language boundary, without a mismatch notice or TOC", () => {
  const html = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(BlogPostPage, {
        date: "2026-04-17",
        tags: ["experience"],
        contentLanguage: "zh",
        children: React.createElement("p", null, "中文正文"),
      }),
    ),
  )

  assert.doesNotMatch(html, /<aside\b|<nav\b|This article is currently available in Chinese only\.|Switch site to Chinese|On this page|目录/)
  assert.match(html, /<div\b[^>]*\blang="zh-CN"[^>]*><p>中文正文<\/p><\/div>/)
  assert.equal((html.match(/中文正文/g) ?? []).length, 1)
  assert.match(html, /Back to all posts/)
  assert.match(html, /返回所有文章/)
})

test("BlogPostPage preserves the English article boundary before hydration without a mismatch notice or TOC", () => {
  const html = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(BlogPostPage, {
        date: "2026-04-17",
        tags: ["experience"],
        contentLanguage: "en",
        children: React.createElement("p", null, "English body"),
      }),
    ),
  )

  assert.doesNotMatch(html, /<aside\b|<nav\b|本文目前仅提供英文版本|切换为英文界面|On this page|目录/)
  assert.match(html, /<div\b[^>]*\blang="en"[^>]*><p>English body<\/p><\/div>/)
  assert.equal((html.match(/English body/g) ?? []).length, 1)
})

test("RESUME_COPY maintains PDF language label, date range, award parity, and Chinese punctuation", () => {
  assert.equal(RESUME_COPY.download.en, "Download PDF (Chinese)")
  assert.equal(RESUME_COPY.download.zh, "下载 PDF")
  assert.equal(RESUME_COPY.fudanPeriod.en, "Sep 2025 - Present")
  assert.equal(RESUME_COPY.fudanPeriod.zh, "2025年09月 - 至今")
  assert.equal(RESUME_COPY.knowledgeDistinction.en, "Excellence Award")
  assert.equal(RESUME_COPY.knowledgeDistinction.zh, "优秀奖")
  assert.doesNotMatch(RESUME_COPY.certificates.zh, /,/)
  assert.match(RESUME_COPY.certificates.zh, /、/)
  assert.doesNotMatch(RESUME_COPY.hobbies.zh, /,/)
  assert.match(RESUME_COPY.hobbies.zh, /、/)
})

test("codexRemoteHpcGuidePost Chinese excerpt does not leak internal filename use.md", () => {
  assert.doesNotMatch(codexRemoteHpcGuidePost.excerpt.zh, /use\.md/i)
})

test("SOCIAL_LINKS localizes Email to 邮箱 in Chinese mode", () => {
  const emailLink = SOCIAL_LINKS.find((link) => link.icon === "mail")
  assert.ok(emailLink, "expected mail entry in SOCIAL_LINKS")
  assert.equal(getSocialLinkLabel(emailLink, "en"), "Email")
  assert.equal(getSocialLinkLabel(emailLink, "zh"), "邮箱")
})

test("PUBLICATION_GROUPS capitalizes South China Sea in the 2026 Wang et al. citation", async () => {
  const { PUBLICATION_GROUPS } = await import("../content/publications")
  const html = renderToStaticMarkup(
    React.createElement(
      React.Fragment,
      null,
      PUBLICATION_GROUPS.flatMap((group) => group.publications.map((pub, i) => React.createElement("div", { key: `${group.year}-${i}` }, pub.citation))),
    ),
  )
  assert.match(html, /2023 South China Sea summer monsoon onset/)
  assert.doesNotMatch(html, /2023 south China sea summer monsoon onset/)
})
