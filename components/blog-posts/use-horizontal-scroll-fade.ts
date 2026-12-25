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

let sharedResizeObserver: ResizeObserver | null = null
let sharedResizeObserverCtor: typeof ResizeObserver | null = null
const resizeCallbacks = new WeakMap<Element, () => void>()

function getSharedResizeObserver(): ResizeObserver | null {
  if (typeof ResizeObserver === "undefined") {
    return null
  }
  if (!sharedResizeObserver || sharedResizeObserverCtor !== ResizeObserver) {
    sharedResizeObserverCtor = ResizeObserver
    sharedResizeObserver = new ResizeObserver((entries) => {
      const callbacks = new Set<() => void>()
      for (const entry of entries) {
        const callback = resizeCallbacks.get(entry.target)
        if (callback) {
          callbacks.add(callback)
        }
      }
      for (const callback of callbacks) {
        callback()
      }
    })
  }
  return sharedResizeObserver
}

export function attachHorizontalScrollFade(
  el: HTMLElement,
  onFadeStateChange: (next: ScrollFadeState) => void,
): () => void {
  let rafId: number | null = null
  let disposed = false

  const update = () => {
    if (disposed) return
    const next = computeScrollFadeState(el.scrollLeft, el.clientWidth, el.scrollWidth)
    onFadeStateChange(next)
  }

  const scheduleUpdate = () => {
    if (disposed || rafId !== null) return
    if (typeof requestAnimationFrame === "function") {
      rafId = requestAnimationFrame(() => {
        rafId = null
        update()
      })
    } else {
      update()
    }
  }

  el.addEventListener("scroll", scheduleUpdate, { passive: true })

  const observer = getSharedResizeObserver()
  const firstChild = observer ? el.firstElementChild : null

  if (observer) {
    resizeCallbacks.set(el, update)
    observer.observe(el)
    if (firstChild) {
      resizeCallbacks.set(firstChild, update)
      observer.observe(firstChild)
    }
  } else {
    scheduleUpdate()
    if (typeof window !== "undefined") {
      window.addEventListener("resize", scheduleUpdate, { passive: true })
    }
  }

  return () => {
    disposed = true
    el.removeEventListener("scroll", scheduleUpdate)
    if (rafId !== null) {
      if (typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(rafId)
      }
      rafId = null
    }
    if (observer) {
      observer.unobserve(el)
      resizeCallbacks.delete(el)
      if (firstChild) {
        observer.unobserve(firstChild)
        resizeCallbacks.delete(firstChild)
      }
    } else if (typeof window !== "undefined") {
      window.removeEventListener("resize", scheduleUpdate)
    }
  }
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

    return attachHorizontalScrollFade(el, (next) => {
      setFadeState((prev) => (prev === next ? prev : next))
    })
  }, [ref, enabled])

  return fadeState
}
