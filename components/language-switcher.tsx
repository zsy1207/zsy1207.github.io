"use client"

import { useEffect, useId, useState } from "react"
import { Bilingual } from "@/components/bilingual"
import { useLanguage, useLanguageReady } from "@/context/language-context"
import { useAnimation } from "@/context/animation-context"
import { SWITCH_THUMB, SWITCH_TRACK } from "@/components/theme-toggle"
import { cn } from "@/lib/utils"

const LANGUAGE_BUTTON =
  "group relative inline-flex h-11 min-w-11 items-center justify-center rounded-full tracking-normal transition-colors duration-150 focus-visible:z-10 focus-visible:[outline:none]"
const LANGUAGE_SEGMENT =
  "inline-flex h-7 w-full items-center justify-center rounded-full group-focus-visible:[outline:2px_solid_hsl(var(--ring))] group-focus-visible:outline-offset-2 group-focus-visible:forced-colors:[outline-color:Highlight]"

/** Two-option language toggle group matching the theme toggle pill aesthetic. */
export function LanguageSwitcher() {
  const { language, setLanguage } = useLanguage()
  const ready = useLanguageReady()
  const { enabled } = useAnimation()
  const groupLabelId = useId()
  const isEnglish = language === "en"
  const [motionReady, setMotionReady] = useState(false)

  useEffect(() => {
    if (!ready) return
    // Commit the restored preference without sliding on initial hydration, then
    // enable transitions for deliberate user toggles after the next paint.
    let nextFrame = 0
    const firstFrame = window.requestAnimationFrame(() => {
      nextFrame = window.requestAnimationFrame(() => setMotionReady(true))
    })
    return () => {
      window.cancelAnimationFrame(firstFrame)
      window.cancelAnimationFrame(nextFrame)
    }
  }, [ready])

  return (
    <div
      role="group"
      data-language-switcher=""
      aria-label={ready ? (isEnglish ? "Language" : "语言") : undefined}
      aria-labelledby={ready ? undefined : groupLabelId}
      className="group relative inline-grid h-11 shrink-0 grid-cols-2 items-center text-[0.8125rem] font-medium leading-none tracking-normal"
    >
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2">
        <span className={cn(SWITCH_TRACK, "w-full")}>
          <span
            className={cn(
              SWITCH_THUMB,
              "lang-switch-thumb forced-colors:border-2 forced-colors:border-[Highlight] forced-colors:bg-[ButtonFace] dark:forced-colors:bg-[ButtonFace]",
              motionReady && enabled && "transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
              !isEnglish && "translate-x-full",
            )}
          />
        </span>
      </span>
      {!ready && (
        <span id={groupLabelId} className="sr-only">
          <Bilingual en="Language" zh="语言" />
        </span>
      )}
      <button
        type="button"
        lang="en"
        aria-pressed={ready ? isEnglish : undefined}
        aria-disabled={!ready || undefined}
        onClick={() => {
          if (!ready) return
          setLanguage("en")
        }}
        className={cn(
          LANGUAGE_BUTTON,
          "lang-switch-en",
          ready
            ? isEnglish
              ? "text-foreground forced-colors:text-[ButtonText]"
              : "text-muted-foreground hover:text-foreground forced-colors:text-[ButtonText]"
            : "hover:text-foreground forced-colors:text-[ButtonText]",
        )}
      >
        <span className={LANGUAGE_SEGMENT}>EN</span>
      </button>
      <button
        type="button"
        lang="zh-CN"
        aria-pressed={ready ? !isEnglish : undefined}
        aria-disabled={!ready || undefined}
        onClick={() => {
          if (!ready) return
          setLanguage("zh")
        }}
        className={cn(
          LANGUAGE_BUTTON,
          "lang-switch-zh",
          ready
            ? !isEnglish
              ? "text-foreground forced-colors:text-[ButtonText]"
              : "text-muted-foreground hover:text-foreground forced-colors:text-[ButtonText]"
            : "hover:text-foreground forced-colors:text-[ButtonText]",
        )}
      >
        <span className={LANGUAGE_SEGMENT}>中文</span>
      </button>
    </div>
  )
}
