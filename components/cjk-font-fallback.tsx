"use client"

import { useEffect } from "react"
import { ensureCjkFontFallback } from "@/lib/cjk-font-fallback"

export function CjkFontFallback() {
  useEffect(() => {
    void ensureCjkFontFallback().catch(() => {
      // Non-fatal: keep page interactive even if the async font chunk fails to load.
    })
  }, [])

  return null
}
