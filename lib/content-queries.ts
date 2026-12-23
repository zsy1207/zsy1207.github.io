import type { BlogPost } from "@/content/blog-posts/types"

export function filterBlogPosts<T extends Pick<BlogPost, "date" | "tags">>({
  posts,
  selectedTag,
}: { posts: readonly T[]; selectedTag: string | null }): T[] {
  return posts
    .filter((post) => !selectedTag || post.tags.includes(selectedTag))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
}
