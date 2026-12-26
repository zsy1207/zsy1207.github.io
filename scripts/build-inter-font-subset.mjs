#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const {
  formatHex,
  readWoff2CmapCodepoints,
  readWoff2WeightAxis,
  sha256File,
  toUnicodeRanges,
} = require('./cjk-font-utils.cjs')
const {
  INTER_LICENSE_PUBLIC_REL,
  INTER_LICENSE_SOURCE_REL,
  INTER_MANIFEST_REL,
  INTER_MAX_WEIGHT,
  INTER_MIN_WEIGHT,
  INTER_PACKAGE_JSON_REL,
  INTER_SOURCE_REL,
  INTER_SUBSET_REL,
  MAX_INTER_SUBSET_BYTES,
  collectSiteInterCodepoints,
} = require('./inter-font-utils.cjs')

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')

const PINNED_FONTTOOLS_VERSION = '4.69.1'
const PINNED_BROTLI_VERSION = '1.2.1'

const SOURCE_WOFF2_PATH = path.join(ROOT_DIR, INTER_SOURCE_REL)
const SOURCE_PACKAGE_JSON_PATH = path.join(ROOT_DIR, INTER_PACKAGE_JSON_REL)
const SOURCE_LICENSE_PATH = path.join(ROOT_DIR, INTER_LICENSE_SOURCE_REL)
const OUTPUT_LICENSE_PATH = path.join(ROOT_DIR, INTER_LICENSE_PUBLIC_REL)
const OUTPUT_SUBSET_FONT_PATH = path.join(ROOT_DIR, INTER_SUBSET_REL)
const OUTPUT_MANIFEST_PATH = path.join(ROOT_DIR, INTER_MANIFEST_REL)

function verifyPythonToolVersions() {
  let raw
  try {
    raw = execFileSync(
      'python3',
      ['-c', 'import json, fontTools, brotli; print(json.dumps({"fonttools": fontTools.__version__, "brotli": brotli.__version__}))'],
      { encoding: 'utf8' },
    )
  } catch (error) {
    throw new Error(
      `Python 3 with pinned fonttools==${PINNED_FONTTOOLS_VERSION} and brotli==${PINNED_BROTLI_VERSION} is required (pip install -r scripts/font-subset-requirements.txt).\n${error.message}`,
    )
  }
  const versions = JSON.parse(raw.trim())
  if (versions.fonttools !== PINNED_FONTTOOLS_VERSION || versions.brotli !== PINNED_BROTLI_VERSION) {
    throw new Error(
      `Tool version mismatch for reproducible font build: expected fonttools==${PINNED_FONTTOOLS_VERSION}, brotli==${PINNED_BROTLI_VERSION}; found fonttools==${versions.fonttools}, brotli==${versions.brotli}. Install pinned versions with: pip install -r scripts/font-subset-requirements.txt`,
    )
  }
  return versions
}

