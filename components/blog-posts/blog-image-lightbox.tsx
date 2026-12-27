"use client"

import { useEffect, useId, useRef, useState, type MouseEvent } from "react"
import { X, ZoomIn, ZoomOut } from "lucide-react"
import { Bilingual } from "@/components/bilingual"
import { ToggleButton } from "@/components/ui/toggle-button"
import { useLanguage, useLanguageReady, type Language } from "@/context/language-context"
import { toBcp47LanguageTag } from "@/lib/language"
import { cn } from "@/lib/utils"

interface BlogImageLightboxProps {
  src: string
  srcSet?: string
  sizes?: string
  width?: number
  height?: number
  loading?: "eager" | "lazy"
  fetchPriority?: "high"
  isLeadImage?: boolean
  alt: string
}

export function getZoomedImageViewportLabel(language: Language, alt?: string): string {
  const trimmedAlt = alt?.trim()
  if (language === "en") {
    return trimmedAlt ? `Scrollable zoomed image: ${trimmedAlt}` : "Scrollable zoomed image"
  }
  return trimmedAlt ? `可滚动的放大图片：${trimmedAlt}` : "可滚动的放大图片"
}

export function BlogImageLightbox({
  src,
  srcSet,
  sizes,
  width,
  height,
  loading,
  fetchPriority,
  isLeadImage = false,
  alt,
}: BlogImageLightboxProps) {
  const resolvedFetchPriority = fetchPriority ?? (isLeadImage ? "high" : undefined)
  const resolvedLoading = loading ?? (isLeadImage ? "eager" : "lazy")
  const { language: uiLanguage } = useLanguage()
  const ready = useLanguageReady()
  const triggerLabelId = useId()
  const [isOpen, setIsOpen] = useState(false)
  const [isZoomed, setIsZoomed] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null)
  const viewportRef = useRef<HTMLDivElement>(null)
  const restoreFocusRef = useRef(false)
  const pendingCloseEventsRef = useRef(0)

  function restoreTriggerFocus() {
    if (!restoreFocusRef.current) return
    restoreFocusRef.current = false
    const focusTarget = lastTriggerRef.current?.isConnected
      ? lastTriggerRef.current
      : triggerRef.current
    if (focusTarget && focusTarget.isConnected) {
      focusTarget.focus({ preventScroll: true })
    }
  }

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog || !isOpen) return

    const prevHtmlOverflow = document.documentElement.style.overflow
    const prevBodyOverflow = document.body.style.overflow
    document.documentElement.style.overflow = "hidden"
    document.body.style.overflow = "hidden"

    if (!dialog.open && typeof dialog.showModal === "function") {
      dialog.showModal()
    }

    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow
      document.body.style.overflow = prevBodyOverflow
      if (dialog.open && typeof dialog.close === "function") {
        pendingCloseEventsRef.current += 1
        dialog.close()
      }
      if (!dialog.open) {
        restoreTriggerFocus()
      }
    }
  }, [isOpen])

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return

    if (!isZoomed) {
      viewport.scrollTop = 0
      viewport.scrollLeft = 0
    }
  }, [isOpen, isZoomed])

  function openLightbox(triggerElement?: HTMLButtonElement | null) {
    if (!ready) return
    lastTriggerRef.current = triggerElement ?? triggerRef.current
    restoreFocusRef.current = true
    setIsZoomed(false)
    setIsOpen(true)
  }

  function closeLightbox() {
    const dialog = dialogRef.current
    if (dialog?.open && typeof dialog.close === "function") {
      pendingCloseEventsRef.current += 1
      dialog.close()
    }
    setIsOpen(false)
    setIsZoomed(false)
    if (!dialog?.open) {
      restoreTriggerFocus()
    }
  }

  function handleDialogClose() {
    if (pendingCloseEventsRef.current > 0) {
      pendingCloseEventsRef.current -= 1
      return
    }
    setIsOpen(false)
    setIsZoomed(false)
    if (!dialogRef.current?.open) {
      restoreTriggerFocus()
    }
  }

  function handleBackdropClick(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === dialogRef.current) {
      closeLightbox()
    }
  }

  const langTag = toBcp47LanguageTag(uiLanguage)
  const captionText = alt.trim()
  const triggerAriaLabel =
    uiLanguage === "en"
      ? alt
        ? `Zoom image: ${alt}`
        : "Zoom image"
      : alt
        ? `放大查看图片：${alt}`
        : "放大查看图片"
  const captionHint = uiLanguage === "en" ? "Click to zoom" : "点击放大"
  const zoomLabel = uiLanguage === "en" ? "Zoom" : "放大"
  const closeLabel = uiLanguage === "en" ? "Close" : "关闭"
  const dialogLabel =
    uiLanguage === "en"
      ? alt
        ? `Expanded image: ${alt}`
        : "Expanded image"
      : alt
        ? `放大图片：${alt}`
        : "放大图片"
  const zoomedViewportLabel = getZoomedImageViewportLabel(uiLanguage, alt)

  return (
    <figure className="group my-6 overflow-hidden rounded-xl border border-rule-strong bg-card shadow-media transition-colors duration-150 hover:border-accent-ink/40 focus-within:border-accent-ink/40">
      <div className="relative bg-secondary">
        {!ready && (
          <span id={triggerLabelId} className="sr-only">
            <Bilingual
              en={alt ? `Zoom image: ${alt}` : "Zoom image"}
              zh={alt ? `放大查看图片：${alt}` : "放大查看图片"}
            />
          </span>
        )}
        <button
          ref={triggerRef}
          type="button"
          lang={ready ? langTag : undefined}
          aria-disabled={!ready || undefined}
          onClick={(event) => openLightbox(event.currentTarget)}
          aria-label={ready ? triggerAriaLabel : undefined}
          aria-labelledby={ready ? undefined : triggerLabelId}
          className="focus-ring focus-ring-inset relative block w-full cursor-zoom-in p-2"
          style={{ textAlign: "left" }}
        >
          <img
            src={src}
            srcSet={srcSet}
            sizes={sizes}
            width={width}
            height={height}
            fetchPriority={resolvedFetchPriority}
            loading={resolvedLoading === "lazy" ? "lazy" : undefined}
            decoding="async"
            alt={alt}
            className="block h-auto w-full cursor-zoom-in rounded-lg object-cover transition-opacity duration-150 group-hover:opacity-95 dark:brightness-[0.9] dark:contrast-[1.03]"
          />
        </button>
      </div>
      <figcaption
        className={cn(
          "flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-rule bg-secondary px-4 py-1.5 text-xs text-muted-foreground [@media(pointer:coarse)]:py-1",
          captionText ? "justify-between" : "justify-center print:hidden",
        )}
      >
        {captionText && (
          <span className="min-w-0 break-words text-left">
            {captionText}
          </span>
        )}
        <button
          type="button"
          lang={ready ? langTag : undefined}
          aria-disabled={!ready || undefined}
          onClick={(event) => openLightbox(event.currentTarget)}
          className={cn(
            "focus-ring inline-flex min-h-6 shrink-0 cursor-zoom-in items-center gap-1 rounded-md px-2 py-1 font-medium text-muted-foreground transition-colors duration-150 group-hover:text-accent-ink group-focus-within:text-accent-ink [@media(pointer:coarse)]:min-h-11 print:hidden",
            captionText && "ml-auto",
          )}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ strokeWidth: 2 }}
            className="h-3.5 w-3.5 shrink-0"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" x2="16.65" y1="21" y2="16.65" />
            <line x1="11" x2="11" y1="8" y2="14" />
            <line x1="8" x2="14" y1="11" y2="11" />
          </svg>
          <Bilingual en="Click to zoom" zh="点击放大" />
        </button>
      </figcaption>

      <dialog
        ref={dialogRef}
        aria-label={dialogLabel}
        lang={ready ? langTag : undefined}
        onCancel={(event) => {
          event.preventDefault()
          closeLightbox()
        }}
        onClose={handleDialogClose}
        onClick={handleBackdropClick}
        className="h-full w-full text-foreground print:hidden"
        style={{ margin: 0, padding: 0, maxWidth: "none", maxHeight: "none", background: "transparent" }}
      >
        {isOpen && (
          <div className="flex h-full w-full flex-col">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-rule bg-background px-4 py-2 [@media(pointer:coarse)]:py-1.5">
              <p className="min-w-0 truncate text-xs font-medium text-muted-foreground">
                {alt || captionHint}
              </p>
              <div className="flex shrink-0 items-center gap-2">
                <ToggleButton
                  pressed={isZoomed}
                  label={zoomLabel}
                  icon={
                    isZoomed ? (
                      <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                    )
                  }
                  onClick={() => setIsZoomed((prev) => !prev)}
                  className="focus-ring inline-flex items-center justify-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11"
                  pressedClassName="border-primary bg-primary text-primary-foreground shadow-control-subtle forced-colors:border-[Highlight] forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]"
                  unpressedClassName="border-border bg-secondary text-foreground hover:text-accent-ink"
                />
                <button
                  type="button"
                  onClick={closeLightbox}
                  className="focus-ring inline-flex items-center justify-center gap-1.5 rounded-md border border-border bg-secondary px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:text-accent-ink [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{closeLabel}</span>
                </button>
              </div>
            </div>
            <div
              ref={viewportRef}
              tabIndex={isZoomed ? 0 : undefined}
              role={isZoomed ? "region" : undefined}
              aria-label={isZoomed ? zoomedViewportLabel : undefined}
              className={cn(
                "focus-ring focus-ring-inset flex flex-1 p-4",
                !isZoomed && "items-center justify-center",
              )}
              style={
                isZoomed
                  ? {
                      overflow: "auto",
                      overscrollBehavior: "contain",
                      alignItems: "flex-start",
                      justifyContent: "flex-start",
                    }
                  : { overflow: "auto", overscrollBehavior: "contain" }
              }
              onClick={(event) => {
                if (event.target === event.currentTarget) {
                  closeLightbox()
                }
              }}
            >
              <img
                src={src}
                width={width}
                height={height}
                alt={alt}
                onClick={() => setIsZoomed((prev) => !prev)}
                className={cn(
                  "rounded-lg border border-rule-strong bg-card shadow-media dark:brightness-[0.9] dark:contrast-[1.03]",
                  isZoomed ? "h-auto shrink-0" : "max-w-full",
                )}
                style={
                  isZoomed
                    ? { width: "max(150vw, 1200px)", maxWidth: "none", cursor: "zoom-out" }
                    : { maxHeight: "100%", width: "auto", objectFit: "contain", cursor: "zoom-in" }
                }
              />
            </div>
          </div>
        )}
      </dialog>
    </figure>
  )
}
