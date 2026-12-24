import type { Metadata } from "next"
import { ResearchPage } from "@/components/pages/research-page"

export const metadata: Metadata = {
  title: "Research",
  description: "Research projects and experience of Shiyang Zhou are documented on the Resume page.",
  alternates: {
    canonical: "/resume",
  },
  robots: {
    index: false,
    follow: true,
  },
}

export default function ResearchPageRoute() {
  return <ResearchPage />
}
