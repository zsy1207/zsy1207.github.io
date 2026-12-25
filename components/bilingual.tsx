"use client"

import type { ReactNode } from "react"
import { useLanguage, useLanguageReady, type Language } from "@/context/language-context"

interface BilingualProps {
  en: ReactNode
  zh: ReactNode
}

/**
 * Renders both English and Chinese variants during SSR and initial hydration so
 * synchronous `html:lang(zh-CN)` CSS rules paint the saved language on the
 * first frame with zero layout shift. Once hydrated (`ready === true`), only
 * the active language variant remains mounted so screen readers, keyboard
 * focus, and text queries see a single language.
 */
export function Bilingual({ en, zh }: BilingualProps) {
  const { language } = useLanguage()
  const ready = useLanguageReady()
  const showEn = !ready || language === "en"
  const showZh = !ready || language === "zh"

  return (
    <>
      {showEn && (
        <span
          key="en"
          className={ready ? undefined : "lang-en"}
          lang={ready ? undefined : "en"}
        >
          {en}
        </span>
      )}
      {showZh && (
        <span
          key="zh"
          className={ready ? undefined : "lang-zh"}
          lang={ready ? undefined : "zh-CN"}
        >
          {zh}
        </span>
      )}
    </>
  )
}

/**
 * Returns the CSS visibility class for a single-language conditional element
 * before hydration (`lang-en` or `lang-zh`), or `undefined` once hydrated.
 */
export function getPreHydrationLangClass(
  targetLanguage: Language,
  ready: boolean,
): "lang-en" | "lang-zh" | undefined {
  if (ready) return undefined
  return targetLanguage === "en" ? "lang-en" : "lang-zh"
}
