import type { Metadata } from "next"
import { ProjectsPage } from "@/components/pages/projects-page"
import { buildPageMetadata } from "@/lib/site-metadata"

export const metadata: Metadata = buildPageMetadata({
  title: "Projects",
  description: "Open-source tools, scripts, and atmospheric science research workflows by Shiyang Zhou.",
  pathname: "/projects",
})

export default function ProjectsRoute() {
  return <ProjectsPage />
}
