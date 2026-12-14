"use client"

import { useEffect, useRef, useState } from "react"
import { Wind } from "lucide-react"
import { useAnimation } from "@/context/animation-context"
import { useLanguage } from "@/context/language-context"
import { isForecast, type Forecast } from "@/lib/aifs"
import { createHorizon } from "@/lib/horizon"

function formatTime(time: string) {
  return time.slice(5, 10) + " " + time.slice(11, 16) + " UTC"
}

export function WeatherHorizon() {
  const ref = useRef<HTMLCanvasElement>(null)
  const { enabled } = useAnimation()
  const { language } = useLanguage()
  const [forecast, setForecast] = useState<Forecast>()

  useEffect(() => {
    const controller = new AbortController()
    async function refresh() {
      if (document.hidden) return
      try {
        const response = await fetch("/aifs.json", { cache: "no-cache", signal: controller.signal })
        if (!response.ok) return
        const data: unknown = await response.json()
        if (isForecast(data)) {
          setForecast(prev => !prev || data.valid > prev.valid || (data.valid === prev.valid && data.run > prev.run)
            ? data : prev)
        }
      } catch {
        // Retain the last verified frame if the network is offline.
      }
    }
    refresh()
    const interval = window.setInterval(refresh, 15 * 60_000)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      controller.abort()
      window.clearInterval(interval)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [])

  useEffect(() => {
    const canvas = ref.current
    if (!canvas || !forecast) return
    let frame = 0
    let visible = false
    let last = 0
    let elapsed = 0
    let draw: ReturnType<typeof createHorizon> | undefined
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      if (now - last >= 32) {
        elapsed += Math.min(now - last, 100) / 1000
        last = now
        draw?.(elapsed)
      }
    }
    const sync = () => {
      const running = visible && !document.hidden && enabled
      if (running && !frame) {
        last = performance.now()
        frame = requestAnimationFrame(tick)
      } else if (!running) {
        cancelAnimationFrame(frame)
        frame = 0
      }
    }
    const view = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      sync()
    })
    const resize = new ResizeObserver(() => {
      if (!canvas.clientWidth || !canvas.clientHeight) return
      draw = createHorizon(canvas, forecast)
      draw(elapsed)
    })
    resize.observe(canvas)
    view.observe(canvas)
    document.addEventListener("visibilitychange", sync)
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      view.disconnect()
      document.removeEventListener("visibilitychange", sync)
    }
  }, [forecast, enabled])

  return (
    <>
      <canvas aria-hidden="true" ref={ref} className="weather-horizon dark:invert" />
      {forecast && (
        <a className="weather-credit focus-ring" href="https://www.ecmwf.int/en/forecasts/datasets/open-data"
          title={`ECMWF AIFS · Run ${formatTime(forecast.run)} · ${forecast.levelHpa} hPa wind · ${forecast.grid.step}° grid · CC BY 4.0`}>
          <Wind aria-hidden="true" size={15} strokeWidth={1.6} />
          <span>ECMWF AIFS · {forecast.levelHpa} hPa {language === "en" ? "wind" : "风场"} · <time dateTime={forecast.valid}>{formatTime(forecast.valid)}</time></span>
        </a>
      )}
    </>
  )
}
