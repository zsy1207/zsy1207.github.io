import { Download } from "lucide-react"
import { Bilingual } from "@/components/bilingual"
import { buttonVariants } from "@/components/ui/button"
import { Section } from "@/components/section"
import { PageHeader } from "@/components/page-header"
import { RESUME_COPY, type LocalizedText } from "@/content/academic"
import { getSocialLinkLabel, SOCIAL_LINKS } from "@/content/home"

export function ResumePage() {
  return (
    <>
      <PageHeader
        title={
          <>
            <span className="print:hidden">
              <Bilingual en={RESUME_COPY.title.en} zh={RESUME_COPY.title.zh} />
            </span>
            <span className="hidden print:inline">
              <Bilingual en="Shiyang (Zephyr) Zhou" zh="周世扬" />
            </span>
          </>
        }
        className="print:mb-0"
        titleClassName="print:text-[1.75rem]"
      >
        <a
          href="/周世扬_复旦大学_简历.pdf"
          download
          className={buttonVariants({ size: "compact", className: "group gap-2 print:hidden" })}
        >
          <Download
            className="h-4 w-4 transition-transform duration-150 motion-safe:group-hover:translate-y-0.5"
            aria-hidden="true"
          />
          <Bilingual en={RESUME_COPY.download.en} zh={RESUME_COPY.download.zh} />
        </a>
      </PageHeader>

      <div
        data-testid="resume-print-header"
        className="hidden pb-6 print:block"
      >
        <p className="mt-1 text-sm text-body-foreground">
          <Bilingual
            en={`${RESUME_COPY.fudanInstitution.en} · ${RESUME_COPY.fudanDegree.en} (${RESUME_COPY.fudanLocation.en})`}
            zh={`${RESUME_COPY.fudanInstitution.zh} · ${RESUME_COPY.fudanDegree.zh} (${RESUME_COPY.fudanLocation.zh})`}
          />
        </p>
        <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {SOCIAL_LINKS.map((link) => {
            const displayValue = link.href.replace(/^mailto:/, "")
            return (
              <li key={link.icon} className="break-all">
                <span className="font-medium text-body-foreground">
                  <Bilingual
                    en={`${getSocialLinkLabel(link, "en")}: `}
                    zh={`${getSocialLinkLabel(link, "zh")}：`}
                  />
                </span>
                <a href={link.href} className="text-muted-foreground no-underline">
                  {displayValue}
                </a>
              </li>
            )
          })}
        </ul>
      </div>

      <div>
        <Section label={<Bilingual en={RESUME_COPY.educationTitle.en} zh={RESUME_COPY.educationTitle.zh} />} className="space-y-7">
          {EDUCATION.map((entry) => <ResumeEntry key={entry.title.en} entry={entry} />)}
        </Section>

        <Section label={<Bilingual en={RESUME_COPY.researchTitle.en} zh={RESUME_COPY.researchTitle.zh} />} className="space-y-7">
          {RESEARCH.map((entry) => <ResumeEntry key={entry.title.en} entry={entry} />)}
        </Section>

        <Section label={<Bilingual en={RESUME_COPY.honorsTitle.en} zh={RESUME_COPY.honorsTitle.zh} />}>
          <ul className="-my-2.5 divide-y divide-rule-subtle">
            {HONORS.map((honor) => (
              <li
                key={honor.title.en}
                className={`break-inside-avoid py-2.5 text-base ${ROW}`}
              >
                <h3 className="font-medium leading-normal text-foreground">
                  <Bilingual en={honor.title.en} zh={honor.title.zh} />
                </h3>
                {honor.distinction && (
                  <p className={ASIDE}>
                    <Bilingual en={honor.distinction.en} zh={honor.distinction.zh} />
                  </p>
                )}
              </li>
            ))}
          </ul>
        </Section>

        <Section label={<Bilingual en={RESUME_COPY.skillsTitle.en} zh={RESUME_COPY.skillsTitle.zh} />}>
          <dl className="divide-y divide-rule-subtle">
            {SKILLS.map((skill) => (
              <div
                key={skill.label.en}
                className="grid break-inside-avoid items-baseline gap-x-6 gap-y-1 py-2.5 text-base first:pt-0 last:pb-0 sm:grid-cols-[8.5rem_minmax(0,1fr)]"
              >
                {/* The copy ends each label with a colon; the column layout makes it redundant. */}
                <dt className="text-sm font-medium leading-[1.7] text-muted-foreground">
                  <Bilingual
                    en={skill.label.en.replace(/[:：]\s*$/, "")}
                    zh={skill.label.zh.replace(/[:：]\s*$/, "")}
                  />
                </dt>
                <dd className="text-base prose-leading text-body-foreground">
                  {typeof skill.value === "string"
                    ? skill.value
                    : <Bilingual en={skill.value.en} zh={skill.value.zh} />}
                </dd>
              </div>
            ))}
          </dl>
        </Section>
      </div>
    </>
  )
}

function ResumeEntry({ entry }: { entry: ResumeEntryData }) {
  return (
    <div className="break-inside-avoid">
      <div className={ROW}>
        <h3 className="text-base font-semibold leading-snug text-foreground">
          <Bilingual en={entry.title.en} zh={entry.title.zh} />
        </h3>
        <p className={ASIDE}>
          <Bilingual en={entry.period.en} zh={entry.period.zh} />
        </p>
      </div>
      {entry.subtitle && (
        <div className={`mt-1 ${ROW}`}>
          <p className="text-base leading-snug text-body-foreground">
            <Bilingual en={entry.subtitle.en} zh={entry.subtitle.zh} />
          </p>
          {entry.location && (
            <p className={ASIDE}>
              <Bilingual en={entry.location.en} zh={entry.location.zh} />
            </p>
          )}
        </div>
      )}
      {entry.details.length === 1 ? (
        <p className="mt-2.5 max-w-[62ch] text-base prose-leading text-body-foreground">
          <Bilingual en={entry.details[0].en} zh={entry.details[0].zh} />
        </p>
      ) : entry.details.length > 1 ? (
        <ul className="mt-2.5 list-disc space-y-1.5 pl-[1.15rem] text-base prose-leading text-body-foreground marker:text-muted-foreground/50">
          {entry.details.map((detail) => (
            <li key={detail.en} className="pl-0.5">
              <Bilingual en={detail.en} zh={detail.zh} />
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
