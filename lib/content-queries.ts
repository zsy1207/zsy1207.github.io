import type { BlogPost } from "@/content/blog-posts/types"

export interface BlogTagSummary {
  totalCount: number
  tags: string[]
  tagCounts: Record<string, number>
  showFilters: boolean
}

export function getBlogTagSummary<T extends Pick<BlogPost, "tags">>(
  posts: readonly T[],
): BlogTagSummary {
  const tags: string[] = []
  const tagCounts: Record<string, number> = {}

  for (const post of posts) {
    for (const tagId of new Set(post.tags)) {
      if (!(tagId in tagCounts)) {
        tags.push(tagId)
        tagCounts[tagId] = 0
      }
      tagCounts[tagId] += 1
    }
  }

  const totalCount = posts.length
  const showFilters = totalCount > 1 && tags.some((tagId) => tagCounts[tagId] < totalCount)

  return {
    totalCount,
    tags,
    tagCounts,
    showFilters,
  }
}

export function filterBlogPosts<T extends Pick<BlogPost, "date" | "tags">>({
  posts,
  selectedTag,
}: { posts: readonly T[]; selectedTag: string | null }): T[] {
  return posts
    .filter((post) => !selectedTag || post.tags.includes(selectedTag))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
}
