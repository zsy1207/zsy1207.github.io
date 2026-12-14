import { weatherAt, type Forecast } from "./aifs"

const step = 2.5 // Two integration steps per moving pixel.
const pixelSize = 3
const rimGap = 6
const opacity = .5

// Stable starting phases across rerenders and theme changes.
function randomSource() {
  let seed = 1717
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

export function traceWind(data: Forecast, width: number, height: number) {
  // Keep the arc in view on wide, shallow screens.
  const radius = Math.max(1.82 * width, 5 * height, width ** 2 / (5 * height))
  const cx = width / 2
  const cy = radius + 3
  const random = randomSource()
  const compact = width < 768
  const limit = Math.round(Math.min(192, width * .22) / step)

  // Reserve a narrow strip around each accepted streamline. Padding keeps
  // a mark at the right edge from wrapping to the left of the next row.
  const cell = 1.5
  const separation = 5.5
  const pad = Math.floor(separation / cell)
  const stride = Math.ceil(width / cell) + 2 * pad
  const occupied = new Uint8Array(stride * (Math.ceil(height / cell) + 2 * pad))
  const offsets: number[] = []
  for (let y = -pad; y <= pad; y++) {
    for (let x = -pad; x <= pad; x++) {
      if (Math.hypot(x, y) * cell <= separation) offsets.push(y * stride + x)
    }
  }

  function trace(x: number, y: number, direction: 1 | -1) {
    const points = []
    let u = 0
    let v = 0
    for (let i = 0; i < limit; i++) {
      if (x < 0 || x >= width || y >= height || (x - cx) ** 2 + (y - cy) ** 2 > (radius - rimGap) ** 2) break
      const index = (Math.floor(y / cell) + pad) * stride + Math.floor(x / cell) + pad
      if (occupied[index]) break
      const wind = weatherAt(data, (x - cx) / radius, (cy - y) / radius)
      if (!wind) break
      const speed = Math.hypot(wind.dx, wind.dy)
      if (speed < 1.5 || (i > 0 && u * wind.dx + v * wind.dy < .45 * speed)) break
      const depth = Math.sqrt(1 - ((x - cx) / radius) ** 2 - ((cy - y) / radius) ** 2)
      const light = .36 + .64 * Math.min(1, depth / .21)
      points.push({ x, y, index, speed, light })
      u = wind.dx / speed
      v = wind.dy / speed
      x += direction * step * u
      y += direction * step * v
    }
    return points
  }

  // Shuffle screen cells so that a converging flow never favors one side.
  // Every step still samples the native quarter-degree wind grid.
  const pitch = 6
  const columns = Math.ceil(width / pitch)
  const seeds = Uint32Array.from({ length: columns * Math.ceil(height / pitch) }, (_, i) => i)
  const tracks = []
  for (let remaining = seeds.length; remaining > 0;) {
    const pick = Math.floor(random() * remaining)
    const seed = seeds[pick]
    seeds[pick] = seeds[--remaining]
    const x = (seed % columns + random()) * pitch
    const y = (Math.floor(seed / columns) + random()) * pitch
    const forward = trace(x, y, 1)
    if (!forward.length) continue
    const path = trace(x, y, -1).slice(1).reverse().concat(forward)
    if (path.length < (compact ? 10 : 12)) continue

    let total = 0
    for (let i = 0; i < path.length; i++) {
      total += path[i].speed
      for (const offset of offsets) occupied[path[i].index + offset] = 1
      // Ignore adjacent samples, but stop a tight vortex before it retraces itself.
      if (i + 4 < path.length && occupied[path[i + 4].index]) path.length = i + 4
    }
    const speed = total / path.length
    const strength = Math.min(1, speed / 32)
    const length = Math.round((compact ? 7 + 4 * strength : 10 + 7 * strength) + 2 * random())
    const cycle = 2 * (length + 1 + 2 * random())
    const rate = (5 + 30 * (1 - Math.exp(-speed / 25))) / step
    tracks.push({ path, length, cycle, rate, phase: cycle * random() })
  }
  return { tracks, radius }
}

export function createHorizon(canvas: HTMLCanvasElement, data: Forecast) {
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  const ratio = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.round(width * ratio)
  canvas.height = Math.round(height * ratio)
  const ctx = canvas.getContext("2d")!
  ctx.scale(ratio, ratio)
  const { tracks, radius } = traceWind(data, width, height)
  const limb = new Path2D()
  const angleStep = 6 / radius
  const halfCount = Math.ceil(Math.asin(width / (2 * radius)) / angleStep)
  for (let i = -halfCount; i <= halfCount; i++) {
    const angle = i * angleStep
    const x = width / 2 + radius * Math.sin(angle)
    const y = 3 + radius * (1 - Math.cos(angle))
    limb.rect(x - 1, y - 1, 2, 2)
  }

  return (seconds: number) => {
    ctx.clearRect(0, 0, width, height)
    ctx.globalAlpha = .13
    ctx.fill(limb)
    for (const { path, length, cycle, rate, phase } of tracks) {
      const end = path.length - 1
      // Loop the pulses along the path without resetting the whole trail at once.
      for (let head = (phase + seconds * rate) % cycle; head < end + 2 * length; head += cycle) {
        for (let j = 0; j < length; j++) {
          const t = head - 2 * j
          if (t < 0) break
          if (t >= end) continue
          const i = Math.floor(t)
          const f = t - i
          const a = path[i]
          const b = path[i + 1]
          const x = a.x + f * (b.x - a.x)
          const y = a.y + f * (b.y - a.y)
          const light = a.light + f * (b.light - a.light)
          const weight = 1 - j / length
          const size = pixelSize * (.82 + .18 * weight)
          ctx.globalAlpha = light * weight ** .86 * Math.min(1, t / 4, (end - t) / 4)
          ctx.fillRect(x - size / 2, y - size / 2, size, size)
        }
      }
    }
    // Apply the 50% opacity cap once to the entire layer.
    ctx.globalCompositeOperation = "destination-in"
    ctx.globalAlpha = opacity
    ctx.fillRect(0, 0, width, height)
    ctx.globalCompositeOperation = "source-over"
  }
}
