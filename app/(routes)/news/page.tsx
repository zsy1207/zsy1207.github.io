import type { Metadata } from "next"
import { NewsPage } from "@/components/pages/news-page"
import { buildPageMetadata } from "@/lib/site-metadata"

export const metadata: Metadata = buildPageMetadata({
  title: "Timeline",
  description: "Academic and personal milestones of Shiyang Zhou.",
  pathname: "/news",
})

export default function NewsPageRoute() {
  return <NewsPage />
}
