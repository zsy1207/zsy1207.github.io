"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { BLOG_TAGS } from "@/content/blog-posts/tags"
import { Bilingual } from "@/components/bilingual"
import { ContentLanguageBoundary } from "@/components/content-language-boundary"
import type { Language } from "@/content/types"
import { formatDate } from "@/lib/format-date"

interface BlogPostPageProps {
  date: string
  tags: string[]
  contentLanguage: Language
  children: ReactNode
}

function BackToPostsLink() {
  return (
    <Link
      href="/blogs"
      prefetch={false}
      className="focus-ring group inline-flex min-h-11 items-center gap-2 rounded-sm text-sm text-muted-foreground transition-colors duration-150 hover:text-accent-ink print:hidden"
    >
      <ArrowLeft
        className="h-4 w-4 transition-transform duration-200 motion-reduce:transition-none motion-safe:[@media(hover:hover)]:group-hover:-translate-x-0.5 motion-safe:group-focus-visible:-translate-x-0.5"
        aria-hidden="true"
      />
      <Bilingual en="Back to all posts" zh="返回所有文章" />
    </Link>
  )
}

export function BlogPostPage({
  date,
  tags,
  contentLanguage,
  children,
}: BlogPostPageProps) {
  return (
    <div className="mx-auto max-w-[44rem]">
      <BackToPostsLink />

      <article className="min-w-0 [overflow-wrap:anywhere]">
        <p className="mt-6 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm tabular-nums text-muted-foreground">
          <time dateTime={date}>
            <Bilingual en={formatDate(date, "en")} zh={formatDate(date, "zh")} />
          </time>
          {tags.map((tagId) => (
            <span key={tagId} className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="text-muted-foreground/50">·</span>
              <span>
                <Bilingual en={BLOG_TAGS[tagId]?.name.en ?? tagId} zh={BLOG_TAGS[tagId]?.name.zh ?? tagId} />
              </span>
            </span>
          ))}
        </p>

        <ContentLanguageBoundary contentLanguage={contentLanguage}>
          {children}
        </ContentLanguageBoundary>
      </article>

      <div className="mt-14 border-t border-rule pt-6 print:hidden">
        <BackToPostsLink />
      </div>
    </div>
  )
}
