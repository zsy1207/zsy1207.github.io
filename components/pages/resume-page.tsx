"use client"

import Link from "next/link"
import { ArrowRight, Download } from "lucide-react"
import { useLanguage } from "@/context/language-context"
import { ContentLanguageBoundary } from "@/components/content-language-boundary"
import { Button } from "@/components/ui/button"
import { Section } from "@/components/section"
import { PageHeader } from "@/components/page-header"
import { RESUME_COPY, type LocalizedText } from "@/content/academic"
import { PUBLICATION_GROUPS } from "@/content/publications"
import { SOCIAL_LINKS } from "@/content/home"
import type { Language } from "@/content/types"

const SELECTED_PUBLICATIONS = PUBLICATION_GROUPS.find((group) => group.year === "2026")?.publications ?? []

export function ResumePage() {
  const { language } = useLanguage()

  return (
    <>
      <div
        data-testid="resume-print-header"
        className="mb-6 hidden border-b border-border pb-4 print:block"
      >
        <p className="text-2xl font-semibold tracking-display text-foreground">
          {language === "en" ? "Shiyang (Zephyr) Zhou" : "周世扬"}
        </p>
        <p className="mt-1 text-sm text-foreground/85">
          {RESUME_COPY.fudanInstitution[language]} · {RESUME_COPY.fudanDegree[language]} ({RESUME_COPY.fudanLocation[language]})
        </p>
        <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {SOCIAL_LINKS.map((link) => {
            const displayValue = link.href.replace(/^mailto:/, "")
            return (
              <li key={link.name} className="break-all">
                <span className="font-medium text-foreground/80">{link.name}: </span>
                <a href={link.href} className="text-muted-foreground no-underline">
                  {displayValue}
                </a>
              </li>
            )
          })}
        </ul>
      </div>

      <PageHeader title={RESUME_COPY.title[language]}>
        <Button
          asChild
          variant="outline"
          size="compact"
          radius="lg"
          className="group gap-2 print:hidden"
        >
          <a href="/周世扬_复旦大学_简历.pdf" download>
            <Download
              className="h-4 w-4 transition-transform duration-150 motion-safe:group-hover:translate-y-0.5"
              aria-hidden="true"
            />
            {RESUME_COPY.download[language]}
          </a>
        </Button>
      </PageHeader>

      <div>
        <Section label={RESUME_COPY.educationTitle[language]} className="space-y-7">
          {EDUCATION.map((entry) => <ResumeEntry key={entry.title.en} entry={entry} language={language} />)}
        </Section>

        <Section label={RESUME_COPY.researchTitle[language]} className="space-y-7">
          {RESEARCH.map((entry) => <ResumeEntry key={entry.title.en} entry={entry} language={language} />)}
        </Section>

        <Section label={RESUME_COPY.publicationsTitle[language]}>
          <ol className="-my-3 divide-y divide-border/60">
            {SELECTED_PUBLICATIONS.map((pub, index) => {
              const doiUrl = "doiUrl" in pub && typeof pub.doiUrl === "string" ? pub.doiUrl : undefined
              return (
                <li
                  key={index}
                  className="-mx-2.5 grid break-inside-avoid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-1 rounded-md px-2.5 py-3 text-base prose-leading text-foreground/[0.82] transition-colors duration-150 [overflow-wrap:anywhere] [@media(hover:hover)]:hover:bg-secondary/55 [&_strong]:font-semibold [&_strong]:text-foreground"
                >
                  <span
                    aria-hidden="true"
                    className="pt-[0.15rem] text-sm font-medium tabular-nums text-muted-foreground"
                  >
                    [{index + 1}]
                  </span>
                  <ContentLanguageBoundary as="span" contentLanguage={pub.language}>
                    {pub.citation}
                    {doiUrl && (
                      <>
                        {" "}
                        <a
                          href={doiUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="interactive-link focus-ring rounded-sm"
                        >
                          {doiUrl}
                        </a>
                      </>
                    )}
                  </ContentLanguageBoundary>
                </li>
              )
            })}
          </ol>
          <div className="mt-5 print:hidden">
            <Button asChild variant="link" size="compact" radius="md" className="group h-auto gap-1.5 px-0 py-1">
              <Link href="/publications" prefetch={false}>
                {RESUME_COPY.viewAllPublications[language]}
                <ArrowRight
                  className="h-3.5 w-3.5 transition-transform duration-150 motion-safe:group-hover:translate-x-0.5"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              </Link>
            </Button>
          </div>
        </Section>

        <Section label={RESUME_COPY.honorsTitle[language]}>
          <ul className="-my-2.5 divide-y divide-border/60">
            {HONORS.map((honor) => (
              <li
                key={honor.title.en}
                className={`-mx-2.5 break-inside-avoid rounded-md px-2.5 py-2.5 text-base transition-colors duration-150 [@media(hover:hover)]:hover:bg-secondary/55 ${ROW}`}
              >
                <h3 className="leading-normal text-foreground/[0.92]">{honor.title[language]}</h3>
                {honor.distinction && (
                  <p className="shrink-0 text-sm font-medium text-muted-foreground sm:text-right">
                    {honor.distinction[language]}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </Section>

        <Section label={RESUME_COPY.skillsTitle[language]}>
          <dl className="divide-y divide-border/60">
            {SKILLS.map((skill) => (
              <div
                key={skill.label.en}
                className="grid break-inside-avoid gap-x-6 gap-y-1 py-2.5 text-base first:pt-0 last:pb-0 sm:grid-cols-[8.5rem_minmax(0,1fr)]"
              >
                {/* The copy ends each label with a colon; the column layout makes it redundant. */}
                <dt className="text-sm font-medium leading-[1.7] text-muted-foreground">
                  {skill.label[language].replace(/[:：]\s*$/, "")}
                </dt>
                <dd className="text-base prose-leading text-foreground/[0.88]">
                  {typeof skill.value === "string" ? skill.value : skill.value[language]}
                </dd>
              </div>
            ))}
          </dl>
        </Section>
      </div>
    </>
  )
}

function ResumeEntry({ entry, language }: { entry: ResumeEntryData; language: Language }) {
  return (
    <div className="break-inside-avoid">
      <div className={ROW}>
        <h3 className="text-base font-semibold leading-snug text-foreground">{entry.title[language]}</h3>
        <p className={ASIDE}>{entry.period[language]}</p>
      </div>
      {entry.subtitle && (
        <div className={`mt-1 ${ROW}`}>
          <p className="text-base leading-snug text-foreground/80">{entry.subtitle[language]}</p>
          {entry.location && <p className={ASIDE}>{entry.location[language]}</p>}
        </div>
      )}
      {entry.details.length === 1 ? (
        <p className="mt-2.5 max-w-[62ch] text-base prose-leading text-foreground/75">
          {entry.details[0][language]}
        </p>
      ) : entry.details.length > 1 ? (
        <ul className="mt-2.5 list-disc space-y-1.5 pl-[1.15rem] text-base prose-leading text-foreground/75 marker:text-muted-foreground/50">
          {entry.details.map((detail) => (
            <li key={detail.en} className="pl-0.5">
              {detail[language]}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

// Title on the left, date or distinction on the right; stacked on small screens.
const ROW = "grid items-baseline gap-x-8 gap-y-0.5 sm:grid-cols-[minmax(0,1fr)_auto]"
const ASIDE = "shrink-0 text-sm tabular-nums text-muted-foreground sm:text-right"

interface ResumeEntryData {
  title: LocalizedText
  period: LocalizedText
  subtitle?: LocalizedText
  location?: LocalizedText
  details: LocalizedText[]
}

const EDUCATION: ResumeEntryData[] = [
  {
    title: RESUME_COPY.fudanInstitution,
    period: RESUME_COPY.fudanPeriod,
    subtitle: RESUME_COPY.fudanDegree,
    location: RESUME_COPY.fudanLocation,
    details: [RESUME_COPY.fudanAdvisor, RESUME_COPY.fudanResearchDirection, RESUME_COPY.fudanGpa],
  },
  {
    title: RESUME_COPY.nuistInstitution,
    period: RESUME_COPY.nuistPeriod,
    subtitle: RESUME_COPY.nuistDegree,
    location: RESUME_COPY.nuistLocation,
    details: [RESUME_COPY.nuistGpa, RESUME_COPY.nuistCourses],
  },
]

const RESEARCH: ResumeEntryData[] = [
  {
    title: RESUME_COPY.pacificTitle,
    period: RESUME_COPY.pacificPeriod,
    details: [RESUME_COPY.pacificDescription],
  },
  {
    title: RESUME_COPY.greeningTitle,
    period: RESUME_COPY.greeningPeriod,
    details: [RESUME_COPY.greeningDescription],
  },
]

const HONORS: { title: LocalizedText; distinction?: LocalizedText }[] = [
  { title: RESUME_COPY.icmTitle, distinction: RESUME_COPY.icmDistinction },
  { title: RESUME_COPY.changwangTitle, distinction: RESUME_COPY.changwangDistinction },
  { title: RESUME_COPY.modelingTitle, distinction: RESUME_COPY.modelingDistinction },
  { title: RESUME_COPY.iscatTitle, distinction: RESUME_COPY.iscatDistinction },
  { title: RESUME_COPY.knowledgeTitle, distinction: RESUME_COPY.knowledgeDistinction },
  { title: RESUME_COPY.internetTitle, distinction: RESUME_COPY.internetDistinction },
  { title: RESUME_COPY.innovationTitle },
  { title: RESUME_COPY.nuistHonors },
  { title: RESUME_COPY.graduateTitle },
  { title: RESUME_COPY.meteorologyTitle },
]

const SKILLS: { label: LocalizedText; value: LocalizedText | string }[] = [
  { label: RESUME_COPY.programmingLabel, value: "Python, NCL, MATLAB, Fortran" },
  { label: RESUME_COPY.modelsLabel, value: "CESM, WRF, CAMS-CSM, NeuralGCM" },
  { label: RESUME_COPY.certificatesLabel, value: RESUME_COPY.certificates },
  { label: RESUME_COPY.softwareLabel, value: "MICAPS, PUP, ChatGPT, Cursor, Obsidian, Zotero, Office, Photoshop, CapCut" },
  { label: RESUME_COPY.hobbiesLabel, value: RESUME_COPY.hobbies },
]
