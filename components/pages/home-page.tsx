"use client"

import { useId } from "react"
import { Mail, Github } from "lucide-react"
import { useLanguage, useLanguageReady } from "@/context/language-context"
import { Bilingual } from "@/components/bilingual"
import { Avatar } from "@/components/ui/avatar"
import { getSocialLinkLabel, SOCIAL_LINKS, type SocialLink } from "@/content/home"

const BIO_LINK = "interactive-link focus-ring rounded-sm"
const EMPHASIS = "font-medium text-foreground"

export function HomePage() {
  const { language } = useLanguage()
  const ready = useLanguageReady()
  const avatarLabelId = useId()

  return (
    <div className="flex min-h-[calc(100dvh-15rem)] items-center justify-center py-2 sm:py-4">
      <div className="flex w-full flex-col items-center gap-5 sm:gap-8 md:flex-row md:items-center md:justify-center md:gap-14">
        <Avatar
          sizeClassName="h-28 w-28 sm:h-44 sm:w-44 md:h-52 md:w-52"
          className="ring-1 ring-rule-strong ring-offset-4 ring-offset-background shadow-avatar"
        >
          {!ready && (
            <span id={avatarLabelId} className="sr-only">
              <Bilingual en="Shiyang Zhou" zh="周世扬" />
            </span>
          )}
          <img
            src="/photo.webp"
            alt={ready ? (language === "en" ? "Shiyang Zhou" : "周世扬") : ""}
            role={ready ? undefined : "img"}
            aria-labelledby={ready ? undefined : avatarLabelId}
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
          <h1 className="text-center text-balance text-2xl font-semibold leading-display tracking-display text-foreground sm:text-[3rem] md:text-left">
            <Bilingual en="Shiyang (Zephyr) Zhou" zh="周世扬" />
          </h1>
          <p className="mt-3 text-left text-base prose-leading text-body-foreground sm:mt-5">
            <Bilingual
              en={<>I am currently pursuing an M.Sc. in Meteorology at the <a href="https://aos.fudan.edu.cn/" target="_blank" rel="noopener noreferrer" className={BIO_LINK}>Department of Atmospheric and Oceanic Sciences (AOS)</a>, <strong className={EMPHASIS}>Fudan University</strong>, advised by <strong className={EMPHASIS}><a href="http://www.wenzhou-clim.com/" target="_blank" rel="noopener noreferrer" className={BIO_LINK}>Prof. Wen Zhou</a></strong>. My research focuses on <strong className={EMPHASIS}>ocean-ice-atmosphere interactions, climate dynamics, monsoons, and extreme weather</strong>. I am passionate about AI agents, esports, consumer tech, soccer, badminton, philosophy, and abstract art.</>}
              zh={<>我目前正在<strong className={EMPHASIS}>复旦大学</strong><a href="https://aos.fudan.edu.cn/" target="_blank" rel="noopener noreferrer" className={BIO_LINK}>大气与海洋科学系</a>攻读气象专业硕士，指导老师为<strong className={EMPHASIS}><a href="http://www.wenzhou-clim.com/" target="_blank" rel="noopener noreferrer" className={BIO_LINK}>周文教授</a></strong>，研究方向为<strong className={EMPHASIS}>海-冰-气相互作用、气候动力学、季风与极端天气</strong>。我也是一位开发者，对AI Agent/电竞/数码/足球/羽毛球/哲学/抽象艺术等领域都有浓厚的兴趣。</>}
            />
          </p>
          <ul className="mt-5 flex flex-wrap justify-center gap-x-6 gap-y-2 border-t border-rule pt-4 text-sm font-medium sm:mt-7 sm:pt-5 md:justify-start">
            {SOCIAL_LINKS.map((link) => {
              const isExternal = !/^mailto:/i.test(link.href)
              return (
                <li key={link.icon}>
                  <a
                    href={link.href}
                    target={isExternal ? "_blank" : undefined}
                    rel={isExternal ? "noopener noreferrer" : undefined}
                    className="focus-ring inline-flex min-h-9 items-center gap-2 rounded-sm text-muted-foreground transition-colors duration-150 hover:text-accent-ink [@media(pointer:coarse)]:min-h-11"
                  >
                    <SocialIcon icon={link.icon} />
                    <Bilingual en={getSocialLinkLabel(link, "en")} zh={getSocialLinkLabel(link, "zh")} />
                  </a>
                </li>
              )
            })}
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
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className="h-4 w-4 shrink-0"
      aria-hidden="true"
    >
      <path d={BRAND_ICON_PATHS[icon]} />
    </svg>
  )
}

