"use client"

import { Bilingual } from "@/components/bilingual"
import { ContentLanguageBoundary } from "@/components/content-language-boundary"
import { EmptyList } from "@/components/list-entry"
import { PageHeader } from "@/components/page-header"
import { PUBLICATION_GROUPS } from "@/content/publications"

export function PublicationsPage() {
  return (
    <>
      <PageHeader title={<Bilingual en="Publications" zh="出版物" />} />

      {PUBLICATION_GROUPS.map((group, groupIndex) => {
        // Reference numbers run across year groups.
        const offset = PUBLICATION_GROUPS.slice(0, groupIndex).reduce((count, earlier) => count + earlier.publications.length, 0)
        return (
          <section key={group.year} className="border-t border-rule py-8 sm:py-9">
            <div className="flex break-after-avoid items-baseline justify-between gap-4">
              <h2 className="text-lg font-semibold tabular-nums tracking-tight text-foreground">{group.year}</h2>
              <span className="text-sm tabular-nums text-muted-foreground">
                <Bilingual
                  en={`${group.publications.length} ${group.publications.length === 1 ? "paper" : "papers"}`}
                  zh={`${group.publications.length} 篇`}
                />
              </span>
            </div>
            <ol className="mt-2 divide-y divide-rule-subtle" start={offset + 1}>
              {group.publications.map((pub, index) => (
                <li key={pub.id} className="-mx-3 grid break-inside-avoid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-1 rounded-lg px-3 py-4 text-base prose-leading text-body-foreground transition-colors duration-150 [overflow-wrap:anywhere] [@media(hover:hover)]:hover:bg-secondary/50 [&_strong]:font-semibold [&_strong]:text-foreground">
                  <span
                    aria-hidden="true"
                    className="pt-[0.15rem] text-sm font-medium tabular-nums text-muted-foreground"
                  >
                    [{offset + index + 1}]
                  </span>
                  <ContentLanguageBoundary as="p" contentLanguage={pub.language} className="min-w-0 prose-leading">
                    {pub.citation}
                    {pub.doiUrl && (
                      <>
                        {" "}
                        <a
                          href={pub.doiUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="interactive-link focus-ring rounded-sm print:no-underline"
                        >
                          {pub.doiUrl}
                        </a>
                      </>
                    )}
                  </ContentLanguageBoundary>
                </li>
              ))}
            </ol>
          </section>
        )
      })}

      {PUBLICATION_GROUPS.length === 0 && (
        <div className="border-t border-rule">
          <EmptyList>
            <Bilingual
              en="Publication list is being updated. Please check back later."
              zh="待更新"
            />
          </EmptyList>
        </div>
      )}
    </>
  )
}
