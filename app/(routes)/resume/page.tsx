import type { Metadata } from "next"
import { ResumePage } from "@/components/pages/resume-page"
import { buildPageMetadata } from "@/lib/site-metadata"

export const metadata: Metadata = buildPageMetadata({
  title: "Resume",
  description: "Curriculum vitae of Shiyang Zhou: education, research experience, honors, and technical skills.",
  pathname: "/resume",
})

export default function ResumePageRoute() {
  return <ResumePage />
}