const BRAND_ICON_PATHS: Record<Exclude<SocialLink["icon"], "mail" | "github">, string> = {
  "google-scholar":
    "M12 24a7 7 0 1 1 0-14 7 7 0 0 1 0 14zm0-24L0 9.5l4.838 3.94A8 8 0 0 1 12 9a8 8 0 0 1 7.162 4.44L24 9.5z",
  researchgate:
    "M19.586 0c-.818 0-1.508.19-2.073.565-.563.377-.97.936-1.213 1.68a3.193 3.193 0 0 0-.112.437 8.365 8.365 0 0 0-.078.53 9 9 0 0 0-.05.727c-.01.282-.013.621-.013 1.016a31.121 31.123 0 0 0 .014 1.017 9 9 0 0 0 .05.727 7.946 7.946 0 0 0 .077.53h-.005a3.334 3.334 0 0 0 .113.438c.245.743.65 1.303 1.214 1.68.565.376 1.256.564 2.075.564.8 0 1.536-.213 2.105-.603.57-.39.94-.916 1.175-1.65.076-.235.135-.558.177-.93a10.9 10.9 0 0 0 .043-1.207v-.82c0-.095-.047-.142-.14-.142h-3.064c-.094 0-.14.047-.14.141v.956c0 .094.046.14.14.14h1.666c.056 0 .084.03.084.086 0 .36 0 .62-.036.865-.038.244-.1.447-.147.606-.108.385-.348.664-.638.876-.29.212-.738.35-1.227.35-.545 0-.901-.15-1.21-.353-.306-.203-.517-.454-.67-.915a3.136 3.136 0 0 1-.147-.762 17.366 17.367 0 0 1-.034-.656c-.01-.26-.014-.572-.014-.939a26.401 26.403 0 0 1 .014-.938 15.821 15.822 0 0 1 .035-.656 3.19 3.19 0 0 1 .148-.76 1.89 1.89 0 0 1 .742-1.01c.344-.244.593-.352 1.137-.352.508 0 .815.096 1.144.303.33.207.528.492.764.925.047.094.111.118.198.07l1.044-.43c.075-.048.09-.115.042-.199a3.549 3.549 0 0 0-.466-.742 3 3 0 0 0-.679-.607 3.313 3.313 0 0 0-.903-.41A4.068 4.068 0 0 0 19.586 0zM8.217 5.836c-1.69 0-3.036.086-4.297.086-1.146 0-2.291 0-3.007-.029v.831l1.088.2c.744.144 1.174.488 1.174 2.264v11.288c0 1.777-.43 2.12-1.174 2.263l-1.088.2v.832c.773-.029 2.12-.086 3.465-.086 1.29 0 2.951.057 3.667.086v-.831l-1.49-.2c-.773-.115-1.174-.487-1.174-2.264v-4.784c.688.057 1.29.057 2.206.057 1.748 3.123 3.41 5.472 4.355 6.56.86 1.032 2.177 1.691 3.839 1.691.487 0 1.003-.086 1.318-.23v-.744c-1.031 0-2.063-.716-2.808-1.518-1.26-1.376-2.95-3.582-4.355-6.074 2.32-.545 4.04-2.722 4.04-4.9 0-3.208-2.492-4.698-5.758-4.698zm-.515 1.29c2.406 0 3.839 1.26 3.839 3.552 0 2.263-1.547 3.782-4.097 3.782-.974 0-1.404-.03-2.063-.086v-7.19c.66-.059 1.547-.059 2.32-.059z",
  bilibili:
    "M18.223 3.086a1.25 1.25 0 0 1 0 1.768L17.08 5.996h1.17A3.75 3.75 0 0 1 22 9.747v7.5a3.75 3.75 0 0 1-3.75 3.75H5.75A3.75 3.75 0 0 1 2 17.247v-7.5a3.75 3.75 0 0 1 3.75-3.75h1.166L5.775 4.855a1.25 1.25 0 1 1 1.767-1.768l2.652 2.652c.079.079.145.165.198.257h3.213c.053-.092.12-.18.199-.258l2.651-2.652a1.25 1.25 0 0 1 1.768 0zm.027 5.42H5.75a1.25 1.25 0 0 0-1.247 1.157l-.003.094v7.5c0 .659.51 1.199 1.157 1.246l.093.004h12.5a1.25 1.25 0 0 0 1.247-1.157l.003-.093v-7.5c0-.69-.56-1.25-1.25-1.25zm-10 2.5c.69 0 1.25.56 1.25 1.25v1.25a1.25 1.25 0 1 1-2.5 0v-1.25c0-.69.56-1.25 1.25-1.25zm7.5 0c.69 0 1.25.56 1.25 1.25v1.25a1.25 1.25 0 1 1-2.5 0v-1.25c0-.69.56-1.25 1.25-1.25z",
}
