"use client"

import { PROJECTS } from "@/content/projects"
import { Bilingual } from "@/components/bilingual"
import { ListEntry } from "@/components/list-entry"
import { PageHeader } from "@/components/page-header"

const contributorTag = { en: "Contributor", zh: "贡献者" }

export function ProjectsPage() {
  return (
    <>
      <PageHeader
        title={<Bilingual en="Projects" zh="项目" />}
        description={
          <Bilingual en="Scripts, tools, and research workflows." zh="整理脚本、工具与研究工作流。" />
        }
      />

      <div id="projects-results" className="border-t border-rule">
        <ul>
          {PROJECTS.map((project) => {
            const tags = project.ownership === "contribution"
              ? [contributorTag, ...project.tags]
              : project.tags

            return (
              <ListEntry
                key={project.title}
                href={project.href}
                external
                title={project.title}
                summary={<Bilingual en={project.description.en} zh={project.description.zh} />}
                action={<Bilingual en="View on GitHub" zh="查看 GitHub" />}
                meta={tags.map((tag, index) => (
                  <span key={tag.en} className="inline-flex items-center gap-2">
                    {index > 0 && (
                      <span aria-hidden="true" className="text-muted-foreground/50">·</span>
                    )}
                    <span><Bilingual en={tag.en} zh={tag.zh} /></span>
                  </span>
                ))}
              />
            )
          })}
        </ul>
      </div>
    </>
  )
}
