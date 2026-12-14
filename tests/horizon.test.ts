import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { isForecast, projectPoint, sample, weatherAt } from "../lib/aifs"
import { traceWind } from "../lib/horizon"

const forecast: unknown = JSON.parse(readFileSync("public/aifs.json", "utf8"))

test("the forecast contains native 0.25-degree 500 hPa wind grids", () => {
  assert.ok(isForecast(forecast))
  assert.equal(forecast.levelHpa, 500)
  assert.deepEqual(Object.keys(forecast).filter(k => Array.isArray(forecast[k as keyof typeof forecast])).sort(), ["u", "v"])
  assert.deepEqual(forecast.grid, { step: .25, west: -180, east: 179.75, north: 90, south: -60 })
  assert.equal(forecast.u.length, 601 * 1440)
  assert.equal(forecast.v.length, 601 * 1440)
  assert.equal(isForecast({ ...forecast, grid: undefined }), false)
  assert.equal(isForecast({ ...forecast, grid: { ...forecast.grid, step: 1 } }), false)
  assert.equal(isForecast({ ...forecast, levelHpa: 850 }), false)
  assert.equal(isForecast({ ...forecast, levelHpa: undefined }), false)
  assert.equal(isForecast({ ...forecast, v: [] }), false)
})

test("the globe is centered on East Asia and projects local wind into screen coordinates", () => {
  assert.ok(isForecast(forecast))
  assert.deepEqual(projectPoint(120, 30), { x: 0, y: 0 })
  const point = projectPoint(120, 45)
  assert.ok(point)
  const wind = weatherAt(forecast, point.x, point.y)
  assert.ok(wind)
  const index = (90 - 45) * 4 * 1440 + (120 + 180) * 4
  assert.ok(Math.abs(wind.dx - forecast.u[index] / 10) < 1e-8)
  assert.ok(Math.abs(wind.dy + forecast.v[index] / 10 * Math.cos(15 * Math.PI / 180)) < 1e-8)
  assert.equal(projectPoint(-60, -30), null)
  assert.equal(weatherAt(forecast, 1, 1), null)
})

test("native nodes and interpolation are continuous across the date line", () => {
  assert.ok(isForecast(forecast))
  for (const field of [forecast.u, forecast.v]) {
    const i = (90 - 48.25) * 4 * 1440
    assert.equal(sample(field, 179.75, 48.25), field[i + 1439])
    assert.equal(sample(field, 179.875, 48.25), (field[i + 1439] + field[i]) / 2)
    assert.equal(sample(field, -179.75, 48.25), field[i + 1])
    assert.equal(sample(field, 180.125, 48.125), (field[i] + field[i + 1] + field[i + 1440] + field[i + 1441]) / 4)
    assert.equal(sample(field, 180, 90), field[0])
    assert.equal(sample(field, 179.75, -60), field[field.length - 1])
    assert.equal(sample(field, 180, -60.25), null)
  }
})

test("calm air leaves no stationary wind pixels", () => {
  assert.ok(isForecast(forecast))
  const calm = { ...forecast, u: forecast.u.map(() => 0), v: forecast.v.map(() => 0) }
  assert.equal(traceWind(calm, 300, 300).tracks.length, 0)
})

test("trails follow eastward flow, stay inside the rim and do not retrace occupied cells", () => {
  assert.ok(isForecast(forecast))
  const wind = { ...forecast, u: forecast.u.map(() => 120), v: forecast.v.map(() => 0) }
  const { tracks, radius } = traceWind(wind, 360, 360)
  assert.equal(radius, 177)
  const quadrants = new Set<string>()
  const cells = new Set<number>()
  for (const { path, rate } of tracks) {
    assert.ok(rate > 0)
    for (const [i, point] of path.entries()) {
      assert.ok(Math.hypot(point.x - 180, point.y - 180) <= radius - 6)
      quadrants.add([point.x < 180, point.y < 180].join())
      // Eastward winds curve back to the left beyond the North Pole.
      if (i > 0 && point.y > 100) assert.ok(point.x > path[i - 1].x)
      assert.ok(!cells.has(point.index))
      cells.add(point.index)
    }
  }
  assert.equal(quadrants.size, 4)
})
