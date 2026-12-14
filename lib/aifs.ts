export interface Forecast {
  run: string
  valid: string
  levelHpa: 500
  u: number[]
  v: number[]
}

export function isForecast(value: unknown): value is Forecast {
  if (!value || typeof value !== "object") return false
  const data = value as Forecast
  return data.levelHpa === 500
    && [data.run, data.valid].every(t => typeof t === "string" && t.endsWith("Z") && Number.isFinite(Date.parse(t)))
    && Date.parse(data.valid) >= Date.parse(data.run)
    && [data.u, data.v].every(field => Array.isArray(field) && field.length === 360 * 91 && field.every(Number.isFinite))
}

// Northern Hemisphere, 1-degree grid starting at the pole and Greenwich.
export function sample(field: number[], lon: number, lat: number) {
  const x = (lon % 360 + 360) % 360
  const y = Math.min(90, Math.max(0, 90 - lat))
  const column = Math.floor(x)
  const row = Math.floor(y)
  const at = (i: number) => field[i * 360 + column] * (1 - (x - column))
    + field[i * 360 + (column + 1) % 360] * (x - column)
  return at(row) * (1 - (y - row)) + at(Math.min(90, row + 1)) * (y - row)
}

const rad = Math.PI / 180
const centralLongitude = 188
const sinTilt = Math.sin(-29 * rad)
const cosTilt = Math.cos(-29 * rad)

// Forward counterpart to weatherAt. Skip the far hemisphere at the horizon.
export function projectPoint(lon: number, lat: number) {
  const delta = (lon - centralLongitude) * rad
  const north = Math.sin(lat * rad)
  const front = Math.cos(lat * rad) * Math.cos(delta)
  if (north * sinTilt + front * cosTilt < 0) return null
  return { x: Math.cos(lat * rad) * Math.sin(delta), y: north * cosTilt - front * sinTilt }
}

// Invert the orthographic projection, then project the local east/north basis
// into the image plane. The limb faces the North Pacific at 61 N.
export function weatherAt(data: Forecast, x: number, y: number) {
  const depth = 1 - x * x - y * y
  if (depth < 0) return null
  const z = Math.sqrt(depth)
  const lat = Math.asin(y * cosTilt + z * sinTilt)
  const delta = Math.atan2(x, z * cosTilt - y * sinTilt)
  const lon = centralLongitude + delta / rad
  const u = sample(data.u, lon, lat / rad) / 10
  const v = sample(data.v, lon, lat / rad) / 10
  const dx = u * Math.cos(delta) - v * Math.sin(lat) * Math.sin(delta)
  const dy = -u * sinTilt * Math.sin(delta)
    - v * (cosTilt * Math.cos(lat) + sinTilt * Math.sin(lat) * Math.cos(delta))
  return { dx, dy }
}
