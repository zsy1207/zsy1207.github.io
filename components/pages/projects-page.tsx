"use client"

import { useState } from "react"
import { PROJECTS } from "@/content/projects"
import { filterProjects } from "@/lib/content-queries"
import { SearchInput } from "@/components/ui/search-input"
import { EmptyList, ListEntry } from "@/components/list-entry"
import { PageHeader } from "@/components/page-header"
import { useLanguage } from "@/context/language-context"

export function ProjectsPage() {
  const { language } = useLanguage()
  const [searchQuery, setSearchQuery] = useState("")
  const filteredProjects = filterProjects({ projects: PROJECTS, language, searchQuery })

  return (
    <>
      <PageHeader
        title={language === "en" ? "Projects" : "项目"}
        description={language === "en" ? "Scripts, tools, and research workflows." : "整理脚本、工具与研究工作流。"}
      >
        <SearchInput
          aria-label={language === "en" ? "Search projects" : "搜索项目"}
          aria-controls="projects-results"
          placeholder={language === "en" ? "Search projects..." : "搜索项目..."}
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
        />
      </PageHeader>

      <p
        className="sr-only sm:not-sr-only sm:mb-2 sm:text-right sm:text-sm sm:tabular-nums sm:text-muted-foreground"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {language === "en"
          ? `${filteredProjects.length} ${filteredProjects.length === 1 ? "project" : "projects"} found`
          : `找到 ${filteredProjects.length} 个项目`}
      </p>

      <div id="projects-results" className="border-t border-border/75">
        <ul>
          {filteredProjects.map((project) => (
            <ListEntry
              key={project.title}
              href={project.href}
              external
              title={project.title}
              summary={project.description[language]}
              action={language === "en" ? "View on GitHub" : "查看 GitHub"}
              meta={project.tags.map((tag, index) => (
                <span key={tag.en} className="inline-flex items-center gap-2">
                  {index > 0 && <span aria-hidden="true" className="text-muted-foreground/50">·</span>}
                  <span>{tag[language]}</span>
                </span>
              ))}
            />
          ))}
        </ul>

        {filteredProjects.length === 0 && (
          <EmptyList>
            {language === "en"
              ? "No projects match your search."
              : "没有符合搜索条件的项目。"}
          </EmptyList>
        )}
      </div>
    </>
  )
}