function buildInterSubset(sourceWoff2, outputPath, unicodeRange) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true })
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inter-subset-'))
  const instancedPath = path.join(tmpDir, 'inter-instanced.woff2')

  try {
    execFileSync(
      'python3',
      [
        '-m', 'fontTools.varLib.instancer',
        sourceWoff2,
        `wght=${INTER_MIN_WEIGHT}:${INTER_MAX_WEIGHT}`,
        '--no-recalc-timestamp',
        '--output', instancedPath,
      ],
      { stdio: 'inherit' },
    )

    execFileSync(
      'python3',
      [
        '-m', 'fontTools.subset',
        instancedPath,
        `--output-file=${outputPath}`,
        '--flavor=woff2',
        `--unicodes=${unicodeRange}`,
        '--layout-features=*',
        '--no-recalc-timestamp',
      ],
      { stdio: 'inherit' },
    )
  } catch (error) {
    throw new Error(
      `Inter font instancing/subsetting failed. Install pinned dependencies with: pip install -r scripts/font-subset-requirements.txt\n${error.message}`,
    )
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

function main() {
  verifyPythonToolVersions()

  if (!fs.existsSync(SOURCE_WOFF2_PATH)) {
    throw new Error(`Missing source Inter WOFF2 at ${SOURCE_WOFF2_PATH}; run "npm ci" first.`)
  }
  if (!fs.existsSync(SOURCE_LICENSE_PATH)) {
    throw new Error(`Missing upstream Inter LICENSE at ${SOURCE_LICENSE_PATH}; run "npm ci" first.`)
  }
  const pkg = JSON.parse(fs.readFileSync(SOURCE_PACKAGE_JSON_PATH, 'utf8'))
  const sourceBytes = fs.statSync(SOURCE_WOFF2_PATH).size
  const sourceSha256 = sha256File(SOURCE_WOFF2_PATH)
  const sourceLicenseSha256 = sha256File(SOURCE_LICENSE_PATH)

  fs.mkdirSync(path.dirname(OUTPUT_LICENSE_PATH), { recursive: true })
  fs.copyFileSync(SOURCE_LICENSE_PATH, OUTPUT_LICENSE_PATH)
  const outputLicenseSha256 = sha256File(OUTPUT_LICENSE_PATH)

  const { files, codepoints, nonAsciiCodepoints } = collectSiteInterCodepoints(ROOT_DIR, SOURCE_WOFF2_PATH)
  const ranges = toUnicodeRanges(codepoints)
  const unicodeRange = ranges.join(',')

  buildInterSubset(SOURCE_WOFF2_PATH, OUTPUT_SUBSET_FONT_PATH, unicodeRange)

  const subsetBytes = fs.statSync(OUTPUT_SUBSET_FONT_PATH).size
  const subsetSha256 = sha256File(OUTPUT_SUBSET_FONT_PATH)
  const subsetCmap = readWoff2CmapCodepoints(OUTPUT_SUBSET_FONT_PATH)
  const subsetWeightAxis = readWoff2WeightAxis(OUTPUT_SUBSET_FONT_PATH)

  if (
    !subsetWeightAxis.isVariable ||
    subsetWeightAxis.minWeight !== INTER_MIN_WEIGHT ||
    subsetWeightAxis.maxWeight !== INTER_MAX_WEIGHT
  ) {
    throw new Error(
      `Inter subset WOFF2 must have variable wght axis ${INTER_MIN_WEIGHT}..${INTER_MAX_WEIGHT}, got ${JSON.stringify(subsetWeightAxis)}`,
    )
  }

  const missing = codepoints.filter((cp) => !subsetCmap.has(cp))
  if (missing.length > 0) {
    const labels = missing.map((cp) => `U+${formatHex(cp)} (${String.fromCodePoint(cp)})`)
    throw new Error(`Inter subset WOFF2 cmap missing requested codepoints: ${labels.join(', ')}`)
  }

  if (subsetBytes > MAX_INTER_SUBSET_BYTES) {
    throw new Error(
      `Inter subset WOFF2 is ${subsetBytes} B, exceeding ${MAX_INTER_SUBSET_BYTES} B budget`,
    )
  }

  const manifest = {
    source: {
      package: pkg.name,
      version: pkg.version,
      file: INTER_SOURCE_REL.replaceAll(path.sep, '/'),
      bytes: sourceBytes,
      sha256: sourceSha256,
      license: pkg.license ?? 'OFL-1.1',
      licenseFile: INTER_LICENSE_SOURCE_REL.replaceAll(path.sep, '/'),
      licenseSha256: sourceLicenseSha256,
    },
    tools: {
      fonttools: PINNED_FONTTOOLS_VERSION,
      brotli: PINNED_BROTLI_VERSION,
      requirementsFile: 'scripts/font-subset-requirements.txt',
    },
    subset: {
      weightRange: `${INTER_MIN_WEIGHT}:${INTER_MAX_WEIGHT}`,
      unicodeRange,
      nonAsciiCodepoints: nonAsciiCodepoints.map((cp) => `U+${formatHex(cp)}`),
    },
    outputs: {
      subsetWoff2: {
        path: INTER_SUBSET_REL.replaceAll(path.sep, '/'),
        bytes: subsetBytes,
        sha256: subsetSha256,
        cmapCodepoints: subsetCmap.size,
        weightAxis: subsetWeightAxis,
      },
      license: {
        path: INTER_LICENSE_PUBLIC_REL.replaceAll(path.sep, '/'),
        sha256: outputLicenseSha256,
      },
    },
  }

  fs.writeFileSync(OUTPUT_MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')

  const savedBytes = sourceBytes - subsetBytes
  console.log(`Scanned ${files.length} files -> ${codepoints.length} Inter codepoints (${nonAsciiCodepoints.length} non-ASCII: ${manifest.subset.nonAsciiCodepoints.join(', ')})`)
  console.log(`Wrote ${manifest.outputs.subsetWoff2.path} (${subsetBytes} B vs ${sourceBytes} B source, -${savedBytes} B, ${subsetCmap.size} cmap codepoints, wght ${subsetWeightAxis.minWeight}..${subsetWeightAxis.maxWeight}, SHA-256 ${subsetSha256.slice(0, 12)}...)`)
  console.log(`Wrote ${manifest.outputs.license.path} (SHA-256 ${outputLicenseSha256.slice(0, 12)}...)`)
  console.log(`Wrote ${INTER_MANIFEST_REL.replaceAll(path.sep, '/')}`)
}

main()
