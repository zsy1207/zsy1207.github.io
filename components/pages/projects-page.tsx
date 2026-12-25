"use client"

import {
  PROJECTS,
  type ContributionLinkStatus,
  type Project,
  type ProjectOwnership,
} from "@/content/projects"
import type { LocalizedText } from "@/content/types"
import { Bilingual } from "@/components/bilingual"
import { ListEntry } from "@/components/list-entry"
import { PageHeader } from "@/components/page-header"

const CONTRIBUTION_STATUS_LABELS: Record<ContributionLinkStatus, LocalizedText> = {
  merged: { en: "merged", zh: "已合并" },
  open: { en: "open", zh: "审核中" },
  closed: { en: "closed", zh: "未合并" },
  integrated: { en: "integrated", zh: "已合入" },
}

interface ProjectSection {
  id: string
  ownership: ProjectOwnership
  heading: LocalizedText
  items: Project[]
}

const PROJECT_SECTIONS: ProjectSection[] = [
  {
    id: "authored-projects-heading",
    ownership: "authored",
    heading: { en: "Authored Projects", zh: "自主项目" },
    items: PROJECTS.filter((project) => project.ownership === "authored"),
  },
  {
    id: "open-source-contributions-heading",
    ownership: "contribution",
    heading: { en: "Open-Source Contributions", zh: "开源贡献" },
    items: PROJECTS.filter((project) => project.ownership === "contribution"),
  },
]

export function ProjectsPage() {
  return (
    <>
      <PageHeader
        title={<Bilingual en="Projects" zh="项目" />}
        description={
          <Bilingual
            en="Authored tools, research workflows, and open-source contributions."
            zh="自主开发的工具、研究工作流与开源贡献。"
          />
        }
      />

      <div id="projects-results">
        {PROJECT_SECTIONS.map((section, sectionIndex) => (
          <section
            key={section.ownership}
            aria-labelledby={section.id}
            className={sectionIndex > 0 ? "mt-12 sm:mt-14" : undefined}
          >
            <div className="flex items-baseline justify-between gap-4 border-b border-rule pb-3">
              <h2
                id={section.id}
                className="text-lg font-semibold tracking-tight text-foreground"
              >
                <Bilingual en={section.heading.en} zh={section.heading.zh} />
              </h2>
              <span className="text-sm tabular-nums text-muted-foreground">
                <Bilingual
                  en={`${section.items.length} ${section.items.length === 1 ? "project" : "projects"}`}
                  zh={`${section.items.length} 个项目`}
                />
              </span>
            </div>

            <ul className={sectionIndex === 0 ? "[&>li:last-child]:border-b-0" : undefined}>
              {section.items.map((project) => (
                <ListEntry
                  key={project.title}
                  href={project.href}
                  external
                  title={project.title}
                  titleAs="h3"
                  summary={<Bilingual en={project.description.en} zh={project.description.zh} />}
                  detail={
                    project.ownership === "contribution" ? (
                      <Bilingual
                        en={
                          <>
                            <strong className="font-semibold text-foreground">Contribution:</strong>{" "}
                            {project.contribution.en}
                          </>
                        }
                        zh={
                          <>
                            <strong className="font-semibold text-foreground">贡献：</strong>
                            {project.contribution.zh}
                          </>
                        }
                      />
                    ) : undefined
                  }
                  footer={
                    project.ownership === "contribution" ? (
                      <>
                        <span className="font-medium text-muted-foreground">
                          <Bilingual en="Upstream PRs:" zh="上游 PR：" />
                        </span>
                        {project.contributionLinks.map((link) => (
                          <a
                            key={link.href}
                            href={link.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="focus-ring inline-flex items-center gap-1 rounded-md border border-rule-strong bg-background/70 px-2 py-0.5 text-xs font-medium text-body-foreground transition-colors duration-150 hover:border-accent-ink/50 hover:text-accent-ink"
                          >
                            <span className="tabular-nums">{link.label}</span>
                            <span className="text-muted-foreground">
                              (<Bilingual
                                en={CONTRIBUTION_STATUS_LABELS[link.status].en}
                                zh={CONTRIBUTION_STATUS_LABELS[link.status].zh}
                              />)
                            </span>
                          </a>
                        ))}
                      </>
                    ) : undefined
                  }
                  action={<Bilingual en="View on GitHub" zh="查看 GitHub" />}
                  meta={project.tags.map((tag, index) => (
                    <span key={tag.en} className="inline-flex items-center gap-2">
                      {index > 0 && (
                        <span aria-hidden="true" className="text-muted-foreground/50">
                          ·
                        </span>
                      )}
                      <span><Bilingual en={tag.en} zh={tag.zh} /></span>
                    </span>
                  ))}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  )
}
