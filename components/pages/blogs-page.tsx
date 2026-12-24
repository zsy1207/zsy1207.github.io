"use client"

import { useState } from "react"
import type { BlogPost } from "@/content/blog-posts"
import { BLOG_TAGS as TAGS } from "@/content/blog-posts/tags"
import { filterBlogPosts } from "@/lib/content-queries"
import { formatDate } from "@/lib/format-date"
import { toBcp47LanguageTag } from "@/lib/language"
import { useLanguage, type Language } from "@/context/language-context"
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

export function BlogsPage({ posts }: { posts: Omit<BlogPost, "markdown">[] }) {
  const { language } = useLanguage()
  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  const [hasFiltered, setHasFiltered] = useState(false)

  const allTagIds = Array.from(new Set(posts.flatMap((post) => post.tags)))
  const filteredPosts = filterBlogPosts({ posts, selectedTag })
  const allLabel = language === "en" ? "All" : "全部"
  const activeTagLabel = selectedTag === null ? allLabel : (TAGS[selectedTag]?.name[language] ?? selectedTag)
  const filterStatusMessage = hasFiltered
    ? getBlogFilterStatusMessage(language, filteredPosts.length, activeTagLabel)
    : ""

  const handleSelectTag = (tagId: string | null) => {
    setSelectedTag(tagId)
    setHasFiltered(true)
  }

  return (
    <>
      <PageHeader
        title={language === "en" ? "Blogs" : "博客"}
        description={language === "en" ? "Writing, notes, and practical guides." : "记录阅读、思考与实践经验。"}
      />

      <div
        role="group"
        aria-label={language === "en" ? "Filter posts by tag" : "按标签筛选文章"}
        className="mb-0 flex flex-wrap items-center gap-x-4 gap-y-0 border-b border-border/75 pb-0 sm:gap-x-5 sm:gap-y-1"
      >
        <FilterChip selected={selectedTag === null} onClick={() => handleSelectTag(null)}>
          {allLabel}
        </FilterChip>
        {allTagIds.map((tagId) => (
          <FilterChip key={tagId} selected={selectedTag === tagId} onClick={() => handleSelectTag(tagId)}>
            {TAGS[tagId]?.name[language] ?? tagId}
          </FilterChip>
        ))}
      </div>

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
          {filteredPosts.map((post) => (
            <ListEntry
              key={post.id}
              href={`/blogs/${post.slug}`}
              title={post.title[language]}
              summary={post.excerpt[language]}
              action={language === "en" ? "Read more" : "阅读更多"}
              meta={
                <>
                  <time dateTime={post.date} className="tabular-nums">
                    {formatDate(post.date, language)}
                  </time>
                  {post.tags.map((tagId) => (
                    <span key={tagId} className="inline-flex items-center gap-2">
                      <span aria-hidden="true" className="text-muted-foreground/50">·</span>
                      <span>{TAGS[tagId]?.name[language] ?? tagId}</span>
                    </span>
                  ))}
                </>
              }
            />
          ))}
        </ul>

        {filteredPosts.length === 0 && (
          <EmptyList>{language === "en" ? "No posts found." : "未找到文章。"}</EmptyList>
        )}
      </div>
    </>
  )
}
