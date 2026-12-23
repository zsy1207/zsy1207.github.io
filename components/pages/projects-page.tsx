"use client"

import { PROJECTS } from "@/content/projects"
import { ListEntry } from "@/components/list-entry"
import { PageHeader } from "@/components/page-header"
import { useLanguage } from "@/context/language-context"

export function ProjectsPage() {
  const { language } = useLanguage()

  return (
    <>
      <PageHeader
        title={language === "en" ? "Projects" : "项目"}
        description={language === "en" ? "Scripts, tools, and research workflows." : "整理脚本、工具与研究工作流。"}
      />

      <div id="projects-results" className="border-t border-border/75">
        <ul>
          {PROJECTS.map((project) => (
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
      </div>
    </>
  )
}
