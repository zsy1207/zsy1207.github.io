"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { BLOG_TAGS } from "@/content/blog-posts/tags"
import { ContentLanguageBoundary } from "@/components/content-language-boundary"
import { useLanguage, type Language } from "@/context/language-context"
import { formatDate } from "@/lib/format-date"

interface BlogPostPageProps {
  date: string
  tags: string[]
  contentLanguage: Language
  children: ReactNode
}

function BackToPostsLink({ label }: { label: string }) {
  return (
    <Link
      href="/blogs"
      prefetch={false}
      className="focus-ring group inline-flex min-h-11 items-center gap-2 rounded-sm text-sm text-muted-foreground transition-colors duration-150 hover:text-accent-ink"
    >
      <ArrowLeft
        className="h-4 w-4 transition-transform duration-200 motion-reduce:transition-none motion-safe:[@media(hover:hover)]:group-hover:-translate-x-0.5 motion-safe:group-focus-visible:-translate-x-0.5"
        aria-hidden="true"
      />
      {label}
    </Link>
  )
}

export function BlogPostPage({ date, tags, contentLanguage, children }: BlogPostPageProps) {
  const { language, setLanguage } = useLanguage()
  const backLabel = language === "en" ? "Back to all posts" : "返回所有文章"
  const isLanguageMismatch = contentLanguage !== language

  return (
    <div className="mx-auto max-w-[44rem]">
      <BackToPostsLink label={backLabel} />

      <article className="min-w-0 [overflow-wrap:anywhere]">
        <p className="mt-6 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm tabular-nums text-muted-foreground">
          <time dateTime={date}>{formatDate(date, language)}</time>
          {tags.map((tagId) => (
            <span key={tagId} className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="text-border">·</span>
              <span>{BLOG_TAGS[tagId]?.name[language] ?? tagId}</span>
            </span>
          ))}
        </p>
        {isLanguageMismatch && (
          <aside
            role="note"
            className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-lg border border-border bg-secondary/60 px-4 py-3 text-sm text-foreground/85"
          >
            <p className="min-w-0 leading-relaxed">
              {contentLanguage === "zh"
                ? "This article is currently available in Chinese only."
                : "本文目前仅提供英文版本。"}
            </p>
            <button
              type="button"
              onClick={() => setLanguage(contentLanguage)}
              className="focus-ring inline-flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-control-border bg-card px-3 text-sm font-medium text-foreground shadow-[0_1px_2px_hsl(var(--foreground)/0.04)] transition-[background-color,border-color,color] duration-150 ease-out hover:border-foreground/60 hover:bg-secondary/70 active:bg-secondary motion-reduce:transition-none [@media(pointer:coarse)]:min-h-11"
            >
              {contentLanguage === "zh" ? "Switch site to Chinese" : "切换为英文界面"}
            </button>
          </aside>
        )}
        <ContentLanguageBoundary contentLanguage={contentLanguage}>
          {children}
        </ContentLanguageBoundary>
      </article>

      <div className="mt-14 border-t border-border/75 pt-6">
        <BackToPostsLink label={backLabel} />
      </div>
    </div>
  )
}
