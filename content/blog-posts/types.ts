import type { Language, LocalizedText } from "@/content/types"
export type { Language, LocalizedText } from "@/content/types"

export interface BlogPost {
  id: string
  slug: string
  title: LocalizedText
  date: string
  tags: string[]
  excerpt: LocalizedText
  contentLanguage: Language
  socialImage?: string
  prioritizeLeadImage?: boolean
  markdown: string
}
