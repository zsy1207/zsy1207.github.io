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
  const viewportRef = useRef<HTMLDivElement>(null)
  const restoreFocusRef = useRef(false)
  const pendingCloseEventsRef = useRef(0)

  function restoreTriggerFocus() {
    if (!restoreFocusRef.current) return
    restoreFocusRef.current = false
    if (triggerRef.current && triggerRef.current.isConnected) {
      triggerRef.current.focus({ preventScroll: true })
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

  function openLightbox() {
    if (!ready) return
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
    <figure className="my-6">
      <div className="relative">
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
          onClick={openLightbox}
          aria-label={ready ? triggerAriaLabel : undefined}
          aria-labelledby={ready ? undefined : triggerLabelId}
          className="focus-ring group relative block w-full cursor-zoom-in rounded-lg"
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
            className="block h-auto w-full rounded-lg object-cover dark:brightness-[0.9] dark:contrast-[1.03]"
          />
        </button>
      </div>
      {captionText && (
        <figcaption className="mt-2 text-xs text-muted-foreground">
          <span className="block min-w-0 truncate text-left">{captionText}</span>
        </figcaption>
      )}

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
                {alt || dialogLabel}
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
