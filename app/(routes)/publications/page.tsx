import type { Metadata } from "next"
import { PublicationsPage } from "@/components/pages/publications-page"
import { buildPageMetadata } from "@/lib/site-metadata"

export const metadata: Metadata = buildPageMetadata({
  title: "Publications",
  description: "Academic publications by Shiyang Zhou on climate dynamics, monsoons, and vegetation–climate interactions.",
  pathname: "/publications",
})

export default function PublicationsPageRoute() {
  return <PublicationsPage />
}
