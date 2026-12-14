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
  const centerX = width / 2
  const centerY = radius + 3
  const windRadius = radius - pixelSize - gap
  canvas.width = Math.round(width * ratio)
  canvas.height = Math.round(height * ratio)
  const ctx = canvas.getContext("2d")!
  const random = randomSource()
  const field = (x: number, y: number) => {
    const dx = x - centerX
    const dy = centerY - y
    if (dx * dx + dy * dy > windRadius * windRadius) return null
    return weatherAt(data, dx / radius, dy / radius)
  }
  ctx.scale(ratio, ratio)
  const stepSize = 3
  const compact = width < 900
  const spacing = (pixelSize + gap) / stepSize
  const length = compact ? 7 : 12

  // Space the stationary squares by arc length, with one at the apex.
  const limb = new Path2D()
  const angleStep = (pixelSize + gap) / radius
  const halfCount = Math.ceil(Math.asin(centerX / radius) / angleStep)
  for (let i = -halfCount; i <= halfCount; i++) {
    const angle = i * angleStep
    const x = centerX + radius * Math.sin(angle)
    const y = centerY - radius * Math.cos(angle)
    limb.rect(x - 1, y - 1, 2, 2)
  }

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
    const depth = Math.sqrt(Math.max(0, 1 - ((path[0] - centerX) / radius) ** 2 - ((centerY - path[1]) / radius) ** 2))
    const light = .28 + .72 * Math.min(1, depth / .22)
    tracks.push({ path, phase: random(), speed, light })
  }

  // Pick one native seed per screen cell. Advection still samples every wind node.
  const { west, east, south, north, step } = data.grid
  const cell = compact ? 12 : 16
  const across = Math.ceil(width / cell)
  const seeds = new Map<number, { x: number, y: number, priority: number }>()
  for (let lat = south; lat <= north; lat += step) {
    for (let lon = west; lon <= east; lon += step) {
      const p = projectPoint(lon, lat)
      if (!p) continue
      const x = centerX + radius * p.x
      const y = centerY - radius * p.y
      if (x < 0 || x >= width || y >= height) continue
      const key = Math.floor(y / cell) * across + Math.floor(x / cell)
      const priority = random()
      if (priority > (seeds.get(key)?.priority ?? -1)) seeds.set(key, { x, y, priority })
    }
  }
  for (const { x, y } of seeds.values()) addTrack(x, y)

  return (seconds: number) => {
    ctx.clearRect(0, 0, width, height)
    ctx.globalAlpha = .8
    ctx.fill(limb)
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
