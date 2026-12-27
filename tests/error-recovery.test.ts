import assert from "node:assert/strict"
import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import test from "node:test"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import RouteError from "../app/error"
import { LanguageProvider } from "../context/language-context"

;(globalThis as typeof globalThis & { React?: typeof React }).React = React

const require = createRequire(import.meta.url)

function findElement(
  node: React.ReactNode,
  predicate: (el: React.ReactElement) => boolean,
): React.ReactElement | null {
  if (!node || typeof node !== "object") return null
  if (Array.isArray(node)) {
    for (const child of node) {
      const match = findElement(child, predicate)
      if (match) return match
    }
    return null
  }
  if (!React.isValidElement(node)) return null
  if (predicate(node)) return node
  const props = node.props as { children?: React.ReactNode }
  return findElement(props.children, predicate)
}

async function loadNotFoundPageTestHarness() {
  const esbuild = require("esbuild") as typeof import("esbuild")
  const repoRoot = path.resolve(__dirname, "..")
  const built = await esbuild.build({
    stdin: {
      contents: `
        import React from "react"
        import { renderToStaticMarkup } from "react-dom/server"
        import { NotFoundPage, isBlogNotFoundPath } from "@/components/pages/not-found-page"
        import { LanguageProvider } from "@/context/language-context"

        export { isBlogNotFoundPath }

        export function renderNotFoundSsrForPathname(pathname) {
          globalThis.__TEST_NOT_FOUND_PATHNAME__ = pathname
          return renderToStaticMarkup(
            React.createElement(
              LanguageProvider,
              null,
              React.createElement(NotFoundPage),
            ),
          )
        }

        export function renderNotFoundActionSlots() {
          const tree = NotFoundPage()
          const actionsEl = tree.props.children.find(
            (child) => React.isValidElement(child) && child.props && "blogLink" in child.props,
          )
          return {
            blogLinkHtml: renderToStaticMarkup(
              React.createElement(LanguageProvider, null, actionsEl.props.blogLink),
            ),
            homeLinkHtml: renderToStaticMarkup(
              React.createElement(LanguageProvider, null, actionsEl.props.homeLink),
            ),
            blogHomeLinkHtml: renderToStaticMarkup(
              React.createElement(LanguageProvider, null, actionsEl.props.blogHomeLink),
            ),
          }
        }
      `,
      resolveDir: repoRoot,
      loader: "tsx",
      sourcefile: "not-found-test-harness.tsx",
    },
    bundle: true,
    write: false,
    format: "cjs",
    jsx: "automatic",
    platform: "node",
    tsconfig: path.join(repoRoot, "tsconfig.json"),
    plugins: [
      {
        name: "stub-next-modules",
        setup(build) {
          build.onResolve({ filter: /^next\/link$/ }, () => ({
            path: "next/link",
            namespace: "stub-next-link",
          }))
          build.onLoad({ filter: /.*/, namespace: "stub-next-link" }, () => ({
            contents: `
              import React from "react"
              export default function Link({ href, prefetch: _prefetch, children, ...props }) {
                return React.createElement("a", { href: typeof href === "string" ? href : String(href), ...props }, children)
              }
            `,
            loader: "js",
            resolveDir: repoRoot,
          }))
          build.onResolve({ filter: /^next\/navigation$/ }, () => ({
            path: "next/navigation",
            namespace: "stub-next-navigation",
          }))
          build.onLoad({ filter: /.*/, namespace: "stub-next-navigation" }, () => ({
            contents: `
              export function usePathname() {
                return globalThis.__TEST_NOT_FOUND_PATHNAME__
              }
            `,
            loader: "js",
            resolveDir: repoRoot,
          }))
        },
      },
    ],
  })

  const mod = {
    exports: {} as {
      isBlogNotFoundPath?: (pathname: string | null | undefined) => boolean
      renderNotFoundSsrForPathname?: (pathname: string | null) => string
      renderNotFoundActionSlots?: () => {
        blogLinkHtml: string
        homeLinkHtml: string
        blogHomeLinkHtml: string
      }
    },
  }
  const fn = new Function("require", "module", "exports", built.outputFiles[0].text)
  fn(require, mod, mod.exports)
  assert.ok(mod.exports.isBlogNotFoundPath, "expected isBlogNotFoundPath export")
  assert.ok(mod.exports.renderNotFoundSsrForPathname, "expected renderNotFoundSsrForPathname export")
  assert.ok(mod.exports.renderNotFoundActionSlots, "expected renderNotFoundActionSlots export")
  return {
    isBlogNotFoundPath: mod.exports.isBlogNotFoundPath,
    renderNotFoundSsrForPathname: mod.exports.renderNotFoundSsrForPathname,
    renderNotFoundActionSlots: mod.exports.renderNotFoundActionSlots,
  }
}

