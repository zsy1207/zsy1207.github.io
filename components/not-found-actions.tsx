"use client"

import { useEffect, useState, type ReactNode } from "react"
import { usePathname } from "next/navigation"

export function isBlogNotFoundPath(pathname: string | null | undefined) {
  return pathname?.startsWith("/blogs/") ?? false
}

interface NotFoundActionsProps {
  blogLink: ReactNode
  homeLink: ReactNode
  blogHomeLink: ReactNode
}

export function NotFoundActions({
  blogLink,
  homeLink,
  blogHomeLink,
}: NotFoundActionsProps) {
  const pathname = usePathname()
  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    setHydrated(true)
  }, [])

  const isBlogRoute = hydrated && isBlogNotFoundPath(pathname)

  return (
    <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
      {isBlogRoute ? (
        <>
          {blogLink}
          {blogHomeLink}
        </>
      ) : (
        homeLink
      )}
    </div>
  )
}
