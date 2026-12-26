"use client"

import { Moon, Sun } from "lucide-react"
import { Bilingual } from "@/components/bilingual"
import { useLanguage, useLanguageReady } from "@/context/language-context"
import { useTheme } from "@/context/theme-context"
import { useAnimation } from "@/context/animation-context"
import { cn } from "@/lib/utils"

export const SWITCH_BUTTON = "group inline-flex h-11 shrink-0 items-center justify-center rounded-full focus-visible:[outline:none]"
export const SWITCH_TRACK = "relative block h-7 rounded-full border border-control-border bg-control-surface shadow-switch-track transition-colors duration-150 group-hover:border-foreground/60"
export const SWITCH_THUMB = "absolute inset-y-0.5 left-0.5 w-[calc(50%-0.125rem)] rounded-full border border-control-border bg-card shadow-switch-thumb dark:bg-accent"

export function ThemeToggle() {
  const { theme, setTheme, ready } = useTheme()
  const { enabled } = useAnimation()
  const { language } = useLanguage()
  const langReady = useLanguageReady()
  const isDark = theme === "dark"

  return (
    <button
      type="button"
      data-theme-toggle=""
      className={SWITCH_BUTTON}
      onClick={() => {
        if (!ready) return
        setTheme(isDark ? "light" : "dark")
      }}
      aria-label={langReady ? (language === "en" ? "Dark theme" : "深色主题") : undefined}
      aria-pressed={ready ? isDark : undefined}
      aria-disabled={!ready || undefined}
    >
      <span
        aria-hidden="true"
        className={cn(
          SWITCH_TRACK,
          "w-[3.25rem] group-focus-visible:[outline:2px_solid_hsl(var(--ring))] group-focus-visible:outline-offset-2 group-focus-visible:forced-colors:[outline-color:Highlight]",
        )}
      >
        <span
          className={cn(
            SWITCH_THUMB,
            "flex translate-x-full items-center justify-center text-foreground dark:translate-x-0 forced-colors:border-[ButtonText] forced-colors:bg-[Highlight] dark:forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]",
            ready && enabled && "transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
          )}
        >
          <Moon className="hidden h-3.5 w-3.5 dark:block" strokeWidth={1.75} />
          <Sun className="block h-3.5 w-3.5 dark:hidden" strokeWidth={1.75} />
        </span>
      </span>
      {!langReady && (
        <span className="sr-only">
          <Bilingual en="Dark theme" zh="深色主题" />
        </span>
      )}
    </button>
  )
}
