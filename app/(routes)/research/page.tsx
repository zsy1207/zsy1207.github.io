import type { Metadata } from "next"
import { ResearchPage } from "@/components/pages/research-page"
import { buildPageMetadata } from "@/lib/site-metadata"

export const metadata: Metadata = buildPageMetadata({
  title: "Research",
  description: "Research on ocean–ice–atmosphere interactions, climate dynamics, monsoons, and extreme weather.",
  pathname: "/research",
})

export default function ResearchPageRoute() {
  return <ResearchPage />
}
