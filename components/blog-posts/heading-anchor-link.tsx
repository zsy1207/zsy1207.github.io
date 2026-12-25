"use client"

import { useEffect, useRef, useState } from "react"
import { Check, Link2 } from "lucide-react"
import { Bilingual } from "@/components/bilingual"
import { useLanguage, useLanguageReady } from "@/context/language-context"
import { toBcp47LanguageTag } from "@/lib/language"
import { cn } from "@/lib/utils"

interface HeadingAnchorLinkProps {
  id: string
  headingText: string
  className?: string
}

export function HeadingAnchorLink({ id, headingText, className }: HeadingAnchorLinkProps) {
  const { language: uiLanguage } = useLanguage()
  const ready = useLanguageReady()
  const [copied, setCopied] = useState(false)
  const timeoutRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current)
      }
    }
  }, [])

  function handleClick() {
    if (typeof window === "undefined") return
    const url = `${window.location.origin}${window.location.pathname}#${id}`
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).then(
        () => {
          setCopied(true)
          if (timeoutRef.current !== null) {
            window.clearTimeout(timeoutRef.current)
          }
          timeoutRef.current = window.setTimeout(() => {
            setCopied(false)
            timeoutRef.current = null
          }, 1500)
        },
        () => {
          // Ignore clipboard denial; hash navigation still proceeds.
        },
      )
    }
  }

  const label =
    uiLanguage === "en"
      ? `Copy link to section: ${headingText}`
      : `复制章节链接：${headingText}`

  return (
    <a
      href={`#${id}`}
      lang={ready ? toBcp47LanguageTag(uiLanguage) : undefined}
      aria-label={ready ? label : undefined}
      onClick={handleClick}
      className={cn(
        "focus-ring inline-flex items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 hover:text-accent-ink",
        className,
      )}
      style={{ width: 24, height: 24 }}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-accent-ink" aria-hidden="true" />
      ) : (
        <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      {!ready && (
        <span className="sr-only">
          <Bilingual
            en={`Copy link to section: ${headingText}`}
            zh={`复制章节链接：${headingText}`}
          />
        </span>
      )}
    </a>
  )
}
