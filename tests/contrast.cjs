function parseRgba(cssColor) {
  const match = cssColor.match(
    /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/
  )
  if (!match) return null
  return [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
    match[4] === undefined ? 1 : Number(match[4]),
  ]
}

function blendOver(fg, bg) {
  const a = fg[3]
  return [
    fg[0] * a + bg[0] * (1 - a),
    fg[1] * a + bg[1] * (1 - a),
    fg[2] * a + bg[2] * (1 - a),
  ]
}

function relativeLuminance([r, g, b]) {
  const toLin = (v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b)
}

function contrastRatio(fgRgb, bgRgb) {
  const l1 = relativeLuminance(fgRgb)
  const l2 = relativeLuminance(bgRgb)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

function computeCompositedContrast(fgColor, ancestorBgColors) {
  let bg = [255, 255, 255]
  for (const cssBg of ancestorBgColors) {
    const rgba = parseRgba(cssBg)
    if (rgba && rgba[3] > 0) {
      bg = blendOver(rgba, bg)
    }
  }
  const fgRgba = parseRgba(fgColor)
  const fg = fgRgba ? blendOver(fgRgba, bg) : [0, 0, 0]
  const ratio = contrastRatio(fg, bg)
  return {
    fgColor,
    compositedBg: bg.map((v) => Math.round(v * 10) / 10),
    ratio: Math.round(ratio * 100) / 100,
  }
}

module.exports = {
  parseRgba,
  blendOver,
  relativeLuminance,
  contrastRatio,
  computeCompositedContrast,
}
