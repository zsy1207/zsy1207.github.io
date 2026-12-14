"use client"

import { Mail, Github } from "lucide-react"
import Image from "next/image"
import Link from "next/link"
import { useLanguage } from "@/context/language-context"
import { Avatar } from "@/components/ui/avatar"
import { SOCIAL_LINKS, type SocialLink } from "@/content/home"

const BIO_LINK = "interactive-link focus-ring rounded-sm"
const EMPHASIS = "font-medium text-foreground"

export function HomePage() {
  const { language } = useLanguage()

  return (
    <div className="home-profile flex w-full flex-col items-center justify-center gap-6 md:flex-row md:gap-9 lg:gap-14">
      <Avatar className="size-32 ring-1 ring-border/90 ring-offset-4 ring-offset-background shadow-[0_14px_36px_-14px_hsl(var(--foreground)/0.16)] sm:size-36 md:size-44 lg:size-52">
        <Image
          src="/photo.jpg"
          alt={language === "en" ? "Shiyang Zhou" : "周世扬"}
          width={224}
          height={224}
          priority
          sizes="(min-width: 1024px) 208px, (min-width: 768px) 176px, (min-width: 640px) 144px, 128px"
          className="h-full w-full object-cover dark:brightness-[0.94] dark:contrast-[1.02]"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full dark:shadow-[inset_0_0_24px_rgb(0_0_0/0.24)]"
        />
      </Avatar>
      <div className="w-full min-w-0 max-w-[36rem]">
        <h1 className="text-balance text-center text-[clamp(1.5rem,7.8vw,2.5rem)] font-semibold leading-[1.1] tracking-display text-foreground md:text-left md:text-[clamp(2.375rem,4.7vw,3rem)]">
          {language === "en" ? "Shiyang (Zephyr) Zhou" : "周世扬"}
        </h1>
        <p className="home-intro mt-4 text-center text-base prose-leading text-foreground/[0.78] md:mt-5 md:text-left">
          {language === "en" ? (
            <>
              <span>
                I am currently pursuing an M.Sc. in Meteorology at the{" "}
                <Link href="https://aos.fudan.edu.cn/" target="_blank" rel="noopener noreferrer" className={BIO_LINK}>
                  Department&nbsp;of Atmospheric and Oceanic Sciences&nbsp;(AOS)
                </Link>, <strong className={EMPHASIS}>Fudan University</strong>, advised by{" "}
                <strong className={EMPHASIS}><Link href="http://www.wenzhou-clim.com/" target="_blank" rel="noopener noreferrer" className={BIO_LINK}>Prof. Wen Zhou</Link></strong>.
              </span>{" "}
              <span>
                My research focuses on <strong className={EMPHASIS}><span className="whitespace-nowrap">ocean-ice-atmosphere</span> interactions, climate&nbsp;dynamics, monsoons, and extreme&nbsp;weather</strong>.
              </span>{" "}
              <span>I am passionate about AI&nbsp;agents, esports, consumer&nbsp;tech, soccer, badminton, philosophy, and abstract&nbsp;art.</span>
            </>
          ) : (
            <>
              <span>
                我目前正在<strong className={EMPHASIS}>复旦大学</strong><Link href="https://aos.fudan.edu.cn/" target="_blank" rel="noopener noreferrer" className={BIO_LINK}>大气与海洋科学系</Link><wbr />
                攻读气象专业硕士，指导老师为<strong className={EMPHASIS}><Link href="http://www.wenzhou-clim.com/" target="_blank" rel="noopener noreferrer" className={BIO_LINK}>周文教授</Link></strong>。
              </span>
              <span>研究方向为<strong className={EMPHASIS}>海-冰-气相互作用、气候动力学、季风与极端天气</strong>。</span>
              <span>我也是一位开发者，对 AI&nbsp;Agent、电竞、数码、足球、羽毛球、哲学、抽象艺术<wbr />等领域都有浓厚的兴趣。</span>
            </>
          )}
        </p>
        <ul className="mx-auto mt-5 flex flex-wrap justify-center gap-x-4 gap-y-1 border-t border-border/70 pt-3 text-sm font-medium max-[360px]:gap-x-3 max-[360px]:text-[13px] max-sm:max-w-[23rem] sm:gap-x-5 md:mt-7 md:justify-between md:gap-x-3 md:pt-5">
          {SOCIAL_LINKS.map((link) => (
            <li key={link.name}>
              <a
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className="focus-ring group inline-flex min-h-9 items-center gap-2 rounded-sm text-muted-foreground transition-colors duration-150 hover:text-accent-ink max-[360px]:gap-1.5 [@media(pointer:coarse)]:min-h-11"
              >
                <SocialIcon icon={link.icon} />
                {link.name}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function SocialIcon({ icon }: { icon: SocialLink["icon"] }) {
  if (icon === "mail") return <Mail className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
  if (icon === "github") return <Github className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
  return (
    <Image
      src={BRAND_ICONS[icon]}
      alt=""
      width={16}
      height={16}
      className="h-4 w-4 shrink-0 opacity-65 transition-opacity duration-150 group-hover:opacity-100 dark:invert"
    />
  )
}

const BRAND_ICONS: Record<Exclude<SocialLink["icon"], "mail" | "github">, string> = {
  "google-scholar": "/google-scholar.svg",
  researchgate: "/researchgate-svgrepo-com.svg",
  bilibili: "/bilibili-svgrepo-com.svg",
}
