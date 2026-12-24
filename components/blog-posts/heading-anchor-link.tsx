"use client"

import { useEffect, useRef, useState } from "react"
import { Check, Link2 } from "lucide-react"
import { useLanguage } from "@/context/language-context"
import { toBcp47LanguageTag } from "@/lib/language"
import { cn } from "@/lib/utils"

interface HeadingAnchorLinkProps {
  id: string
  headingText: string
  className?: string
}

export function HeadingAnchorLink({ id, headingText, className }: HeadingAnchorLinkProps) {
  const { language: uiLanguage } = useLanguage()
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
      lang={toBcp47LanguageTag(uiLanguage)}
      aria-label={label}
      onClick={handleClick}
      className={cn(
        "focus-ring inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground opacity-60 transition-opacity transition-colors duration-150 hover:text-accent-ink hover:opacity-100 focus-visible:opacity-100 group-hover:opacity-100",
        className,
      )}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-accent-ink" aria-hidden="true" />
      ) : (
        <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
      )}
    </a>
  )
}
