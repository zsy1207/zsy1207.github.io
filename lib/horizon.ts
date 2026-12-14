import { projectPoint, weatherAt, type Forecast } from "./aifs"

const pixelSize = 3
const gap = 3
const opacity = .5

// Stable starting phases across rerenders and theme changes.
function randomSource() {
  let seed = 1717
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

export function createHorizon(canvas: HTMLCanvasElement, data: Forecast) {
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  const ratio = Math.min(window.devicePixelRatio || 1, 2)
  const radius = Math.max(1.82 * width, 5 * height)
  canvas.width = Math.round(width * ratio)
  canvas.height = Math.round(height * ratio)
  const ctx = canvas.getContext("2d")!
  const random = randomSource()
  const field = (x: number, y: number) => weatherAt(data, (x - width / 2) / radius, 1 - (y - 3) / radius)
  ctx.scale(ratio, ratio)
  const stepSize = 3
  const compact = width < 900
  const spacing = (pixelSize + gap) / stepSize
  const length = compact ? 7 : 12

  // Precompute short streamlines. Only the visible pixel positions change per frame.
  const tracks: { path: number[], phase: number, speed: number, light: number }[] = []
  function addTrack(x: number, y: number) {
    let speed = 0
    const path: number[] = []
    const count = compact ? 38 : 60
    for (let j = 0; j < count; j++) {
      const flow = field(x, y)
      if (!flow) break
      const magnitude = Math.hypot(flow.dx, flow.dy)
      // Stop at stagnation points and sharp reversals before a step can retrace the path.
      if (magnitude < 1.5) break
      if (j === 0) speed = magnitude
      else if ((x - path[2 * j - 2]) * flow.dx + (y - path[2 * j - 1]) * flow.dy <= 0) break
      path.push(x, y)
      const step = stepSize / magnitude
      x += flow.dx * step
      y += flow.dy * step
    }
    if (path.length < 10) return
    // Reduce overdraw where many latitude rows project onto the same pixels.
    const depth = Math.sqrt(Math.max(0, 1 - ((path[0] - width/2) / radius) ** 2 - (1 - (path[1] - 3) / radius) ** 2))
    const light = .28 + .72 * Math.min(1, depth / .22)
    tracks.push({ path, phase: random(), speed, light })
  }

  // One seed per 1° wind cell. A small jitter breaks up rows on the curved limb.
  for (let lat = 21; lat <= 62; lat++) {
    for (let lon = 154; lon <= 222; lon++) {
      const p = projectPoint(lon + .4 * (random() - .5), lat + .4 * (random() - .5))
      if (!p) continue
      const x = width / 2 + radius * p.x
      const y = 3 + radius * (1 - p.y)
      if (x >= 0 && x < width && y < height) addTrack(x, y)
    }
  }

  return (seconds: number) => {
    ctx.clearRect(0, 0, width, height)
    for (const {path, phase, speed, light} of tracks) {
      const last = path.length / 2 - 1
      const cycle = last + (compact ? 10 : 16)
      const head = (phase * cycle + seconds * Math.min(speed * .55, 16)) % cycle
      const alpha = light * Math.min(1, head / 4, (cycle - head) / 4)
      for (let j = 0; j < length; j++) {
        const t = head - j * spacing
        if (t < 0) break
        if (t >= last) continue
        const i = 2 * Math.floor(t)
        const f = t % 1
        const dx = path[i + 2] - path[i]
        const dy = path[i + 3] - path[i + 1]
        const x = path[i] + f * dx
        const y = path[i + 1] + f * dy
        const weight = 1 - j / length
        const size = pixelSize * (.58 + .42 * weight)
        ctx.globalAlpha = alpha * weight * Math.min(1, (last - t) / 3, t / 3)
        ctx.fillRect(x - size / 2, y - size / 2, size, size)
      }
    }
    // Apply opacity once to the entire layer, including intersecting paths.
    ctx.globalCompositeOperation = "destination-in"
    ctx.globalAlpha = opacity
    ctx.fillRect(0, 0, width, height)
    ctx.globalCompositeOperation = "source-over"
  }
}
