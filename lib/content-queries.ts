import type { BlogPost } from "@/content/blog-posts/types"
import type { Project } from "@/content/projects"
import type { Language } from "@/content/types"

interface ContentSearch {
  language: Language
  searchQuery: string
}

interface ContentFilters extends ContentSearch {
  selectedTag: string | null
}

type SearchablePost = Pick<BlogPost, "date" | "title" | "excerpt" | "tags">
type SearchableProject = Pick<Project, "title" | "description">

export function filterBlogPosts<T extends SearchablePost>({
  posts,
  language,
  searchQuery,
  selectedTag,
}: ContentFilters & { posts: readonly T[] }): T[] {
  // Keep blog search as a literal substring match, including whitespace.
  const query = searchQuery.toLowerCase()

  return [...posts]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .filter((post) => {
      const matchesSearch = post.title[language].toLowerCase().includes(query)
        || post.excerpt[language].toLowerCase().includes(query)
      const matchesTag = selectedTag ? post.tags.includes(selectedTag) : true
      return matchesSearch && matchesTag
    })
}

export function filterProjects<T extends SearchableProject>({
  projects,
  language,
  searchQuery,
}: ContentSearch & { projects: readonly T[] }): T[] {
  // Project search already trims surrounding whitespace; preserve that behavior.
  const query = searchQuery.trim().toLowerCase()

  return projects.filter((project) =>
    project.title.toLowerCase().includes(query) || project.description[language].toLowerCase().includes(query),
  )
}
