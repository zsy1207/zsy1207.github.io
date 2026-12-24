"use client"

import Link from "next/link"
import { PageHeader } from "@/components/page-header"
import { Section } from "@/components/section"
import { useLanguage } from "@/context/language-context"

export function ResearchPage() {
  const { language } = useLanguage()

  return (
    <>
      <PageHeader title={language === "en" ? "Research" : "研究"} />

      <Section label={language === "en" ? "Overview" : "页面"} className="space-y-4">
        <p className="max-w-[62ch] text-base prose-leading text-foreground/85">
          {language === "en"
            ? "Research projects and experience are now listed in the Research section of my resume."
            : "科研项目与经历现已整理在简历页面的科研经历部分。"}
        </p>
        <p className="flex flex-wrap items-center gap-x-6 gap-y-2 text-base">
          <Link
            href="/resume#research"
            prefetch={false}
            className="interactive-link focus-ring rounded-sm font-medium text-foreground"
          >
            {language === "en" ? "View research on Resume" : "查看简历中的科研经历"}
          </Link>
          <Link
            href="/publications"
            prefetch={false}
            className="interactive-link focus-ring rounded-sm text-foreground/85"
          >
            {language === "en" ? "View publications" : "查看出版物"}
          </Link>
        </p>
      </Section>
    </>
  )
}
