"use client"

import { useEffect, useRef, useState } from "react"
import { AlertCircle, ArrowUpRight, Check, Copy } from "lucide-react"
import { useLanguage, type Language } from "@/context/language-context"
import { ContentLanguageBoundary } from "@/components/content-language-boundary"
import { EmptyList } from "@/components/list-entry"
import { PageHeader } from "@/components/page-header"
import { PUBLICATION_GROUPS, type Publication } from "@/content/publications"
import { copyText } from "@/lib/clipboard"
import { toBcp47LanguageTag } from "@/lib/language"
import { cn } from "@/lib/utils"

type CopyTarget = "citation" | "bibtex"
type CopyStatus = "copied" | "error"

interface CopyFeedback {
  target: CopyTarget
  status: CopyStatus
}

export function PublicationsPage() {
  const { language } = useLanguage()

  return (
    <>
      <PageHeader title={language === "en" ? "Publications" : "出版物"} />

      {PUBLICATION_GROUPS.map((group, groupIndex) => {
        // Reference numbers run across year groups.
        const offset = PUBLICATION_GROUPS.slice(0, groupIndex).reduce((count, earlier) => count + earlier.publications.length, 0)
        return (
          <section key={group.year} className="border-t border-border/75 py-8 sm:py-9">
            <div className="flex break-after-avoid items-baseline justify-between gap-4">
              <h2 className="text-lg font-semibold tabular-nums tracking-tight text-foreground">{group.year}</h2>
              <span className="text-sm tabular-nums text-muted-foreground">
                {language === "en"
                  ? `${group.publications.length} ${group.publications.length === 1 ? "paper" : "papers"}`
                  : `${group.publications.length} 篇`}
              </span>
            </div>
            <ol className="mt-2 divide-y divide-border/55" start={offset + 1}>
              {group.publications.map((pub, index) => (
                <PublicationItem
                  key={pub.id}
                  publication={pub}
                  number={offset + index + 1}
                  language={language}
                />
              ))}
            </ol>
          </section>
        )
      })}

      {PUBLICATION_GROUPS.length === 0 && (
        <div className="border-t border-border/75">
          <EmptyList>
            {language === "en"
              ? "Publication list is being updated. Please check back later."
              : "待更新"}
          </EmptyList>
        </div>
      )}
    </>
  )
}

