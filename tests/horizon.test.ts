import assert from "node:assert/strict"
import { test } from "node:test"
import { isForecast, projectPoint, sample, weatherAt } from "../lib/aifs"
import forecast from "../public/aifs.json"

test("the forecast contains only the two 1-degree 500 hPa wind grids", () => {
  assert.ok(isForecast(forecast))
  assert.equal(forecast.levelHpa, 500)
  assert.deepEqual(Object.keys(forecast).filter(k => Array.isArray(forecast[k as keyof typeof forecast])).sort(), ["u", "v"])
  assert.equal(forecast.u.length, 91 * 360)
  assert.equal(forecast.v.length, 91 * 360)
  assert.equal(sample(forecast.u, -172, 45), forecast.u[45 * 360 + 188])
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
  const index = 45 * 360 + 188
  assert.ok(Math.abs(wind.dx - forecast.u[index] / 10) < 1e-8)
  assert.ok(Math.abs(wind.dy + forecast.v[index] / 10 * Math.cos(74 * Math.PI / 180)) < 1e-8)
  assert.equal(projectPoint(188, 65), null)
  assert.equal(weatherAt(forecast, 1, 1), null)
})

test("wind sampling is continuous across the date line", () => {
  assert.equal(sample(forecast.u, 180.25, 48), sample(forecast.u, -179.75, 48))
  assert.equal(sample(forecast.v, 180.25, 48), sample(forecast.v, -179.75, 48))
})
