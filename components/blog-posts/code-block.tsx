"use client"

import { useEffect, useId, useRef, useState, type ReactNode } from "react"
import { AlertCircle, Check, Copy, WrapText } from "lucide-react"
import { useHorizontalScrollFade } from "@/components/blog-posts/use-horizontal-scroll-fade"
import { useLanguage, type Language } from "@/context/language-context"
import { toBcp47LanguageTag } from "@/lib/language"
import { cn } from "@/lib/utils"

interface CodeBlockProps {
  code: string
  language?: string
  children?: ReactNode
}

export function getCodeBlockLabel(uiLanguage: Language, language?: string): string {
  const trimmed = language?.trim()
  if (trimmed && trimmed.toLowerCase() !== "code") {
    return uiLanguage === "en" ? `${trimmed} code block` : `${trimmed} 代码块`
  }
  return uiLanguage === "en" ? "Code block" : "代码块"
}

type CopyStatus = "idle" | "copied" | "error"

async function copyText(text: string, isCurrentAttempt?: () => boolean): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Fall back to execCommand when Clipboard API is unavailable or denied.
  }

  if (isCurrentAttempt && !isCurrentAttempt()) return false
  if (typeof document === "undefined") return false

  const previousFocus = document.activeElement
  const textarea = document.createElement("textarea")
  textarea.value = text
  textarea.setAttribute("readonly", "")
  textarea.style.position = "fixed"
  textarea.style.opacity = "0"
  textarea.style.pointerEvents = "none"

  try {
    document.body.appendChild(textarea)
    textarea.select()
    return document.execCommand("copy")
  } catch {
    return false
  } finally {
    if (textarea.parentNode) {
      textarea.parentNode.removeChild(textarea)
    }
    if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
      previousFocus.focus({ preventScroll: true })
    }
  }
}

export function CodeBlock({ code, language, children }: CodeBlockProps) {
  const { language: uiLanguage } = useLanguage()
  const labelId = useId()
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
    const attemptId = ++attemptIdRef.current
    const isCurrentAttempt = () => mountedRef.current && attemptId === attemptIdRef.current
    const ok = await copyText(code, isCurrentAttempt)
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
  const copyLabel = uiLanguage === "en" ? "Copy" : "复制"
  const copiedLabel = uiLanguage === "en" ? "Copied" : "已复制"
  const codeBlockLabel = getCodeBlockLabel(uiLanguage, language)
  const copyErrorLabel = uiLanguage === "en" ? "Copy failed" : "复制失败"
  const copyActionLabel = uiLanguage === "en" ? `Copy ${label} code` : `复制 ${label} 代码`
  const wrapLabel = isWrapped
    ? uiLanguage === "en"
      ? "Unwrap"
      : "取消换行"
    : uiLanguage === "en"
      ? "Wrap"
      : "换行"
  const wrapActionLabel = isWrapped
    ? uiLanguage === "en"
      ? `Unwrap ${label} code lines`
      : `取消 ${label} 代码自动换行`
    : uiLanguage === "en"
      ? `Wrap ${label} code lines`
      : `开启 ${label} 代码自动换行`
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
    <div className="my-5 max-w-full overflow-hidden rounded-xl border border-rule-strong bg-card/85 shadow-surface dark:bg-card/95">
      <div className="flex items-center justify-between gap-3 border-b border-rule bg-secondary/80 px-4 py-2 text-xs text-muted-foreground dark:bg-secondary/55">
        <span className="min-w-0 select-none truncate font-mono tracking-normal">{label}</span>
        <div className="flex shrink-0 items-center gap-1.5">
          {copyStatus !== "idle" && (
            <span
              aria-hidden="true"
              lang={langTag}
              data-copy-feedback={copyStatus}
              className={cn(
                "inline-flex shrink-0 items-center gap-1 text-xs font-medium",
                copyStatus === "error" ? "text-destructive-ink" : "text-muted-foreground",
              )}
            >
              {copyStatus === "copied" ? (
                <Check className="h-3.5 w-3.5 text-accent-ink" aria-hidden="true" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5 text-destructive-ink" aria-hidden="true" />
              )}
              <span>{copyStatus === "copied" ? copiedLabel : copyErrorLabel}</span>
            </span>
          )}
          <button
            type="button"
            lang={langTag}
            aria-pressed={isWrapped}
            aria-label={wrapActionLabel}
            onClick={() => setIsWrapped((prev) => !prev)}
            className={cn(
              "focus-ring inline-flex shrink-0 items-center gap-1.5 rounded px-2 py-1 text-xs font-medium transition-colors duration-150 hover:text-foreground",
              isWrapped ? "bg-background text-foreground" : "text-muted-foreground",
            )}
          >
            <WrapText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{wrapLabel}</span>
          </button>
          <button
            type="button"
            lang={langTag}
            onClick={handleCopy}
            aria-label={copyActionLabel}
            className="focus-ring inline-flex shrink-0 items-center gap-1.5 rounded px-2 py-1 text-xs font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{copyLabel}</span>
          </button>
        </div>
      </div>
      <span id={labelId} lang={langTag} hidden>
        {codeBlockLabel}
      </span>
      <p
        className="sr-only"
        lang={langTag}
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
        className="focus-ring focus-ring-inset max-w-full overflow-x-auto px-4 py-3.5 text-[13.5px] leading-[1.65] text-foreground"
        style={
          isWrapped
            ? { borderBottomLeftRadius: 11, borderBottomRightRadius: 11, overscrollBehaviorX: "contain", whiteSpace: "pre-wrap", overflowWrap: "break-word" }
            : { borderBottomLeftRadius: 11, borderBottomRightRadius: 11, overscrollBehaviorX: "contain", whiteSpace: "pre", overflowWrap: "normal" }
        }
      >
        <code className={cn("font-mono", language && `language-${language}`)}>{children ?? code}</code>
      </pre>
    </div>
  )
}
