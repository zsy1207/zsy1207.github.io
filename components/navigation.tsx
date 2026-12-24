"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Menu, X } from "lucide-react"
import { useLanguage } from "@/context/language-context"
import { useAnimation } from "@/context/animation-context"
import { NAV_ITEMS } from "@/content/navigation"
import { cn } from "@/lib/utils"
import { ThemeToggle } from "@/components/theme-toggle"
import { LanguageSwitcher } from "@/components/language-switcher"

function isNavItemActive(pathname: string, href: string) {
  return pathname === href || (href !== "/" && pathname.startsWith(`${href}/`))
}

export function Navigation() {
  const pathname = usePathname()
  const { language } = useLanguage()
  const { enabled } = useAnimation()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  const header = useRef<HTMLElement>(null)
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
    const desktop = window.matchMedia("(min-width: 768px)")
    function closeOnDesktop() {
      if (!desktop.matches) return
      if (mobileMenu.current?.contains(document.activeElement) || document.activeElement === menuButton.current) {
        document.getElementById("main-content")?.focus({ preventScroll: true })
      }
      setMobileMenuOpen(false)
    }
    desktop.addEventListener("change", closeOnDesktop)
    return () => desktop.removeEventListener("change", closeOnDesktop)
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
      <a href="#main-content" className="skip-link print:hidden">{language === "en" ? "Skip to content" : "跳转到正文"}</a>
      <header
        ref={header}
        className={cn(
          "sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur-md transition-[border-color,box-shadow,background-color] duration-200 supports-[backdrop-filter]:bg-background/85 print:hidden",
          scrolled
            ? "border-border shadow-[0_1px_12px_-4px_hsl(var(--foreground)/0.08)] dark:shadow-[0_1px_16px_-4px_rgb(0_0_0/0.45)]"
            : "border-border/75",
        )}
      >
        <div className="site-container flex min-h-16 flex-wrap items-center justify-between gap-x-2 gap-y-1 py-2 md:grid md:min-h-16 md:grid-cols-[auto_minmax(0,1fr)_auto] md:gap-x-2 md:gap-y-0 md:py-0 lg:gap-x-4">
          <Link
            href="/"
            prefetch={false}
            className="focus-ring group -ml-1 flex min-h-11 max-w-full min-w-0 items-center justify-self-start gap-1.5 rounded-sm"
          >
            <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center", enabled && "brand-icon-motion")}>
              <img src="/weather-icons-59-svgrepo-com.svg" alt="" width={26} height={26} decoding="async" className="dark:invert" />
            </span>
            <span className="text-[15px] font-semibold leading-snug tracking-tight text-foreground sm:text-[17px] md:whitespace-nowrap">
              {language === "en" ? (
                "Shiyang Zhou"
              ) : (
                <>
                  <span className="lg:hidden">周世扬</span>
                  <span className="hidden lg:inline">Shiyang Zhou（周世扬）</span>
                </>
              )}
            </span>
            <span className="sr-only">{language === "en" ? " — Home" : " — 首页"}</span>
          </Link>
          <nav aria-label={language === "en" ? "Main navigation" : "主导航"} className="hidden min-w-0 flex-wrap items-center justify-center gap-x-1.5 gap-y-0 text-sm md:flex lg:gap-x-6">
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
                {item.title[language]}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex shrink-0 items-center justify-end gap-2 sm:gap-2.5 md:ml-0">
            <ThemeToggle />
            <LanguageSwitcher />
            <button
              ref={menuButton}
              type="button"
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-navigation"
              onClick={() => setMobileMenuOpen((previous) => !previous)}
              className="focus-ring -mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-foreground/80 transition-colors duration-150 hover:bg-accent hover:text-foreground active:bg-accent md:hidden"
              aria-label={
                language === "en"
                  ? mobileMenuOpen ? "Close menu" : "Open menu"
                  : mobileMenuOpen ? "关闭菜单" : "打开菜单"
              }
            >
              {mobileMenuOpen ? <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" /> : <Menu className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
            </button>
          </div>
        </div>
        <div
          id="mobile-navigation"
          ref={(node) => { mobileMenu.current = node; if (node) node.inert = !mobileMenuOpen }}
          data-state={mobileMenuOpen ? "open" : "closed"}
          aria-hidden={!mobileMenuOpen}
          className="mobile-navigation data-[state=open]:shadow-[0_12px_32px_-12px_hsl(var(--foreground)/0.12)] dark:data-[state=open]:shadow-[0_16px_36px_-12px_rgb(0_0_0/0.55)] md:hidden"
        >
          <div className="min-h-0 overflow-hidden">
            <div className="border-t border-border/70 bg-background/[0.98] backdrop-blur-md">
              <nav aria-label={language === "en" ? "Mobile navigation" : "移动导航"} className="site-container flex flex-col gap-1 py-3">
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
                    {item.title[language]}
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
