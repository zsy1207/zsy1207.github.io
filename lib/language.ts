import type { Language } from "@/content/types"

const BCP47_LANGUAGE_TAGS: Record<Language, "en" | "zh-CN"> = {
  en: "en",
  zh: "zh-CN",
}

export type Bcp47LanguageTag = (typeof BCP47_LANGUAGE_TAGS)[Language]

export function toBcp47LanguageTag(language: Language): Bcp47LanguageTag {
  return BCP47_LANGUAGE_TAGS[language]
}

export function getContentLangAttribute(
  contentLanguage: Language,
  activeLanguage: Language,
): Bcp47LanguageTag | undefined {
  return contentLanguage !== activeLanguage ? toBcp47LanguageTag(contentLanguage) : undefined
}
