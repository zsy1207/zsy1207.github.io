"use client"

import { useId } from "react"
import { useLanguage, useLanguageReady } from "@/context/language-context"
import { Bilingual } from "@/components/bilingual"
import { Avatar } from "@/components/ui/avatar"

export function HomeAvatar() {
  const { language } = useLanguage()
  const ready = useLanguageReady()
  const avatarLabelId = useId()

  return (
    <Avatar
      sizeClassName="h-36 w-36 sm:h-44 sm:w-44 md:h-52 md:w-52"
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
  )
}
