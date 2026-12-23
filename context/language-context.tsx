"use client"

import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react"
import { usePathname } from "next/navigation"
import { resolveDocumentTitle } from "@/lib/document-title"
import { usePreference } from "@/lib/use-preference"
import { toBcp47LanguageTag } from "@/lib/language"

import type { Language } from "@/content/types"
export type { Language } from "@/content/types"
const LANGUAGES: readonly Language[] = ["en", "zh"]
interface LanguageContextType { language: Language; setLanguage: (language: Language) => void }
const LanguageContext = createContext<LanguageContextType | null>(null)

export function LanguageProvider({ children }: { children: ReactNode }) {
  const { value: language, update: setLanguage } = usePreference("language", "en", LANGUAGES)
  const pathname = usePathname()
  const value = useMemo(() => ({ language, setLanguage }), [language, setLanguage])
  // Browsers pick CJK glyphs and hyphenation from the document language, and
  // screen readers announce the page title using that active language.
  useEffect(() => {
    document.documentElement.lang = toBcp47LanguageTag(language)
    document.title = resolveDocumentTitle(pathname, language)
  }, [language, pathname])
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
}

export function useLanguage() {
  const context = useContext(LanguageContext)
  if (!context) throw new Error("useLanguage requires LanguageProvider")
  return context
}
