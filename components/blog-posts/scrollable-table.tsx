"use client"

import { useId, useRef, type ReactNode } from "react"
import { Bilingual } from "@/components/bilingual"
import { useHorizontalScrollFade } from "@/components/blog-posts/use-horizontal-scroll-fade"
import { useLanguage, useLanguageReady, type Language } from "@/context/language-context"
import { toBcp47LanguageTag } from "@/lib/language"

export function getScrollableTableLabel(language: Language): string {
  return language === "en" ? "Scrollable table" : "可横向滚动的表格"
}

export function ScrollableTable({ children }: { children: ReactNode }) {
  const { language } = useLanguage()
  const ready = useLanguageReady()
  const labelId = useId()
  const scrollRef = useRef<HTMLDivElement>(null)
  const scrollFade = useHorizontalScrollFade(scrollRef, true)

  return (
    <>
      <span
        id={labelId}
        lang={ready ? toBcp47LanguageTag(language) : undefined}
        hidden={ready || undefined}
        className={ready ? undefined : "sr-only"}
      >
        <Bilingual en={getScrollableTableLabel("en")} zh={getScrollableTableLabel("zh")} />
      </span>
      <div
        ref={scrollRef}
        tabIndex={0}
        role="region"
        aria-labelledby={labelId}
        data-scroll-fade={scrollFade}
        className="focus-ring my-6 max-w-full overflow-x-auto"
        style={{ overscrollBehaviorX: "contain" }}
      >
        <table className="w-full border-collapse text-left text-sm leading-relaxed">
          {children}
        </table>
      </div>
    </>
  )
}