test("app/error.tsx is a client component that renders bilingual recovery controls without assuming error.digest", () => {
  const source = fs.readFileSync(path.resolve(__dirname, "..", "app", "error.tsx"), "utf8")
  assert.match(source, /^"use client"/m, 'app/error.tsx must start with "use client"')

  for (const error of [
    new Error("Unexpected render error"),
    Object.assign(new Error("Digested error"), { digest: "abc123" }),
  ]) {
    const html = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        null,
        React.createElement(RouteError, { error, reset: () => {} }),
      ),
    )

    assert.match(html, /Something went wrong/)
    assert.match(html, /页面出现了一些问题/)
    assert.match(html, /Try again/)
    assert.match(html, /重试/)
    assert.match(html, /Back to home/)
    assert.match(html, /返回首页/)
    assert.match(html, /<button\b[^>]*type="button"[^>]*>/)
    assert.match(html, /<a\b[^>]*href="\/"[^>]*>/)
    assert.match(html, /h-9 px-4/)
    assert.match(html, /motion-reduce:transition-none/)

    const retryButtonMatch = html.match(/<button\b[^>]*>[\s\S]*?<\/button>/)
    assert.ok(retryButtonMatch, "expected Try again button markup")
    assert.match(retryButtonMatch[0], /\bborder-primary\b/)
    assert.match(retryButtonMatch[0], /\bbg-primary\b/)
    assert.match(retryButtonMatch[0], /\btext-primary-foreground\b/)
    assert.match(retryButtonMatch[0], /\bshadow-control\b/)
    assert.match(retryButtonMatch[0], /motion-safe:group-hover:-rotate-45/)

    const homeLinkMatch = html.match(/<a\b[^>]*href="\/"[^>]*>[\s\S]*?<\/a>/)
    assert.ok(homeLinkMatch, "expected Back to home link markup")
    assert.match(homeLinkMatch[0], /\bborder-control-border\b/)
    assert.match(homeLinkMatch[0], /\bbg-card\b/)
    assert.match(homeLinkMatch[0], /\btext-foreground\b/)
    assert.doesNotMatch(homeLinkMatch[0], /\bbg-primary\b/)
    assert.doesNotMatch(homeLinkMatch[0], /-translate-x-0\.5/)
    assert.doesNotMatch(homeLinkMatch[0], /transition-transform/)
  }
})

test("app/error.tsx Try again button invokes reset()", () => {
  let resetCalls = 0
  const tree = RouteError({
    error: new Error("Boom"),
    reset: () => {
      resetCalls += 1
    },
  })

  const retryButton = findElement(
    tree,
    (el) => el.type === "button" && typeof (el.props as { onClick?: unknown }).onClick === "function",
  )
  assert.ok(retryButton, "expected Try again button with onClick handler")
  ;(retryButton.props as { onClick: () => void }).onClick()
  assert.equal(resetCalls, 1)
})

test("NotFoundPage matches /blogs/* paths via isBlogNotFoundPath and prerenders static 404.html safely", async () => {
  const {
    isBlogNotFoundPath,
    renderNotFoundSsrForPathname,
    renderNotFoundActionSlots,
  } = await loadNotFoundPageTestHarness()

  for (const blogPath of ["/blogs/nonexistent", "/blogs/nested/missing-post"]) {
    assert.equal(isBlogNotFoundPath(blogPath), true, `${blogPath}: expected blog 404 match`)
  }
  for (const nonBlogPath of ["/unknown", "/blogs", "/_not-found", null, undefined]) {
    assert.equal(isBlogNotFoundPath(nonBlogPath), false, `${String(nonBlogPath)}: expected non-blog 404`)
  }

  // Static prerendering of 404.html must emit the home-only shell consistently so
  // client hydration on /blogs/* never hits a React DOM mismatch.
  for (const pathname of ["/_not-found", null, "/unknown", "/blogs/nonexistent"]) {
    const html = renderNotFoundSsrForPathname(pathname)
    assert.doesNotMatch(html, /href="\/blogs"/, `${String(pathname)}: pre-hydration markup should match static 404.html`)
    assert.match(html, /<a\b[^>]*href="\/"[^>]*>/, `${String(pathname)}: expected link to /`)
    assert.match(html, /Back to home/, `${String(pathname)}: expected English home recovery copy`)
    assert.match(html, /返回首页/, `${String(pathname)}: expected Chinese home recovery copy`)
    assert.match(html, /motion-reduce:transition-none/, `${String(pathname)}: expected reduced-motion icon guard`)
  }

  const { blogLinkHtml, homeLinkHtml, blogHomeLinkHtml } = renderNotFoundActionSlots()

  assert.match(blogLinkHtml, /href="\/blogs"/)
  assert.match(blogLinkHtml, /\bborder-primary\b/)
  assert.match(blogLinkHtml, /\bbg-primary\b/)
  assert.match(blogLinkHtml, /\btext-primary-foreground\b/)
  assert.match(blogLinkHtml, /\bshadow-control\b/)
  assert.match(blogLinkHtml, /motion-safe:group-hover:-translate-x-0\.5/)

  assert.match(homeLinkHtml, /href="\/"/)
  assert.match(homeLinkHtml, /\bborder-control-border\b/)
  assert.match(homeLinkHtml, /\bbg-card\b/)
  assert.match(homeLinkHtml, /\btext-foreground\b/)
  assert.doesNotMatch(homeLinkHtml, /\bbg-primary\b/)

  assert.match(blogHomeLinkHtml, /href="\/"/)
  assert.match(blogHomeLinkHtml, /\bborder-control-border\b/)
  assert.match(blogHomeLinkHtml, /\bbg-card\b/)
  assert.match(blogHomeLinkHtml, /\btext-foreground\b/)
  assert.doesNotMatch(blogHomeLinkHtml, /\bbg-primary\b/)
  assert.doesNotMatch(blogHomeLinkHtml, /-translate-x-0\.5/)
  assert.doesNotMatch(blogHomeLinkHtml, /transition-transform/)

  const source = fs.readFileSync(
    path.resolve(__dirname, "..", "components", "pages", "not-found-page.tsx"),
    "utf8",
  )
  assert.match(source, /href="\/blogs"/, "NotFoundPage must render /blogs recovery link")
  assert.match(source, /Back to all posts/, "NotFoundPage must render English blog recovery copy")
  assert.match(source, /返回所有文章/, "NotFoundPage must render Chinese blog recovery copy")
})
