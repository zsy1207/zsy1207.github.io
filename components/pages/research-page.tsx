"use client"

import { Bilingual } from "@/components/bilingual"
import { Section } from "@/components/section"
import { PageHeader } from "@/components/page-header"

export function ResearchPage() {
  return (
    <>
      <PageHeader title={<Bilingual en="Research" zh="研究" />} />

      <Section label={<Bilingual en="Status" zh="状态" />}>
        <p className="text-base prose-leading text-muted-foreground">
          <Bilingual en="To be updated." zh="待更新" />
        </p>
      </Section>
    </>
  )
}
