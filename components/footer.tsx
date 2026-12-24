"use client"

import { usePathname } from "next/navigation"
import { useLanguage } from "@/context/language-context"
import { getSocialLinkLabel, SOCIAL_LINKS } from "@/content/home"

export function Footer() {
  const { language } = useLanguage()
  const pathname = usePathname()

  return (
    <footer className="border-t border-border/75 print:hidden">
      <div className="site-container flex flex-wrap items-center justify-between gap-x-8 gap-y-2 py-7 text-sm text-muted-foreground">
        <p suppressHydrationWarning>
          © {new Date().getFullYear()} {language === "en" ? "Shiyang (Zephyr) Zhou" : "周世扬"}
        </p>
        {/* The home page already shows social links next to the introduction. */}
        {pathname === "/" ? (
          <p className="text-muted-foreground">
            {language === "en" ? "Fudan University · Shanghai" : "复旦大学 · 上海"}
          </p>
        ) : (
          <ul className="flex flex-wrap gap-x-5 gap-y-2">
            {SOCIAL_LINKS.map((link) => {
              const isExternal = !/^mailto:/i.test(link.href)
              return (
                <li key={link.icon}>
                  <a
                    href={link.href}
                    target={isExternal ? "_blank" : undefined}
                    rel={isExternal ? "noopener noreferrer" : undefined}
                    className="focus-ring rounded-sm underline decoration-transparent underline-offset-4 transition-[color,text-decoration-color] duration-150 hover:text-accent-ink hover:decoration-accent-ink/60"
                  >
                    {getSocialLinkLabel(link, language)}
                  </a>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </footer>
  )
}
