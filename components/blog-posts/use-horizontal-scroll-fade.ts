"use client"

import { useEffect, useState, type RefObject } from "react"

export type ScrollFadeState = "none" | "left" | "right" | "both"

const SCROLL_EPSILON = 2

export function computeScrollFadeState(
  scrollLeft: number,
  clientWidth: number,
  scrollWidth: number,
): ScrollFadeState {
  if (scrollWidth <= clientWidth + SCROLL_EPSILON) return "none"
  const canScrollLeft = scrollLeft > SCROLL_EPSILON
  const canScrollRight = scrollLeft + clientWidth < scrollWidth - SCROLL_EPSILON
  if (canScrollLeft && canScrollRight) return "both"
  if (canScrollLeft) return "left"
  if (canScrollRight) return "right"
  return "none"
}

export function useHorizontalScrollFade(
  ref: RefObject<HTMLElement | null>,
  enabled = true,
): ScrollFadeState {
  const [fadeState, setFadeState] = useState<ScrollFadeState>("none")

  useEffect(() => {
    if (!enabled) {
      setFadeState("none")
      return
    }

    const el = ref.current
    if (!el) return

    const update = () => {
      const next = computeScrollFadeState(el.scrollLeft, el.clientWidth, el.scrollWidth)
      setFadeState((prev) => (prev === next ? prev : next))
    }

    update()
    el.addEventListener("scroll", update, { passive: true })

    let observer: ResizeObserver | null = null
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(update)
      observer.observe(el)
      if (el.firstElementChild) {
        observer.observe(el.firstElementChild)
      }
    }

    window.addEventListener("resize", update, { passive: true })

    return () => {
      el.removeEventListener("scroll", update)
      window.removeEventListener("resize", update)
      observer?.disconnect()
    }
  }, [ref, enabled])

  return fadeState
}
