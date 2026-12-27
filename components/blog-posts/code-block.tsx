"use client"

import { useEffect, useId, useRef, useState, type ReactNode } from "react"
import { AlertCircle, Check, Copy, WrapText } from "lucide-react"
import { useHorizontalScrollFade } from "@/components/blog-posts/use-horizontal-scroll-fade"
import { Bilingual } from "@/components/bilingual"
import { ToggleButton, buildToggleAriaLabel } from "@/components/ui/toggle-button"
import { useLanguage, useLanguageReady, type Language } from "@/context/language-context"
import { copyText } from "@/lib/clipboard"
import { toBcp47LanguageTag } from "@/lib/language"
import { cn } from "@/lib/utils"

interface CodeBlockProps {
  language?: string
  children: ReactNode
}

export function getCodeBlockLabel(uiLanguage: Language, language?: string): string {
  const trimmed = language?.trim()
  if (trimmed && trimmed.toLowerCase() !== "code") {
    return uiLanguage === "en" ? `${trimmed} code block` : `${trimmed} 代码块`
  }
  return uiLanguage === "en" ? "Code block" : "代码块"
}

type CopyStatus = "idle" | "copied" | "error"

export function CodeBlock({ language, children }: CodeBlockProps) {
  const { language: uiLanguage } = useLanguage()
  const ready = useLanguageReady()
  const labelId = useId()
  const wrapLabelId = useId()
  const copyLabelId = useId()
  const [copyStatus, setCopyStatus] = useState<CopyStatus>("idle")
  const [isAnnouncementReset, setIsAnnouncementReset] = useState(false)
  const [isWrapped, setIsWrapped] = useState(false)
  const preRef = useRef<HTMLPreElement>(null)
  const scrollFade = useHorizontalScrollFade(preRef, !isWrapped)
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

  async function handleCopy() {
    if (!ready) return
    const attemptId = ++attemptIdRef.current
    const isCurrentAttempt = () => mountedRef.current && attemptId === attemptIdRef.current
    const ok = await copyText(preRef.current?.textContent ?? "", isCurrentAttempt)
    if (!isCurrentAttempt()) return

    const nextStatus: CopyStatus = ok ? "copied" : "error"

    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current)
      timeoutRef.current = null
    }
    if (announceTimeoutRef.current !== null) {
      window.clearTimeout(announceTimeoutRef.current)
      announceTimeoutRef.current = null
    }

    if (copyStatus !== "idle") {
      setIsAnnouncementReset(true)
      setCopyStatus(nextStatus)
      announceTimeoutRef.current = window.setTimeout(() => {
        if (!isCurrentAttempt()) return
        setIsAnnouncementReset(false)
        announceTimeoutRef.current = null
      }, 0)
    } else {
      setIsAnnouncementReset(false)
      setCopyStatus(nextStatus)
    }

    timeoutRef.current = window.setTimeout(() => {
      if (!isCurrentAttempt()) return
      setCopyStatus("idle")
      setIsAnnouncementReset(false)
      timeoutRef.current = null
    }, 2000)
  }

  const label = language?.trim() || "code"
  const langTag = toBcp47LanguageTag(uiLanguage)
  const copyActionLabel =
    copyStatus === "copied"
      ? uiLanguage === "en"
        ? `Copied ${label} code`
        : `已复制 ${label} 代码`
      : copyStatus === "error"
        ? uiLanguage === "en"
          ? `Failed to copy ${label} code`
          : `失败：复制 ${label} 代码`
        : uiLanguage === "en"
          ? `Copy ${label} code`
          : `复制 ${label} 代码`
  const wrapVisibleText = uiLanguage === "en" ? "Wrap" : "换行"
  const wrapAccessibleDetail = uiLanguage === "en" ? `${label} code lines` : `${label} 代码`
  const wrapAccessibleSeparator = uiLanguage === "en" ? " " : "："
  const wrapAccessibleEn = buildToggleAriaLabel("Wrap", `${label} code lines`)
  const wrapAccessibleZh = buildToggleAriaLabel("换行", `${label} 代码`, "：")
  const liveMessage = isAnnouncementReset || copyStatus === "idle"
    ? ""
    : copyStatus === "copied"
      ? uiLanguage === "en"
        ? "Code copied to clipboard"
        : "代码已复制到剪贴板"
      : uiLanguage === "en"
        ? "Failed to copy code to clipboard"
        : "复制代码失败"

  return (
    <div className="my-5 max-w-full overflow-hidden rounded-xl border border-rule-strong bg-code-surface shadow-surface">
      <div className="flex items-center justify-between gap-2 border-b border-rule bg-secondary/80 px-3 py-2 text-xs text-muted-foreground dark:bg-secondary/55 sm:gap-3 sm:px-4 [@media(pointer:coarse)]:py-1">
        <span className="min-w-0 select-none truncate font-mono tracking-normal">{label}</span>
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5 print:hidden">
          {!ready && (
            <>
              <span id={wrapLabelId} className="sr-only">
                <Bilingual en={wrapAccessibleEn} zh={wrapAccessibleZh} />
              </span>
              <span id={copyLabelId} className="sr-only">
                <Bilingual en={`Copy ${label} code`} zh={`复制 ${label} 代码`} />
              </span>
            </>
          )}
          <ToggleButton
            lang={ready ? langTag : undefined}
            pressed={ready ? isWrapped : undefined}
            aria-disabled={!ready || undefined}
            aria-labelledby={ready ? undefined : wrapLabelId}
            visibleText={ready ? wrapVisibleText : undefined}
            accessibleDetail={ready ? wrapAccessibleDetail : undefined}
            accessibleDetailSeparator={wrapAccessibleSeparator}
            icon={<WrapText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
            label={<Bilingual en="Wrap" zh="换行" />}
            onClick={() => {
              if (!ready) return
              setIsWrapped((prev) => !prev)
            }}
            className="focus-ring inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-1 text-xs font-medium transition-colors duration-150 [@media(pointer:coarse)]:min-h-11 print:hidden"
            pressedClassName="border-control-border bg-background text-foreground shadow-control-subtle hover:border-foreground/60 hover:bg-secondary/70 forced-colors:border-[Highlight] forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]"
            unpressedClassName="border-transparent text-muted-foreground hover:bg-accent/70 hover:text-foreground"
          />
          <button
            type="button"
            lang={ready ? langTag : undefined}
            aria-disabled={!ready || undefined}
            data-copy-status={copyStatus}
            onClick={handleCopy}
            aria-label={ready ? copyActionLabel : undefined}
            aria-labelledby={ready ? undefined : copyLabelId}
            className={cn(
              "focus-ring inline-flex min-w-[5rem] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-transparent px-2 py-1 text-xs font-medium transition-colors duration-150 [@media(pointer:coarse)]:min-h-11 print:hidden",
              copyStatus === "copied"
                ? "bg-background text-accent-ink ring-1 ring-inset ring-accent-ink/30"
                : copyStatus === "error"
                  ? "bg-background text-destructive-ink ring-1 ring-inset ring-destructive-ink/30"
                  : "text-muted-foreground hover:bg-accent/70 hover:text-foreground",
            )}
          >
            {copyStatus === "copied" ? (
              <Check className="h-3.5 w-3.5 shrink-0 text-accent-ink" aria-hidden="true" />
            ) : copyStatus === "error" ? (
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-destructive-ink" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>
              {copyStatus === "copied" ? (
                <Bilingual en="Copied" zh="已复制" />
              ) : copyStatus === "error" ? (
                <Bilingual en="Failed" zh="失败" />
              ) : (
                <Bilingual en="Copy" zh="复制" />
              )}
            </span>
          </button>
        </div>
      </div>
      <span
        id={labelId}
        lang={ready ? langTag : undefined}
        hidden={ready || undefined}
        className={ready ? undefined : "sr-only"}
      >
        <Bilingual en={getCodeBlockLabel("en", language)} zh={getCodeBlockLabel("zh", language)} />
      </span>
      <p
        className="sr-only"
        lang={ready ? langTag : undefined}
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {liveMessage}
      </p>
      <pre
        ref={preRef}
        tabIndex={0}
        role="group"
        aria-labelledby={labelId}
        data-scroll-fade={isWrapped ? "none" : scrollFade}
        data-wrapped={isWrapped ? "true" : "false"}
        className="focus-ring focus-ring-inset max-w-full overflow-x-auto rounded-b-[11px] px-4 py-3.5 text-[13.5px] leading-[1.65] text-foreground"
        style={
          isWrapped
            ? { overscrollBehaviorX: "contain", whiteSpace: "pre-wrap", overflowWrap: "break-word" }
            : { overscrollBehaviorX: "contain", whiteSpace: "pre", overflowWrap: "normal" }
        }
      >
        <code className={cn("font-mono", language && `language-${language}`)}>{children}</code>
      </pre>
    </div>
  )
}
