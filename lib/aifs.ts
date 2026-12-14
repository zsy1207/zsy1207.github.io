// Native quarter-degree nodes, including both edges of the North Pacific crop.
const grid = { step: .25, west: 154, east: 222, south: 21, north: 62 } as const
const columns = (grid.east - grid.west) / grid.step + 1
const rows = (grid.north - grid.south) / grid.step + 1

export interface Forecast {
  run: string
  valid: string
  levelHpa: 500
  grid: typeof grid
  u: number[]
  v: number[]
}

export function isForecast(value: unknown): value is Forecast {
  if (!value || typeof value !== "object") return false
  const data = value as Forecast
  return data.levelHpa === 500
    && data.grid?.step === grid.step
    && data.grid.west === grid.west && data.grid.east === grid.east
    && data.grid.north === grid.north && data.grid.south === grid.south
    && [data.run, data.valid].every(t => typeof t === "string" && t.endsWith("Z") && Number.isFinite(Date.parse(t)))
    && Date.parse(data.valid) >= Date.parse(data.run)
    && [data.u, data.v].every(field => Array.isArray(field) && field.length === columns * rows && field.every(Number.isFinite))
}

export function sample(field: number[], lon: number, lat: number) {
  const x = ((lon % 360 + 360) % 360 - grid.west) / grid.step
  const y = (grid.north - lat) / grid.step
  if (x < 0 || x > columns - 1 || y < 0 || y > rows - 1) return null
  const column = Math.floor(x)
  const row = Math.floor(y)
  const next = Math.min(columns - 1, column + 1)
  const at = (i: number) => field[i * columns + column] * (1 - (x - column))
    + field[i * columns + next] * (x - column)
  return at(row) * (1 - (y - row)) + at(Math.min(rows - 1, row + 1)) * (y - row)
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
  const east = sample(data.u, lon, lat / rad)
  const north = sample(data.v, lon, lat / rad)
  if (east === null || north === null) return null
  const u = east / 10
  const v = north / 10
  const dx = u * Math.cos(delta) - v * Math.sin(lat) * Math.sin(delta)
  const dy = -u * sinTilt * Math.sin(delta)
    - v * (cosTilt * Math.cos(lat) + sinTilt * Math.sin(lat) * Math.cos(delta))
  return { dx, dy }
}
