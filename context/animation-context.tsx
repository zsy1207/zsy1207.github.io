"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react"

interface AnimationContextType {
  enabled: boolean
  toggleAnimations: () => void
}

const AnimationContext = createContext<AnimationContextType | undefined>(undefined)
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)"

function subscribeToMotionPreference(listener: () => void) {
  const media = window.matchMedia(REDUCED_MOTION_QUERY)
  media.addEventListener("change", listener)
  return () => media.removeEventListener("change", listener)
}

function getReducedMotionPreference() {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches
}

// Match the default normal-motion client snapshot during hydration; CSS
// @media (prefers-reduced-motion: reduce) and THEME_INIT_SCRIPT already
// disable motion before first paint when reduced motion is requested.
function getServerPreference() { return false }

export function AnimationProvider({ children }: { children: ReactNode }) {
  const prefersReducedMotion = useSyncExternalStore(subscribeToMotionPreference, getReducedMotionPreference, getServerPreference)
  const [animationsRequested, setAnimationsRequested] = useState(true)
  const enabled = animationsRequested && !prefersReducedMotion
  const toggleAnimations = useCallback(() => setAnimationsRequested((previous) => !previous), [])
  const value = useMemo(() => ({ enabled, toggleAnimations }), [enabled, toggleAnimations])

  useEffect(() => {
    // Combine the subscribed snapshot with a live matchMedia read so the
    // initial hydration effect (before React's external-store correction)
    // never temporarily overwrites pre-paint data-motion="reduced" with "full".
    const liveReducedMotion = prefersReducedMotion || getReducedMotionPreference()
    const nextMotion = animationsRequested && !liveReducedMotion ? "full" : "reduced"
    if (document.documentElement.dataset.motion !== nextMotion) {
      document.documentElement.dataset.motion = nextMotion
    }
  }, [animationsRequested, prefersReducedMotion])

  return (
    <AnimationContext.Provider value={value}>
      {children}
    </AnimationContext.Provider>
  )
}

export function useAnimation() {
  const context = useContext(AnimationContext)
  if (!context) throw new Error("useAnimation must be used within an AnimationProvider")
  return context
}
