"use client"

import { useEffect, useState } from "react"
import { useLanguage, useLanguageReady } from "@/context/language-context"
import { useAnimation } from "@/context/animation-context"
import { SWITCH_THUMB, SWITCH_TRACK } from "@/components/theme-toggle"
import { cn } from "@/lib/utils"

const LANGUAGE_BUTTON =
  "focus-ring relative inline-flex h-11 min-w-11 items-center justify-center rounded-full tracking-normal transition-colors duration-150 focus-visible:z-10"

/** Two-option language toggle group matching the theme toggle pill aesthetic. */
export function LanguageSwitcher() {
  const { language, setLanguage } = useLanguage()
  const ready = useLanguageReady()
  const { enabled } = useAnimation()
  const isEnglish = language === "en"
  const [motionReady, setMotionReady] = useState(false)

  useEffect(() => {
    if (!ready) return
    // A delayed hydration can follow the English SSR failsafe. Commit the
    // restored preference without sliding, then enable later transitions only
    // after the browser has had a chance to paint the restored position.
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
      aria-label={isEnglish ? "Language" : "语言"}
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
      <button
        type="button"
        lang="en"
        aria-pressed={isEnglish}
        onClick={() => setLanguage("en")}
        className={cn(
          LANGUAGE_BUTTON,
          isEnglish
            ? "text-foreground forced-colors:text-[ButtonText]"
            : "text-muted-foreground hover:text-foreground forced-colors:text-[ButtonText]",
        )}
      >
        EN
      </button>
      <button
        type="button"
        lang="zh-CN"
        aria-pressed={!isEnglish}
        onClick={() => setLanguage("zh")}
        className={cn(
          LANGUAGE_BUTTON,
          !isEnglish
            ? "text-foreground forced-colors:text-[ButtonText]"
            : "text-muted-foreground hover:text-foreground forced-colors:text-[ButtonText]",
        )}
      >
        中文
      </button>
    </div>
  )
}
