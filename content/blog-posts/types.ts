import type { Language, LocalizedText } from "@/content/types"
export type { Language, LocalizedText } from "@/content/types"

export type BlogLeadImageLoading = "priority" | "eager" | "lazy"

export interface BlogPost {
  id: string
  slug: string
  title: LocalizedText
  date: string
  tags: string[]
  excerpt: LocalizedText
  contentLanguage: Language
  socialImage?: string
  leadImageLoading?: BlogLeadImageLoading
  markdown: string
}
