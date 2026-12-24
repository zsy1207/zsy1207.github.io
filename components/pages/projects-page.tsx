"use client"

import {
  PROJECTS,
  type ContributionLinkStatus,
  type Project,
  type ProjectOwnership,
} from "@/content/projects"
import type { LocalizedText } from "@/content/types"
import { ListEntry } from "@/components/list-entry"
import { PageHeader } from "@/components/page-header"
import { useLanguage } from "@/context/language-context"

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
  const { language } = useLanguage()

  return (
    <>
      <PageHeader
        title={language === "en" ? "Projects" : "项目"}
        description={
          language === "en"
            ? "Authored tools, research workflows, and open-source contributions."
            : "自主开发的工具、研究工作流与开源贡献。"
        }
      />

      <div id="projects-results">
        {PROJECT_SECTIONS.map((section, sectionIndex) => (
          <section
            key={section.ownership}
            aria-labelledby={section.id}
            className={sectionIndex > 0 ? "mt-12 sm:mt-14" : undefined}
          >
            <div className="flex items-baseline justify-between gap-4 border-b border-border/75 pb-3">
              <h2
                id={section.id}
                className="text-lg font-semibold tracking-tight text-foreground"
              >
                {section.heading[language]}
              </h2>
              <span className="text-sm tabular-nums text-muted-foreground">
                {language === "en"
                  ? `${section.items.length} ${section.items.length === 1 ? "project" : "projects"}`
                  : `${section.items.length} 个项目`}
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
                  summary={project.description[language]}
                  detail={
                    project.ownership === "contribution" ? (
                      <>
                        <strong className="font-semibold text-foreground">
                          {language === "en" ? "Contribution:" : "贡献："}
                        </strong>
                        {language === "en" ? " " : ""}
                        {project.contribution[language]}
                      </>
                    ) : undefined
                  }
                  footer={
                    project.ownership === "contribution" ? (
                      <>
                        <span className="font-medium text-muted-foreground">
                          {language === "en" ? "Upstream PRs:" : "上游 PR："}
                        </span>
                        {project.contributionLinks.map((link) => (
                          <a
                            key={link.href}
                            href={link.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="focus-ring inline-flex items-center gap-1 rounded-md border border-border/80 bg-background/70 px-2 py-0.5 text-xs font-medium text-foreground/85 transition-colors duration-150 hover:border-accent-ink/50 hover:text-accent-ink"
                          >
                            <span className="tabular-nums">{link.label}</span>
                            <span className="text-muted-foreground">
                              ({CONTRIBUTION_STATUS_LABELS[link.status][language]})
                            </span>
                          </a>
                        ))}
                      </>
                    ) : undefined
                  }
                  action={language === "en" ? "View on GitHub" : "查看 GitHub"}
                  meta={project.tags.map((tag, index) => (
                    <span key={tag.en} className="inline-flex items-center gap-2">
                      {index > 0 && (
                        <span aria-hidden="true" className="text-muted-foreground/50">
                          ·
                        </span>
                      )}
                      <span>{tag[language]}</span>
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