function PublicationItem({
  publication,
  number,
  language,
}: {
  publication: Publication
  number: number
  language: Language
}) {
  const [feedback, setFeedback] = useState<CopyFeedback | null>(null)
  const [isAnnouncementReset, setIsAnnouncementReset] = useState(false)
  const timeoutRef = useRef<number | null>(null)
  const announceTimeoutRef = useRef<number | null>(null)
  const mountedRef = useRef(true)
  const attemptIdRef = useRef(0)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      attemptIdRef.current += 1
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current)
      }
      if (announceTimeoutRef.current !== null) {
        window.clearTimeout(announceTimeoutRef.current)
      }
    }
  }, [])

  async function handleCopy(target: CopyTarget, value: string) {
    const attemptId = ++attemptIdRef.current
    const isCurrentAttempt = () => mountedRef.current && attemptId === attemptIdRef.current
    const ok = await copyText(value, isCurrentAttempt)
    if (!isCurrentAttempt()) return

    const nextFeedback: CopyFeedback = { target, status: ok ? "copied" : "error" }

    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current)
      timeoutRef.current = null
    }
    if (announceTimeoutRef.current !== null) {
      window.clearTimeout(announceTimeoutRef.current)
      announceTimeoutRef.current = null
    }

    if (feedback !== null) {
      setIsAnnouncementReset(true)
      setFeedback(nextFeedback)
      announceTimeoutRef.current = window.setTimeout(() => {
        if (!isCurrentAttempt()) return
        setIsAnnouncementReset(false)
        announceTimeoutRef.current = null
      }, 0)
    } else {
      setIsAnnouncementReset(false)
      setFeedback(nextFeedback)
    }

    timeoutRef.current = window.setTimeout(() => {
      if (!isCurrentAttempt()) return
      setFeedback(null)
      setIsAnnouncementReset(false)
      timeoutRef.current = null
    }, 2000)
  }

  const uiLangTag = toBcp47LanguageTag(language)
  const copiedLabel = language === "en" ? "Copied" : "已复制"
  const errorLabel = language === "en" ? "Copy failed" : "复制失败"
  const citationFeedback = feedback?.target === "citation" ? feedback.status : null
  const bibtexFeedback = feedback?.target === "bibtex" ? feedback.status : null

  const liveMessage = isAnnouncementReset || feedback === null
    ? ""
    : feedback.status === "copied"
      ? feedback.target === "citation"
        ? language === "en"
          ? "Citation copied to clipboard"
          : "引用已复制到剪贴板"
        : language === "en"
          ? "BibTeX copied to clipboard"
          : "BibTeX 已复制到剪贴板"
      : feedback.target === "citation"
        ? language === "en"
          ? "Failed to copy citation to clipboard"
          : "复制引用失败"
        : language === "en"
          ? "Failed to copy BibTeX to clipboard"
          : "复制 BibTeX 失败"

  return (
    <li className="grid break-inside-avoid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-1 py-5 text-base prose-leading text-foreground/[0.82] [overflow-wrap:anywhere] [&_strong]:font-semibold [&_strong]:text-foreground">
      <span
        aria-hidden="true"
        className="pt-[0.15rem] text-sm font-medium tabular-nums text-muted-foreground"
      >
        [{number}]
      </span>
      <div className="min-w-0">
        <ContentLanguageBoundary as="p" contentLanguage={publication.language} className="prose-leading">
          {publication.citation}
        </ContentLanguageBoundary>
        <div
          className={cn(
            "mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-2 print:mt-1",
            !publication.doiUrl && "print:hidden",
          )}
          data-publication-actions=""
        >
          {publication.doiUrl && (
            <a
              href={publication.doiUrl}
              target="_blank"
              rel="noopener noreferrer"
              lang={uiLangTag}
              aria-label={language === "en" ? `Open DOI for [${number}]` : `打开 [${number}] 的 DOI`}
              className="focus-ring inline-flex min-h-8 items-center gap-1 rounded-sm text-xs font-medium text-muted-foreground transition-colors duration-150 hover:text-accent-ink [@media(pointer:coarse)]:min-h-10 print:min-h-0 print:gap-0 print:font-normal print:no-underline"
            >
              <span className="print:hidden" data-publication-screen-doi="">DOI</span>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 print:hidden" strokeWidth={1.75} aria-hidden="true" />
              <span className="hidden break-all print:inline" data-publication-print-doi="">
                {publication.doiUrl}
              </span>
            </a>
          )}
          <button
            type="button"
            lang={uiLangTag}
            data-publication-copy="citation"
            data-copy-feedback={citationFeedback ?? undefined}
            aria-label={language === "en" ? `Copy citation for [${number}]` : `复制 [${number}] 的引用`}
            onClick={() => handleCopy("citation", publication.plainCitation)}
            className={cn(
              "focus-ring inline-flex min-h-8 items-center gap-1.5 rounded-sm text-xs font-medium transition-colors duration-150 [@media(pointer:coarse)]:min-h-10 print:hidden",
              citationFeedback === "copied"
                ? "text-accent-ink"
                : citationFeedback === "error"
                  ? "text-destructive-ink"
                  : "text-muted-foreground hover:text-accent-ink",
            )}
          >
            {citationFeedback === "copied" ? (
              <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            ) : citationFeedback === "error" ? (
              <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>
              {citationFeedback === "copied"
                ? copiedLabel
                : citationFeedback === "error"
                  ? errorLabel
                  : language === "en"
                    ? "Copy citation"
                    : "复制引用"}
            </span>
          </button>
          <button
            type="button"
            lang={uiLangTag}
            data-publication-copy="bibtex"
            data-copy-feedback={bibtexFeedback ?? undefined}
            aria-label={language === "en" ? `Copy BibTeX for [${number}]` : `复制 [${number}] 的 BibTeX`}
            onClick={() => handleCopy("bibtex", publication.bibtex)}
            className={cn(
              "focus-ring inline-flex min-h-8 items-center gap-1.5 rounded-sm text-xs font-medium transition-colors duration-150 [@media(pointer:coarse)]:min-h-10 print:hidden",
              bibtexFeedback === "copied"
                ? "text-accent-ink"
                : bibtexFeedback === "error"
                  ? "text-destructive-ink"
                  : "text-muted-foreground hover:text-accent-ink",
            )}
          >
            {bibtexFeedback === "copied" ? (
              <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            ) : bibtexFeedback === "error" ? (
              <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>
              {bibtexFeedback === "copied"
                ? copiedLabel
                : bibtexFeedback === "error"
                  ? errorLabel
                  : language === "en"
                    ? "Copy BibTeX"
                    : "复制 BibTeX"}
            </span>
          </button>
          <span
            className="sr-only"
            lang={uiLangTag}
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            {liveMessage}
          </span>
        </div>
      </div>
    </li>
  )
}
