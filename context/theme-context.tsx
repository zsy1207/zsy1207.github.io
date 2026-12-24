"use client"

import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react"
import { usePreference } from "@/lib/use-preference"

type Theme = "light" | "dark"
const THEMES: readonly Theme[] = ["light", "dark"]
const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)"

function systemTheme(): Theme {
  return window.matchMedia(DARK_SCHEME_QUERY).matches ? "dark" : "light"
}

function subscribeToSystemTheme(listener: () => void) {
  const media = window.matchMedia(DARK_SCHEME_QUERY)
  media.addEventListener("change", listener)
  return () => media.removeEventListener("change", listener)
}

const ThemeContext = createContext<{ theme: Theme; setTheme: (theme: Theme) => void; ready: boolean } | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { value: theme, update: setTheme, ready } = usePreference(
    "theme",
    "light",
    THEMES,
    systemTheme,
    subscribeToSystemTheme,
  )
  useEffect(() => {
    if (ready) document.documentElement.classList.toggle("dark", theme === "dark")
  }, [theme, ready])
  const value = useMemo(() => ({ theme, setTheme, ready }), [theme, setTheme, ready])
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) throw new Error("useTheme requires ThemeProvider")
  return context
}
