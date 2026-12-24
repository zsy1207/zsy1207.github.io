import type { Language, LocalizedText } from "@/content/types"

export interface SocialLink {
  name: LocalizedText | string
  href: string
  icon: "mail" | "github" | "google-scholar" | "researchgate" | "bilibili"
}

export function getSocialLinkLabel(link: SocialLink, language: Language): string {
  return typeof link.name === "string" ? link.name : link.name[language]
}

export const SOCIAL_LINKS: SocialLink[] = [
  {
    name: { en: "Email", zh: "邮箱" },
    href: "mailto:zhoushiyang1207@outlook.com",
    icon: "mail",
  },
  {
    name: "GitHub",
    href: "https://github.com/zsy1207",
    icon: "github",
  },
  {
    name: "Google Scholar",
    href: "https://scholar.google.com/citations?hl=en&user=0l54DjwAAAAJ",
    icon: "google-scholar",
  },
  {
    name: "ResearchGate",
    href: "https://www.researchgate.net/profile/Shiyang-Zhou",
    icon: "researchgate",
  },
  {
    name: "Bilibili",
    href: "https://space.bilibili.com/476997702",
    icon: "bilibili",
  },
]

