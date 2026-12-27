"use client"

import { useEffect, useId, useRef, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Menu, X } from "lucide-react"
import { useLanguage, useLanguageReady } from "@/context/language-context"
import { useAnimation } from "@/context/animation-context"
import { NAV_ITEMS } from "@/content/navigation"
import { cn } from "@/lib/utils"
import { ThemeToggle } from "@/components/theme-toggle"
import { LanguageSwitcher } from "@/components/language-switcher"
import { Bilingual } from "@/components/bilingual"

function isNavItemActive(pathname: string, href: string) {
  return pathname === href || (href !== "/" && pathname.startsWith(`${href}/`))
}

export function Navigation() {
  const pathname = usePathname()
  const { language } = useLanguage()
  const ready = useLanguageReady()
  const { enabled } = useAnimation()
  const mainNavLabelId = useId()
  const mobileNavLabelId = useId()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  const header = useRef<HTMLElement>(null)
  const headerBar = useRef<HTMLDivElement>(null)
  const mobileMenu = useRef<HTMLDivElement | null>(null)

  useEffect(() => { setMobileMenuOpen(false) }, [pathname])

  useEffect(() => {
    function onScroll() {
      setScrolled(window.scrollY > 8)
    }
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [])

  useEffect(() => {
    const barNode = headerBar.current
    const headerNode = header.current
    if (!barNode || !headerNode) return

    function syncHeaderHeight() {
      const bar = headerBar.current
      const rootHeader = header.current
      if (!bar || !rootHeader) return
      const borderBottom = parseFloat(getComputedStyle(rootHeader).borderBottomWidth) || 0
      const renderedHeight = Math.ceil(bar.getBoundingClientRect().height + borderBottom)
      if (renderedHeight > 0) {
        document.documentElement.style.setProperty("--site-header-height", `${renderedHeight}px`)
      }
    }

    syncHeaderHeight()
    window.addEventListener("resize", syncHeaderHeight, { passive: true })
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(syncHeaderHeight) : null
    observer?.observe(barNode)
    return () => {
      window.removeEventListener("resize", syncHeaderHeight)
      observer?.disconnect()
      document.documentElement.style.removeProperty("--site-header-height")
    }
  }, [])

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 64em)")
    function closeOnDesktop() {
      const node = header.current
      if (!node) return
      const rootFontSize = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
      if (node.getBoundingClientRect().width < 64 * rootFontSize) return
      if (mobileMenu.current?.contains(document.activeElement) || document.activeElement === menuButton.current) {
        document.getElementById("main-content")?.focus({ preventScroll: true })
      }
      setMobileMenuOpen(false)
    }
    desktop.addEventListener("change", closeOnDesktop)
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(closeOnDesktop) : null
    if (observer && header.current) {
      observer.observe(header.current)
    }
    return () => {
      desktop.removeEventListener("change", closeOnDesktop)
      observer?.disconnect()
    }
  }, [])

  useEffect(() => {
    if (!mobileMenuOpen) return
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented) {
        setMobileMenuOpen(false)
        menuButton.current?.focus()
      }
    }
    function closeOutside(event: Event) {
      const target = event.target
      if (target instanceof Element && !header.current?.contains(target)) {
        setMobileMenuOpen(false)
      }
    }
    document.addEventListener("keydown", closeOnEscape)
    document.addEventListener("pointerdown", closeOutside)
    document.addEventListener("focusin", closeOutside)
    return () => {
      document.removeEventListener("keydown", closeOnEscape)
      document.removeEventListener("pointerdown", closeOutside)
      document.removeEventListener("focusin", closeOutside)
    }
  }, [mobileMenuOpen])

  function navigateFromMobile() {
    setMobileMenuOpen(false)
    document.getElementById("main-content")?.focus({ preventScroll: true })
  }

  return (
    <>
      <a href="#main-content" className="skip-link print:hidden">
        <Bilingual en="Skip to content" zh="跳转到正文" />
      </a>
      <header
        ref={header}
        className={cn(
          "site-header sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur-md transition-[border-color,box-shadow,background-color] duration-200 supports-[backdrop-filter]:bg-background/85 print:hidden",
          scrolled
            ? "border-border shadow-header"
            : "border-rule",
        )}
      >
        <div ref={headerBar} className="site-container site-header-bar flex min-h-16 flex-wrap items-center justify-between gap-x-2 gap-y-1 py-2">
          <Link
            href="/"
            prefetch={false}
            className="focus-ring group -ml-1 flex min-h-11 max-w-full min-w-0 items-center justify-self-start gap-1.5 rounded-sm"
          >
            <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center", enabled && "brand-icon-motion")}>
              <img src="/weather-icons-59-svgrepo-com.svg" alt="" width={26} height={26} decoding="async" className="dark:invert" />
            </span>
            <span className="site-header-brand text-[15px] font-semibold leading-snug tracking-tight text-foreground sm:text-[17px]">
              <Bilingual
                en={
                  <>
                    <span className="site-header-brand-compact whitespace-nowrap">S. Zhou</span>
                    <span className="site-header-brand-full">Shiyang Zhou</span>
                  </>
                }
                zh={
                  <>
                    <span className="sm:hidden">周世扬</span>
                    <span className="hidden sm:inline">Shiyang Zhou（周世扬）</span>
                  </>
                }
              />
            </span>
            <span className="sr-only">
              <Bilingual en=" — Home" zh=" — 首页" />
            </span>
          </Link>
          <nav
            aria-label={ready ? (language === "en" ? "Main navigation" : "主导航") : undefined}
            aria-labelledby={ready ? undefined : mainNavLabelId}
            className="site-header-nav hidden min-w-0 flex-wrap items-center justify-center gap-x-6 gap-y-0 text-sm"
          >
            {!ready && (
              <span id={mainNavLabelId} className="sr-only">
                <Bilingual en="Main navigation" zh="主导航" />
              </span>
            )}
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                aria-current={isNavItemActive(pathname, item.href) ? "page" : undefined}
                className={cn(
                  "focus-ring nav-link relative flex min-h-11 shrink-0 items-center rounded-sm px-1 font-medium",
                  isNavItemActive(pathname, item.href) ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Bilingual en={item.title.en} zh={item.title.zh} />
              </Link>
            ))}
          </nav>
          <div className="site-header-controls ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-x-2 gap-y-1 sm:gap-x-2.5">
            <ThemeToggle />
            <LanguageSwitcher />
            <button
              ref={menuButton}
              type="button"
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-navigation"
              aria-disabled={!ready || undefined}
              onClick={() => {
                if (!ready) return
                setMobileMenuOpen((previous) => !previous)
              }}
              className="site-header-menu-toggle focus-ring -mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-body-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground active:bg-accent"
              aria-label={
                ready
                  ? language === "en"
                    ? mobileMenuOpen ? "Close menu" : "Open menu"
                    : mobileMenuOpen ? "关闭菜单" : "打开菜单"
                  : undefined
              }
            >
              {mobileMenuOpen ? <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" /> : <Menu className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              {!ready && (
                <span className="sr-only">
                  <Bilingual en="Open menu" zh="打开菜单" />
                </span>
              )}
            </button>
          </div>
        </div>
        <div
          id="mobile-navigation"
          ref={(node) => { mobileMenu.current = node; if (node) node.inert = !mobileMenuOpen }}
          data-state={mobileMenuOpen ? "open" : "closed"}
          aria-hidden={!mobileMenuOpen}
          className="mobile-navigation data-[state=open]:shadow-drawer"
        >
          <div className="min-h-0 overflow-hidden">
            <div className="border-t border-rule bg-background/[0.98] backdrop-blur-md">
              <nav
                aria-label={ready ? (language === "en" ? "Mobile navigation" : "移动导航") : undefined}
                aria-labelledby={ready ? undefined : mobileNavLabelId}
                className="site-container flex flex-col gap-1 py-3"
              >
                {!ready && (
                  <span id={mobileNavLabelId} className="sr-only">
                    <Bilingual en="Mobile navigation" zh="移动导航" />
                  </span>
                )}
                {NAV_ITEMS.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={false}
                    onClick={navigateFromMobile}
                    tabIndex={mobileMenuOpen ? undefined : -1}
                    aria-current={isNavItemActive(pathname, item.href) ? "page" : undefined}
                    className={cn(
                      "focus-ring flex min-h-11 items-center rounded-md border border-transparent px-3 py-2 text-sm font-medium transition-colors duration-150 hover:bg-accent/70",
                      isNavItemActive(pathname, item.href)
                        ? "bg-accent text-foreground forced-colors:border-2 forced-colors:border-[Highlight] forced-colors:bg-[Canvas] forced-colors:text-[CanvasText]"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Bilingual en={item.title.en} zh={item.title.zh} />
                  </Link>
                ))}
              </nav>
            </div>
          </div>
        </div>
      </header>
    </>
  )
}
