"use client"

import { useId, useState } from "react"
import type { BlogPost } from "@/content/blog-posts"
import { BLOG_TAGS as TAGS } from "@/content/blog-posts/tags"
import { filterBlogPosts, getBlogTagSummary } from "@/lib/content-queries"
import { formatDate } from "@/lib/format-date"
import { toBcp47LanguageTag } from "@/lib/language"
import { cn } from "@/lib/utils"
import { useLanguage, useLanguageReady, type Language } from "@/context/language-context"
import { Bilingual, getPreHydrationLangClass } from "@/components/bilingual"
import { FilterChip } from "@/components/ui/filter-chip"
import { EmptyList, ListEntry } from "@/components/list-entry"
import { PageHeader } from "@/components/page-header"

export function getBlogFilterStatusMessage(
  language: Language,
  count: number,
  activeTagLabel: string,
): string {
  if (count <= 0) {
    return language === "en" ? "No posts found." : "未找到文章。"
  }
  if (language === "en") {
    return `Showing ${count} ${count === 1 ? "post" : "posts"} for ${activeTagLabel}.`
  }
  return `显示 ${count} 篇文章（${activeTagLabel}）。`
}

function formatPostCount(count: number, language: Language) {
  if (language === "zh") return `${count} 篇文章`
  return count === 1 ? "1 post" : `${count} posts`
}

export function BlogsPage({
  posts,
  header = (
    <PageHeader
      title={<Bilingual en="Blogs" zh="博客" />}
      description={<Bilingual en="Writing, notes, and practical guides." zh="记录阅读、思考与实践经验。" />}
    />
  ),
}: {
  posts: Omit<BlogPost, "markdown">[]
  header?: React.ReactNode
}) {
  const { language } = useLanguage()
  const ready = useLanguageReady()
  const filterGroupLabelId = useId()
  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  const [hasFiltered, setHasFiltered] = useState(false)

  const { totalCount, tags, tagCounts, showFilters } = getBlogTagSummary(posts)
  const effectiveSelectedTag = showFilters ? selectedTag : null
  const filteredPosts = filterBlogPosts({ posts, selectedTag: effectiveSelectedTag })
  const allLabel = language === "en" ? "All" : "全部"
  const activeTagLabel =
    effectiveSelectedTag === null ? allLabel : (TAGS[effectiveSelectedTag]?.name[language] ?? effectiveSelectedTag)
  const filterStatusMessage =
    showFilters && hasFiltered
      ? getBlogFilterStatusMessage(language, filteredPosts.length, activeTagLabel)
      : ""

  const handleSelectTag = (tagId: string | null) => {
    setSelectedTag(tagId)
    setHasFiltered(true)
  }

  return (
    <>
      {header}

      {showFilters ? (
        <div
          role="group"
          aria-label={ready ? (language === "en" ? "Filter posts by tag" : "按标签筛选文章") : undefined}
          aria-labelledby={ready ? undefined : filterGroupLabelId}
          className="mb-0 flex flex-wrap items-center gap-x-4 gap-y-0 border-b border-rule pb-0 sm:gap-x-5 sm:gap-y-1"
        >
          {!ready && (
            <span id={filterGroupLabelId} className="sr-only">
              <Bilingual en="Filter posts by tag" zh="按标签筛选文章" />
            </span>
          )}
          <FilterChip selected={effectiveSelectedTag === null} onClick={() => handleSelectTag(null)}>
            <span><Bilingual en="All" zh="全部" /></span>
            <span className="ml-1.5 text-xs tabular-nums text-muted-foreground">{totalCount}</span>
          </FilterChip>
          {tags.map((tagId) => (
            <FilterChip
              key={tagId}
              selected={effectiveSelectedTag === tagId}
              onClick={() => handleSelectTag(tagId)}
            >
              <span><Bilingual en={TAGS[tagId]?.name.en ?? tagId} zh={TAGS[tagId]?.name.zh ?? tagId} /></span>
              <span className="ml-1.5 text-xs tabular-nums text-muted-foreground">
                {tagCounts[tagId]}
              </span>
            </FilterChip>
          ))}
        </div>
      ) : (
        <div className="border-b border-rule pb-3">
          <p className="text-sm tabular-nums text-muted-foreground">
            <Bilingual en={formatPostCount(totalCount, "en")} zh={formatPostCount(totalCount, "zh")} />
          </p>
        </div>
      )}

      <p
        className="sr-only"
        lang={toBcp47LanguageTag(language)}
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {filterStatusMessage}
      </p>

      <div id="blogs-results">
        <ul>
          {filteredPosts.map((post) => {
            const mismatchLanguage: Language = post.contentLanguage === "zh" ? "en" : "zh"
            const showMismatchBadge = !ready || post.contentLanguage !== language
            const badgeVisibilityClass = getPreHydrationLangClass(mismatchLanguage, ready)
            const languageBadge =
              post.contentLanguage === "zh" ? "Chinese only" : "仅英文"
            const enActionLabel = post.contentLanguage === "zh" ? "Read in Chinese" : "Read more"
            const zhActionLabel = post.contentLanguage === "en" ? "阅读英文原文" : "阅读更多"

            return (
              <ListEntry
                key={post.id}
                href={`/blogs/${post.slug}`}
                title={<Bilingual en={post.title.en} zh={post.title.zh} />}
                summary={<Bilingual en={post.excerpt.en} zh={post.excerpt.zh} />}
                action={<Bilingual en={enActionLabel} zh={zhActionLabel} />}
                meta={
                  <>
                    <time dateTime={post.date} className="tabular-nums">
                      <Bilingual en={formatDate(post.date, "en")} zh={formatDate(post.date, "zh")} />
                    </time>
                    {post.tags.map((tagId) => (
                      <span key={tagId} className="inline-flex items-center gap-2">
                        <span aria-hidden="true" className="text-muted-foreground/50">·</span>
                        <span><Bilingual en={TAGS[tagId]?.name.en ?? tagId} zh={TAGS[tagId]?.name.zh ?? tagId} /></span>
                      </span>
                    ))}
                    {showMismatchBadge && (
                      <span
                        lang={ready ? undefined : toBcp47LanguageTag(mismatchLanguage)}
                        className={cn(badgeVisibilityClass, "ml-1 inline-flex items-center rounded-full border border-border bg-secondary px-2 py-0.5 text-xs font-normal leading-none text-muted-foreground")}
                      >
                        {languageBadge}
                      </span>
                    )}
                  </>
                }
              />
            )
          })}
        </ul>

        {filteredPosts.length === 0 && (
          <EmptyList><Bilingual en="No posts found." zh="未找到文章。" /></EmptyList>
        )}
      </div>
    </>
  )
}
