"use client"

import { Moon, Sun } from "lucide-react"
import { useLanguage } from "@/context/language-context"
import { useTheme } from "@/context/theme-context"
import { useAnimation } from "@/context/animation-context"
import { cn } from "@/lib/utils"

export const SWITCH_BUTTON = "focus-ring group inline-flex h-11 shrink-0 items-center justify-center rounded-full"
export const SWITCH_TRACK = "relative block h-7 rounded-full border border-control-border bg-control-surface shadow-[inset_0_1px_2px_hsl(var(--foreground)/0.05)] transition-colors duration-150 group-hover:border-foreground/60 dark:shadow-[inset_0_1px_2px_rgb(0_0_0/0.3)]"
export const SWITCH_THUMB = "absolute inset-y-0.5 left-0.5 w-[calc(50%-0.125rem)] rounded-full border border-control-border bg-card shadow-[0_1px_3px_hsl(var(--foreground)/0.12)] dark:bg-accent dark:shadow-[0_1px_3px_rgb(0_0_0/0.4)]"

export function ThemeToggle() {
  const { theme, setTheme } = useTheme()
  const { enabled } = useAnimation()
  const { language } = useLanguage()
  const isDark = theme === "dark"

  return (
    <button
      type="button"
      className={SWITCH_BUTTON}
      onClick={() => setTheme(isDark ? "light" : "dark")}
      aria-label={language === "en" ? "Toggle color theme" : "切换明暗主题"}
      aria-pressed={isDark}
    >
      <span aria-hidden="true" className={`${SWITCH_TRACK} w-[3.25rem]`}>
        <span
          className={cn(
            SWITCH_THUMB,
            "flex items-center justify-center text-foreground forced-colors:border-[ButtonText] forced-colors:bg-[Highlight] dark:forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]",
            enabled && "transition-transform duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
            !isDark && "translate-x-full",
          )}
        >
          {isDark ? (
            <Moon className="h-3.5 w-3.5" strokeWidth={1.75} />
          ) : (
            <Sun className="h-3.5 w-3.5" strokeWidth={1.75} />
          )}
        </span>
      </span>
    </button>
  )
}
