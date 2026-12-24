"use client"

import { useEffect, useRef, useState, type MouseEvent } from "react"
import { X, ZoomIn, ZoomOut } from "lucide-react"
import { useLanguage } from "@/context/language-context"
import { toBcp47LanguageTag } from "@/lib/language"
import { cn } from "@/lib/utils"

interface BlogImageLightboxProps {
  src: string
  srcSet?: string
  sizes?: string
  width?: number
  height?: number
  isLeadImage?: boolean
  alt: string
}

export function BlogImageLightbox({
  src,
  srcSet,
  sizes,
  width,
  height,
  isLeadImage = false,
  alt,
}: BlogImageLightboxProps) {
  const { language: uiLanguage } = useLanguage()
  const [isOpen, setIsOpen] = useState(false)
  const [isZoomed, setIsZoomed] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (isOpen) {
      if (!dialog.open && typeof dialog.showModal === "function") {
        dialog.showModal()
      }
    } else if (dialog.open && typeof dialog.close === "function") {
      dialog.close()
    }
  }, [isOpen])

  function openLightbox() {
    setIsZoomed(false)
    setIsOpen(true)
  }

  function closeLightbox() {
    setIsOpen(false)
    setIsZoomed(false)
    if (triggerRef.current && triggerRef.current.isConnected) {
      triggerRef.current.focus({ preventScroll: true })
    }
  }

  function handleBackdropClick(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === dialogRef.current) {
      closeLightbox()
    }
  }

  const langTag = toBcp47LanguageTag(uiLanguage)
  const zoomBadgeLabel = uiLanguage === "en" ? "Zoom" : "放大"
  const triggerAriaLabel =
    uiLanguage === "en"
      ? alt
        ? `Zoom image: ${alt}`
        : "Zoom image"
      : alt
        ? `放大查看图片：${alt}`
        : "放大查看图片"
  const captionHint = uiLanguage === "en" ? "Click image to zoom" : "点击图片放大查看"
  const toggleZoomLabel = isZoomed
    ? uiLanguage === "en"
      ? "Reset zoom"
      : "还原"
    : uiLanguage === "en"
      ? "Zoom in"
      : "放大"
  const closeLabel = uiLanguage === "en" ? "Close" : "关闭"
  const dialogLabel =
    uiLanguage === "en"
      ? alt
        ? `Expanded image: ${alt}`
        : "Expanded image"
      : alt
        ? `放大图片：${alt}`
        : "放大图片"

  return (
    <figure className="my-6 overflow-hidden rounded-xl border border-border/75 bg-card shadow-[0_8px_24px_-14px_hsl(var(--foreground)/0.12)]">
      <div className="relative bg-secondary/50">
        <button
          ref={triggerRef}
          type="button"
          lang={langTag}
          onClick={openLightbox}
          aria-label={triggerAriaLabel}
          className="focus-ring focus-ring-inset group relative block w-full cursor-zoom-in text-left"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-md border border-border bg-background/90 px-2.5 py-1 text-xs font-medium text-foreground shadow-sm transition-colors duration-150 group-hover:bg-background"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-3.5 w-3.5 stroke-2 text-muted-foreground"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" x2="16.65" y1="21" y2="16.65" />
              <line x1="11" x2="11" y1="8" y2="14" />
              <line x1="8" x2="14" y1="11" y2="11" />
            </svg>
            <span>{zoomBadgeLabel}</span>
          </span>
          <img
            src={src}
            srcSet={srcSet}
            sizes={sizes}
            width={width}
            height={height}
            fetchPriority={isLeadImage ? "high" : undefined}
            loading={isLeadImage ? undefined : "lazy"}
            decoding="async"
            alt={alt}
            className="blog-figure-img block h-auto w-full object-cover p-1.5"
          />
        </button>
      </div>
      <figcaption
        lang={langTag}
        className="border-t border-border/60 bg-secondary/50 px-4 py-2 text-center text-xs text-muted-foreground"
      >
        {captionHint}
      </figcaption>

      <dialog
        ref={dialogRef}
        aria-label={dialogLabel}
        lang={langTag}
        onCancel={(event) => {
          event.preventDefault()
          closeLightbox()
        }}
        onClick={handleBackdropClick}
        className="blog-lightbox-dialog m-0 h-full max-h-none w-full max-w-none bg-transparent p-0 text-foreground"
      >
        {isOpen && (
          <div className="flex h-full w-full flex-col">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border/75 bg-background px-4 py-2.5">
              <p className="min-w-0 truncate text-xs font-medium text-muted-foreground">
                {alt || captionHint}
              </p>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  aria-pressed={isZoomed}
                  onClick={() => setIsZoomed((prev) => !prev)}
                  className="focus-ring inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary/80 px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-secondary"
                >
                  {isZoomed ? (
                    <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{toggleZoomLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={closeLightbox}
                  className="focus-ring inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary/80 px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-secondary"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{closeLabel}</span>
                </button>
              </div>
            </div>
            <div
              className={cn(
                "flex-1 overflow-auto overscroll-contain p-4 sm:p-6",
                isZoomed ? "flex items-start justify-start" : "flex items-center justify-center",
              )}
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
                  "blog-figure-img rounded-lg border border-border/75 bg-card shadow-sm",
                  isZoomed
                    ? "h-auto max-w-none shrink-0 cursor-zoom-out"
                    : "max-h-full w-auto max-w-full cursor-zoom-in object-contain",
                )}
                style={isZoomed ? { width: "max(150vw, 1200px)" } : undefined}
              />
            </div>
          </div>
        )}
      </dialog>
    </figure>
  )
}
