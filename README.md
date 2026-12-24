# Shiyang (Zephyr) Zhou — personal homepage

Bilingual academic homepage built with Next.js 14, React, TypeScript, and Tailwind CSS. Production is exported as static files for GitHub Pages. The architecture refactor preserves the existing page content and visual design.

## Development

Use Node.js 22 (`.nvmrc`) and npm. Install the locked dependency versions:

```bash
npm ci
npm run dev
```

Development runs on port 3000. It uses the normal Next.js router, including dynamic blog routes. Production uses `output: 'export'`; `.next/` holds build internals and `out/` holds the deployable site. Do not run development and production builds concurrently in the same checkout.

Inter (Latin) is bundled locally through `@fontsource-variable/inter`, so builds make no Google Fonts requests. Chinese text prefers native system CJK sans-serif fonts (`PingFang SC`, `Hiragino Sans GB`, `Source Han Sans SC`, `Noto Sans CJK SC`, `Microsoft YaHei`, and generic system fallbacks) with a locally bundled, site-subsetted `Noto Sans SC Variable` font (`app/fonts/noto-sans-sc-subset-wght-normal.woff2`, variable `wght 100 900`) plus 31 partitioned on-demand variable fallback shards (`app/fonts/noto-sans-sc-fallback-01-wght-normal.woff2` through `-31-wght-normal.woff2`, `wght 100 900`, covering CJK radicals through Ext B+ plus supplemental symbols not in Inter, declared in `app/noto-sans-sc-subset.css`) as the final per-glyph CSS fallback. No Noto `.woff2` file is downloaded when native fonts cover every glyph, normal pages on no-CJK hosts fetch only the compact 156 KB site subset, and any uncovered radical, symbol, or uncommon CJK glyph fetches only its matching variable fallback shard (~60–394 KiB) on demand even with JavaScript disabled. Font licensing is included in the packages and exported verbatim at `/fonts/OFL-Noto-Sans-SC.txt` (`public/fonts/OFL-Noto-Sans-SC.txt`, Copyright 2014-2021 Adobe, SIL Open Font License 1.1). No application secrets or backend services are required.

## Project structure

```text
app/                         Server route entries, metadata, global layout/styles
  (routes)/blogs/[slug]/      Static blog paths and article metadata
components/
  pages/                     Client page views; original UI and layouts
  blog-posts/                Server Markdown renderer and client language/navigation shell
  ui/                        Reusable UI primitives
  navigation.tsx             Shared navigation
  page-header.tsx            Shared page title, description, and actions
  section.tsx                Ruled section with a label column
  list-entry.tsx             Ruled list row for posts and projects
  footer.tsx                 Copyright and profile links
content/
  academic.ts                Resume translations and timeline records
  publications.tsx           Original publication citations
  home.ts                    Profile social links
  navigation.ts              Navigation entries
  projects.ts                Project records
  blog-posts/                Typed blog records and Markdown
context/                     Language, theme, and animation providers
lib/                         Shared helpers and persisted-preference hook
tests/smoke.cjs               Browser regression checks
public/                      Images, icons, and downloadable CV
```

Keep route files small: resolve data and metadata on the server, then pass only the data required by the client view. Blog lists receive summaries rather than article Markdown. Article Markdown is rendered on the server and passed through a React children slot, keeping the parser out of the client bundle.

Content dates are formatted in UTC by `lib/format-date.ts`, so a visitor's time zone cannot shift the day. The chosen language is also written to `<html lang>`.

Language and theme preferences share one storage hook. It validates stored values, handles disabled storage, synchronizes storage events, and writes only deliberate changes so the initial render cannot overwrite saved preferences.

