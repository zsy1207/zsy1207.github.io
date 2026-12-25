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

interface SharedResizeObserverState {
  ctor: typeof ResizeObserver
  observer: ResizeObserver
  callbacks: WeakMap<Element, Set<() => void>>
}

let sharedResizeObserverState: SharedResizeObserverState | null = null

function getSharedResizeObserverState(): SharedResizeObserverState | null {
  if (typeof ResizeObserver === "undefined") {
    return null
  }
  if (!sharedResizeObserverState || sharedResizeObserverState.ctor !== ResizeObserver) {
    const callbacks = new WeakMap<Element, Set<() => void>>()
    const observer = new ResizeObserver((entries) => {
      const pending = new Set<() => void>()
      for (const entry of entries) {
        const subscribers = callbacks.get(entry.target)
        if (subscribers) {
          for (const callback of subscribers) {
            pending.add(callback)
          }
        }
      }
      for (const callback of pending) {
        callback()
      }
    })
    sharedResizeObserverState = { ctor: ResizeObserver, observer, callbacks }
  }
  return sharedResizeObserverState
}

function observeResizeTarget(
  state: SharedResizeObserverState,
  target: Element,
  callback: () => void,
): boolean {
  let subscribers = state.callbacks.get(target)
  const isNewTarget = !subscribers
  if (!subscribers) {
    subscribers = new Set()
    state.callbacks.set(target, subscribers)
    state.observer.observe(target)
  }
  subscribers.add(callback)
  return isNewTarget
}

function unobserveResizeTarget(
  state: SharedResizeObserverState,
  target: Element,
  callback: () => void,
): void {
  const subscribers = state.callbacks.get(target)
  if (!subscribers) return
  subscribers.delete(callback)
  if (subscribers.size === 0) {
    state.callbacks.delete(target)
    state.observer.unobserve(target)
  }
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

  const observerState = getSharedResizeObserverState()
  const firstChild = observerState ? el.firstElementChild : null

  if (observerState) {
    let observedNewTarget = observeResizeTarget(observerState, el, update)
    if (firstChild) {
      observedNewTarget =
        observeResizeTarget(observerState, firstChild, update) || observedNewTarget
    }
    if (!observedNewTarget) {
      scheduleUpdate()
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
    if (observerState) {
      unobserveResizeTarget(observerState, el, update)
      if (firstChild) {
        unobserveResizeTarget(observerState, firstChild, update)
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
