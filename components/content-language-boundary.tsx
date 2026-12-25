"use client"

import type { ReactNode } from "react"
import { useLanguage, useLanguageReady, type Language } from "@/context/language-context"
import { getContentLangAttribute } from "@/lib/language"

interface ContentLanguageBoundaryProps {
  contentLanguage: Language
  as?: "div" | "span" | "p"
  className?: string
  children: ReactNode
}

export function ContentLanguageBoundary({
  contentLanguage,
  as = "div",
  className,
  children,
}: ContentLanguageBoundaryProps) {
  const { language } = useLanguage()
  const ready = useLanguageReady()
  const lang = getContentLangAttribute(contentLanguage, language, ready)
  const Element = as

  return (
    <Element lang={lang} className={className}>
      {children}
    </Element>
  )
}
