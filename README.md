# Shiyang (Zephyr) Zhou — personal homepage

Bilingual academic homepage built with Next.js 14, React, TypeScript, and Tailwind CSS. Production is exported as static files for GitHub Pages. The architecture refactor preserves the existing page content and visual design.

## Development

Use Node.js 22 (`.nvmrc`) and npm. Install the locked dependency versions:

```bash
npm ci
npm run dev
```

Development runs on port 3000. It uses the normal Next.js router, including dynamic blog routes. Production uses `output: 'export'`; `.next/` holds build internals and `out/` holds the deployable site. Do not run development and production builds concurrently in the same checkout.

Inter (Latin) and Noto Sans SC, the web release of Source Han Sans (Chinese), are bundled locally through `@fontsource-variable`, so builds make no Google Fonts requests. Noto Sans SC is split into about 100 small files by character range; the browser fetches only the ones a page uses. Font licensing is included in the packages. No application secrets or backend services are required.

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

The checks cover existing routes, desktop/mobile overflow regressions, language/theme persistence, search and filtering, mobile navigation, article 404s, CV download, and browser errors. A failing assertion exits nonzero. The existing Markdown image renderer intentionally retains its HTML output and can produce a Next.js image optimization advisory.

## UI and motion conventions

The page structure, content, Inter typeface, and black/white palette are retained. The header and every page share one width (`.site-container`) and one title block (`PageHeader`). Body text is 16px in near-black; `text-muted-foreground` is reserved for dates, locations, labels, and tags. Headings are semibold, and names and page titles use weight 650. Letter spacing tightens with size for Latin text (`tracking-tight`, `tracking-display`) and is zero in Chinese. Pages are divided by hairline rules instead of boxes: `Section` puts a quiet label in the left column, `ListEntry` renders posts and projects as ruled rows, and resume honors and skills are ruled tables. Colors come from the theme tokens in `app/globals.css`. `AnimationProvider` combines the animation setting with the live system `prefers-reduced-motion` preference. CSS also disables motion before hydration. Use `useAnimation().enabled` for any JavaScript animation; do not animate layout or static reading cards on hover.

Interactive controls share brief color/focus feedback. The theme and language switches are matching pills; each changes its setting with one click. List rows underline their title on hover. The mobile navigation becomes inert immediately when closed, while its height/opacity transition finishes. Theme preference is applied by a small head script before first paint to prevent a light flash when restoring dark mode.

Browser regression checks cover keyboard filtering, native theme controls, touch targets, menu focus/closing, actual theme animation frames, and live reduced-motion changes, in addition to the existing content and preference checks.

## Content updates

- Edit resume translations and timeline data in `content/academic.ts`.
- Edit citations in `content/publications.tsx` and projects in `content/projects.ts`.
- Add a typed post under `content/blog-posts/` and register it in `index.ts`. Keep its slug stable so existing links continue to work.
- Update profile links in `content/home.ts` and navigation in `content/navigation.ts`.
- Replace the CV PDF in `public/` while keeping its path in the resume view synchronized.

## Deployment

`.github/workflows/deploy.yml` validates, builds, and deploys `out/` to GitHub Pages on pushes to `main`, by manual workflow dispatch, and at 00:17, 06:17, 12:17 and 18:17 UTC. Each run refreshes the forecast before testing and building. The workflow publishes `out/` with `.nojekyll` and never commits generated data back to the repository.

### Home page wind

Run `uv run --python 3.13 scripts/update_aifs.py` to refresh the local sample. The script requests the ECMWF AIFS Single 500 hPa eastward and northward wind components for the current six-hour UTC interval. It tries the six-hour forecast first, then the previous run's twelve-hour forecast for the same valid time. Both components must pass GRIB validation before the file is replaced. If no pair is available, the build stops and the last successful deployment stays online. Visible pages recheck `/aifs.json` every 15 minutes and when the tab becomes visible again.

The globe uses an orthographic projection centered at 120°E, 30°N. Each 500 hPa wind component has 1440 columns and 601 rows at the native 0.25° spacing, from 90°N to 60°S. Values are in tenths of a metre per second. The renderer interpolates across the date line and projects the east and north wind vectors onto the same sphere as the map. Motion is illustrative. The footer reports the forecast valid time in UTC.

The background in `public/earth.svg` uses [Natural Earth land at 1:110m](https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-land/) and a 30° graticule. Its d3-geo projection is `geoOrthographic().translate([300,300]).scale(300).rotate([-120,-30])`.

This service is based on [ECMWF Open Data](https://www.ecmwf.int/en/forecasts/datasets/open-data), © European Centre for Medium-Range Weather Forecasts (ECMWF), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). ECMWF does not accept liability for errors or omissions in the data, their availability, or loss or damage arising from their use.

## License

MIT
