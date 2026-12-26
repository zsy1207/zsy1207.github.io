"use client"

import { usePathname } from "next/navigation"
import { Bilingual } from "@/components/bilingual"
import { getSocialLinkLabel, SOCIAL_LINKS } from "@/content/home"

export function Footer() {
  const pathname = usePathname()

  return (
    <footer className="border-t border-rule print:hidden">
      <div className="site-container flex flex-wrap items-center justify-between gap-x-8 gap-y-2 py-5 text-sm text-muted-foreground sm:py-7">
        <p suppressHydrationWarning>
          © {new Date().getFullYear()} <Bilingual en="Shiyang (Zephyr) Zhou" zh="周世扬" />
        </p>
        {/* The home page already shows social links next to the introduction. */}
        {pathname === "/" ? (
          <p className="text-muted-foreground">
            <Bilingual en="Fudan University · Shanghai" zh="复旦大学 · 上海" />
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
                    className="focus-ring inline-flex min-h-9 items-center rounded-sm underline decoration-transparent underline-offset-4 transition-[color,text-decoration-color] duration-150 hover:text-accent-ink hover:decoration-accent-ink/60 [@media(pointer:coarse)]:min-h-11"
                  >
                    <Bilingual en={getSocialLinkLabel(link, "en")} zh={getSocialLinkLabel(link, "zh")} />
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
