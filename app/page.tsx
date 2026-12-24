import type { Metadata } from "next"
import { HomePage } from "@/components/pages/home-page"
import { SITE_DESCRIPTION, buildPageMetadata } from "@/lib/site-metadata"

export const metadata: Metadata = buildPageMetadata({
  description: SITE_DESCRIPTION,
  pathname: "/",
})

export default function HomeRoute() {
  return <HomePage />
}
