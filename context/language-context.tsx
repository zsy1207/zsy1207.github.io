"use client"

import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import { usePathname } from "next/navigation"
import { resolveDocumentTitle } from "@/lib/document-title"
import { usePreference } from "@/lib/use-preference"
import { toBcp47LanguageTag } from "@/lib/language"

import type { Language } from "@/content/types"
export type { Language } from "@/content/types"
const LANGUAGES: readonly Language[] = ["en", "zh"]
const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect
interface LanguageContextType { language: Language; setLanguage: (language: Language) => void }
const LanguageContext = createContext<LanguageContextType | null>(null)
const LanguageReadyContext = createContext<boolean | null>(null)
const LanguagePrunedContext = createContext<boolean | null>(null)

export function LanguageProvider({ children }: { children: ReactNode }) {
  const { value: language, update: updateLanguage, ready } = usePreference("language", "en", LANGUAGES)
  const [pruned, setPruned] = useState(false)
  const pathname = usePathname()

  const setLanguage = useCallback((next: Language) => {
    setPruned(true)
    updateLanguage(next)
  }, [updateLanguage])

  const value = useMemo(() => ({ language, setLanguage }), [language, setLanguage])
  // Synchronize documentElement.lang before paint for every committed locale
  // transition (including cross-tab storage sync) so global html:lang(...)
  // rules never hide the newly committed active Bilingual span for a frame.
  useIsomorphicLayoutEffect(() => {
    if (!ready) return
    const nextLang = toBcp47LanguageTag(language)
    if (document.documentElement.lang !== nextLang) {
      document.documentElement.lang = nextLang
    }
  }, [language, ready])

  // Browsers pick CJK glyphs and hyphenation from the document language, and
  // screen readers announce the page title using that active language.
  useEffect(() => {
    if (!ready) return
    const nextTitle = resolveDocumentTitle(pathname, language)
    if (document.title !== nextTitle) {
      document.title = nextTitle
    }
  }, [language, pathname, ready])

  // Defer unmounting inactive bilingual spans until after the initial hydrated
  // paint so interactive controls enable without blocking the main thread.
  useEffect(() => {
    if (!ready || pruned) return
    const schedulePrune = () => {
      startTransition(() => {
        setPruned(true)
      })
    }
    if (typeof window.requestIdleCallback === "function") {
      const idleId = window.requestIdleCallback(schedulePrune)
      return () => window.cancelIdleCallback(idleId)
    }
    const timerId = window.setTimeout(schedulePrune, 0)
    return () => window.clearTimeout(timerId)
  }, [ready, pruned])

  return (
    <LanguageContext.Provider value={value}>
      <LanguageReadyContext.Provider value={ready}>
        <LanguagePrunedContext.Provider value={pruned}>{children}</LanguagePrunedContext.Provider>
      </LanguageReadyContext.Provider>
    </LanguageContext.Provider>
  )
}

export function useLanguage() {
  const context = useContext(LanguageContext)
  if (!context) throw new Error("useLanguage requires LanguageProvider")
  return context
}

export function useLanguageReady() {
  const ready = useContext(LanguageReadyContext)
  if (ready === null) throw new Error("useLanguageReady requires LanguageProvider")
  return ready
}

export function useLanguagePruned() {
  const pruned = useContext(LanguagePrunedContext)
  if (pruned === null) throw new Error("useLanguagePruned requires LanguageProvider")
  return pruned
}
