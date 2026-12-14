import assert from "node:assert/strict"
import { test } from "node:test"
import { isForecast, projectPoint, sample, weatherAt } from "../lib/aifs"
import { traceWind } from "../lib/horizon"
import forecast from "../public/aifs.json"

test("the forecast contains native 0.25-degree 500 hPa wind grids", () => {
  assert.ok(isForecast(forecast))
  assert.equal(forecast.levelHpa, 500)
  assert.deepEqual(Object.keys(forecast).filter(k => Array.isArray(forecast[k as keyof typeof forecast])).sort(), ["u", "v"])
  assert.deepEqual(forecast.grid, { step: .25, west: 154, east: 222, north: 62, south: 21 })
  assert.equal(forecast.u.length, 165 * 273)
  assert.equal(forecast.v.length, 165 * 273)
  assert.equal(isForecast({ ...forecast, grid: undefined }), false)
  assert.equal(isForecast({ ...forecast, grid: { ...forecast.grid, step: 1 } }), false)
  assert.equal(isForecast({ ...forecast, levelHpa: 850 }), false)
  assert.equal(isForecast({ ...forecast, levelHpa: undefined }), false)
  assert.equal(isForecast({ ...forecast, v: [] }), false)
})

test("the North Pacific projection preserves wind components at the central meridian", () => {
  assert.ok(isForecast(forecast))
  const point = projectPoint(188, 45)
  assert.ok(point)
  const wind = weatherAt(forecast, point.x, point.y)
  assert.ok(wind)
  const index = (62 - 45) * 4 * 273 + (188 - 154) * 4
  assert.ok(Math.abs(wind.dx - forecast.u[index] / 10) < 1e-8)
  assert.ok(Math.abs(wind.dy + forecast.v[index] / 10 * Math.cos(74 * Math.PI / 180)) < 1e-8)
  assert.equal(projectPoint(188, 65), null)
  assert.equal(weatherAt(forecast, 1, 1), null)
})

test("native nodes and interpolation are continuous across the date line", () => {
  for (const field of [forecast.u, forecast.v]) {
    const i = (62 - 48.25) * 4 * 273 + (180 - 154) * 4
    assert.equal(sample(field, 179.75, 48.25), field[i - 1])
    assert.equal(sample(field, -179.75, 48.25), field[i + 1])
    assert.equal(sample(field, 180.125, 48.125), (field[i] + field[i + 1] + field[i + 273] + field[i + 274]) / 4)
    assert.equal(sample(field, 154, 62), field[0])
    assert.equal(sample(field, -138, 21), field[field.length - 1])
    assert.equal(sample(field, 153.75, 50), null)
    assert.equal(sample(field, 180, 20.75), null)
  }
})

test("calm air leaves no stationary wind pixels", () => {
  assert.ok(isForecast(forecast))
  const calm = { ...forecast, u: forecast.u.map(() => 0), v: forecast.v.map(() => 0) }
  assert.equal(traceWind(calm, 375, 112).tracks.length, 0)
})

test("trails follow eastward flow, stay inside the rim and do not retrace occupied cells", () => {
  assert.ok(isForecast(forecast))
  const wind = { ...forecast, u: forecast.u.map(() => 120), v: forecast.v.map(() => 0) }
  const { tracks, radius } = traceWind(wind, 390, 112)
  assert.ok(tracks.length > 0)
  const cells = new Set<number>()
  for (const { path, rate } of tracks) {
    assert.ok(rate > 0)
    for (const [i, point] of path.entries()) {
      assert.ok(point.x >= 0 && point.x < 390 && point.y < 112)
      assert.ok(Math.hypot(point.x - 195, point.y - radius - 3) <= radius - 6)
      assert.ok(i === 0 || point.x > path[i - 1].x)
      assert.ok(!cells.has(point.index))
      cells.add(point.index)
    }
  }
})
