"use client"

import { useId, type ReactNode } from "react"
import { useLanguage, type Language } from "@/context/language-context"
import { toBcp47LanguageTag } from "@/lib/language"

export function getScrollableTableLabel(language: Language): string {
  return language === "en" ? "Scrollable table" : "可横向滚动的表格"
}

export function ScrollableTable({ children }: { children: ReactNode }) {
  const { language } = useLanguage()
  const labelId = useId()

  return (
    <>
      <span id={labelId} lang={toBcp47LanguageTag(language)} hidden>
        {getScrollableTableLabel(language)}
      </span>
      <div
        tabIndex={0}
        role="region"
        aria-labelledby={labelId}
        className="focus-ring my-6 max-w-full overflow-x-auto overscroll-x-contain"
      >
        <table className="w-full border-collapse text-left text-sm leading-relaxed">
          {children}
        </table>
      </div>
    </>
  )
}