## Validation

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run test:bundle
npm start
```

`npm start` serves the static `out/` directory; `next start` does not support static export. To use another port: `npm start -- --listen 3002`.

Run browser checks against a running development or static server:

```bash
npx playwright install chromium
npm run test:e2e
# Different server or an existing system Chromium:
HOMEPAGE_TEST_URL=http://127.0.0.1:3002 CHROMIUM_PATH=/usr/bin/chromium npm run test:e2e
```

The checks cover existing routes, desktop/mobile overflow regressions, language/theme persistence, the project and blog lists, blog tag filtering, mobile navigation, article 404s, CV download, and browser errors. A failing assertion exits nonzero. The existing Markdown image renderer intentionally retains its HTML output and can produce a Next.js image optimization advisory.

## UI and motion conventions

The page structure, content, Inter typeface, and black/white palette are retained. The header and every page share one width (`.site-container`) and one title block (`PageHeader`). Body text is 16px in `--body-foreground` (`text-body-foreground`), while `--foreground` (`text-foreground`) is reserved for headings, strong emphasis, honor titles, and code text, and `text-muted-foreground` is reserved for dates, locations, labels, and tags. Headings are semibold, and names and page titles use weight 650. Letter spacing tightens with size for Latin text (`tracking-tight`, `tracking-display`) and is zero in Chinese. Pages are divided by semantic hairline rules instead of boxes—`--rule-subtle` (`border-rule-subtle`, `divide-rule-subtle`) for inner row dividers and inline code borders, `--rule` (`border-rule`) for standard section and list hairlines, and `--rule-strong` (`border-rule-strong`, `ring-rule-strong`) for framed containers, table headers, and the avatar ring: `Section` puts a quiet label in the left column, `ListEntry` renders posts and projects as ruled rows, and resume honors and skills are ruled tables. Colors come from the theme tokens in `app/globals.css` (do not use ad-hoc opacity modifiers on `text-foreground`, `border-border`, `divide-border`, or `ring-border`). `AnimationProvider` combines the animation setting with the live system `prefers-reduced-motion` preference. CSS also disables motion before hydration. Use `useAnimation().enabled` for any JavaScript animation; do not animate layout or static reading cards on hover.

Interactive controls share brief color/focus feedback. The theme and language switches are matching pills; each changes its setting with one click. List rows underline their title on hover. The mobile navigation becomes inert immediately when closed, while its height/opacity transition finishes. Theme preference is applied by a small head script before first paint to prevent a light flash when restoring dark mode.

Browser regression checks cover keyboard filtering, native theme controls, touch targets, menu focus/closing, actual theme animation frames, and live reduced-motion changes, in addition to the existing content and preference checks.

## Content updates

- Edit resume translations and timeline data in `content/academic.ts`.
- Edit citations in `content/publications.tsx` and projects in `content/projects.ts`.
- Add a typed post under `content/blog-posts/` and register it in `index.ts`. Keep its slug stable so existing links continue to work.
- Update profile links in `content/home.ts` and navigation in `content/navigation.ts`.
- Replace the CV PDF in `public/` while keeping its path in the resume view synchronized.
- When adding or editing Chinese text in `app/`, `components/`, `content/`, `context/`, or `lib/`, regenerate the self-hosted CJK fallback font subset with `npm run font:subset` (requires Python 3 with the pinned dependencies in `scripts/font-subset-requirements.txt`; pass `--source /path/to/NotoSansSC[wght].ttf` to use a local copy verified against the pinned SHA-256 in `app/fonts/noto-sans-sc-manifest.json`). Both `npm test` and `npm run test:bundle` verify real `.woff2` `cmap` coverage (including literal characters, TypeScript/JS `\uXXXX` escapes, and Markdown/HTML numeric entities) and fail if any site CJK or fullwidth character is missing from the site subset.

## Deployment

`.github/workflows/deploy.yml` validates, builds, and deploys `out/` to GitHub Pages on pushes to `main`, or by manual workflow dispatch. Other branches do not deploy. The workflow adds `.nojekyll` to the artifact. The legacy `npm run deploy` command publishes to the `gh-pages` branch and is not required for the Actions-based deployment.

## License

MIT
