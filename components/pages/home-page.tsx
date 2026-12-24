"use client"

import Link from "next/link"
import { ArrowRight, Mail, Github } from "lucide-react"
import { useLanguage } from "@/context/language-context"
import { Avatar } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { SOCIAL_LINKS, type SocialLink } from "@/content/home"

const BIO_LINK = "interactive-link focus-ring rounded-sm"
const EMPHASIS = "font-medium text-foreground"

export function HomePage() {
  const { language } = useLanguage()

  return (
    <div className="flex min-h-[calc(100dvh-15rem)] items-center justify-center py-4">
      <div className="flex w-full flex-col items-center gap-8 md:flex-row md:items-center md:justify-center md:gap-14">
        <Avatar
          sizeClassName="h-36 w-36 sm:h-44 sm:w-44 md:h-52 md:w-52"
          className="ring-1 ring-border/90 ring-offset-4 ring-offset-background shadow-[0_14px_36px_-14px_hsl(var(--foreground)/0.16)]"
        >
          <img
            src="/photo.webp"
            alt={language === "en" ? "Shiyang Zhou" : "周世扬"}
            width={224}
            height={224}
            fetchPriority="high"
            decoding="async"
            className="h-full w-full object-cover dark:brightness-[0.94] dark:contrast-[1.02]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full dark:shadow-[inset_0_0_24px_rgb(0_0_0/0.24)]"
          />
        </Avatar>
        <div className="w-full max-w-[36rem]">
          <h1 className="text-center text-balance text-[2.125rem] font-semibold leading-[1.08] tracking-display text-foreground sm:text-[3rem] md:text-left">
            {language === "en" ? "Shiyang (Zephyr) Zhou" : "周世扬"}
          </h1>
          <p className="mt-5 text-left text-base prose-leading text-foreground/[0.78]">
            {language === "en" ? <>I am currently pursuing an M.Sc. in Meteorology at the <a href="https://aos.fudan.edu.cn/" target="_blank" rel="noopener noreferrer" className={BIO_LINK}>Department of Atmospheric and Oceanic Sciences (AOS)</a>, <strong className={EMPHASIS}>Fudan University</strong>, advised by <strong className={EMPHASIS}><a href="http://www.wenzhou-clim.com/" target="_blank" rel="noopener noreferrer" className={BIO_LINK}>Prof. Wen Zhou</a></strong>. My research focuses on <strong className={EMPHASIS}>ocean-ice-atmosphere interactions, climate dynamics, monsoons, and extreme weather</strong>. I am passionate about AI agents, esports, consumer tech, soccer, badminton, philosophy, and abstract art.</> : <>我目前正在<strong className={EMPHASIS}>复旦大学</strong><a href="https://aos.fudan.edu.cn/" target="_blank" rel="noopener noreferrer" className={BIO_LINK}>大气与海洋科学系</a>攻读气象专业硕士，指导老师为<strong className={EMPHASIS}><a href="http://www.wenzhou-clim.com/" target="_blank" rel="noopener noreferrer" className={BIO_LINK}>周文教授</a></strong>，研究方向为<strong className={EMPHASIS}>海-冰-气相互作用、气候动力学、季风与极端天气</strong>。我也是一位开发者，对AI Agent/电竞/数码/足球/羽毛球/哲学/抽象艺术等领域都有浓厚的兴趣。</>}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3 md:justify-start">
            <Button asChild variant="default" size="compactWide" radius="md" className="group gap-1.5">
              <Link href="/resume" prefetch={false}>
                {language === "en" ? "Resume" : "简历"}
                <ArrowRight
                  className="h-3.5 w-3.5 transition-transform duration-150 motion-safe:group-hover:translate-x-0.5"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              </Link>
            </Button>
            <Button asChild variant="outline" size="compactWide" radius="md" className="group gap-1.5">
              <Link href="/publications" prefetch={false}>
                {language === "en" ? "Publications" : "出版物"}
                <ArrowRight
                  className="h-3.5 w-3.5 text-muted-foreground transition-transform duration-150 motion-safe:group-hover:translate-x-0.5"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              </Link>
            </Button>
            <Button
              asChild
              variant="link"
              size="compact"
              radius="md"
              className="group gap-1.5 px-2 text-muted-foreground hover:text-foreground"
            >
              <Link href="/projects" prefetch={false}>
                {language === "en" ? "Projects" : "项目"}
                <ArrowRight
                  className="h-3.5 w-3.5 transition-transform duration-150 motion-safe:group-hover:translate-x-0.5"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              </Link>
            </Button>
          </div>
          <ul className="mt-6 flex flex-wrap justify-center gap-x-6 gap-y-2 border-t border-border/70 pt-5 text-sm font-medium md:justify-start">
            {SOCIAL_LINKS.map((link) => (
              <li key={link.name}>
                <a
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="focus-ring group inline-flex min-h-9 items-center gap-2 rounded-sm text-muted-foreground transition-colors duration-150 hover:text-accent-ink [@media(pointer:coarse)]:min-h-11"
                >
                  <SocialIcon icon={link.icon} />
                  {link.name}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}

function SocialIcon({ icon }: { icon: SocialLink["icon"] }) {
  if (icon === "mail") return <Mail className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
  if (icon === "github") return <Github className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
  return (
    <img
      src={BRAND_ICONS[icon]}
      alt=""
      width={16}
      height={16}
      loading="lazy"
      decoding="async"
      className="h-4 w-4 shrink-0 opacity-65 transition-opacity duration-150 group-hover:opacity-100 dark:invert"
    />
  )
}

const BRAND_ICONS: Record<Exclude<SocialLink["icon"], "mail" | "github">, string> = {
  "google-scholar": "/google-scholar.svg",
  researchgate: "/researchgate-svgrepo-com.svg",
  bilibili: "/bilibili-svgrepo-com.svg",
}
