import type { Metadata } from "next"
import { getPublicImageDimensions } from "./image-dimensions"
import { DEFAULT_SITE_URL, resolveSiteUrl } from "./site-url.cjs"

export { DEFAULT_SITE_URL, resolveSiteUrl }
export const SITE_URL = resolveSiteUrl()
export const SITE_NAME = "Shiyang (Zephyr) Zhou"
export const SITE_DESCRIPTION =
  "M.Sc. student in Meteorology at Fudan University; ocean-ice-atmosphere interactions, climate dynamics, monsoons, and extreme weather research."

export const DEFAULT_SOCIAL_IMAGE = {
  url: "/og-image.jpg",
  width: 1200,
  height: 630,
  alt: "Shiyang (Zephyr) Zhou — M.Sc. Student in Meteorology at Fudan University",
} as const

export const STATIC_ROUTES = [
  "/",
  "/resume",
  "/publications",
  "/blogs",
  "/projects",
  "/news",
] as const

export interface SocialImageSpec {
  url: string
  width?: number
  height?: number
  alt: string
}

export function resolveSocialImage(imagePath: string | undefined, alt: string): SocialImageSpec {
  if (!imagePath) {
    return { ...DEFAULT_SOCIAL_IMAGE }
  }
  const dimensions = getPublicImageDimensions(imagePath)
  if (dimensions) {
    return {
      url: imagePath,
      width: dimensions.width,
      height: dimensions.height,
      alt,
    }
  }
  return { url: imagePath, alt }
}

interface PageMetadataOptions {
  title?: string
  description: string
  pathname: string
  socialImage?: string
  socialImageAlt?: string
}

export function buildPageMetadata({
  title,
  description,
  pathname,
  socialImage,
  socialImageAlt,
}: PageMetadataOptions): Metadata {
  const socialTitle = title ? `${title} · ${SITE_NAME}` : SITE_NAME
  const image = resolveSocialImage(socialImage, socialImageAlt ?? socialTitle)

  return {
    ...(title ? { title } : {}),
    description,
    alternates: {
      canonical: pathname,
    },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title: socialTitle,
      description,
      url: pathname,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: socialTitle,
      description,
      images: [image],
    },
  }
}
