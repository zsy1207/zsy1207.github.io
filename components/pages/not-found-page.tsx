"use client"

import { useEffect, useState } from "react"
import { ArrowLeft, Home } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Bilingual } from "@/components/bilingual"
import { buttonVariants } from "@/components/ui/button"

export function isBlogNotFoundPath(pathname: string | null | undefined) {
  return pathname?.startsWith("/blogs/") ?? false
}

export function NotFoundPage() {
  const pathname = usePathname()
  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    setHydrated(true)
  }, [])

  const isBlogRoute = hydrated && isBlogNotFoundPath(pathname)

  return (
    <div className="flex min-h-[calc(100dvh-15rem)] flex-col items-center justify-center py-8 text-center">
      <p
        aria-hidden="true"
        className="select-none text-5xl font-semibold tabular-nums tracking-display text-muted-foreground"
      >
        404
      </p>
      <h1 className="mt-4 text-balance text-[1.875rem] font-semibold leading-display tracking-display text-foreground sm:text-[2.25rem]">
        <Bilingual en="Page not found" zh="页面不存在" />
      </h1>
      <p className="mt-3 max-w-[30rem] text-base prose-leading text-muted-foreground">
        <Bilingual
          en="The page you are looking for does not exist or has moved."
          zh="你访问的页面不存在，或已被移动。"
        />
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        {isBlogRoute && (
          <Link
            href="/blogs"
            prefetch={false}
            className={buttonVariants({ size: "compactWide", className: "group gap-2" })}
          >
            <ArrowLeft
              className="h-4 w-4 transition-transform duration-150 motion-reduce:transition-none motion-safe:group-hover:-translate-x-0.5"
              aria-hidden="true"
            />
            <Bilingual en="Back to all posts" zh="返回所有文章" />
          </Link>
        )}
        <Link
          href="/"
          prefetch={false}
          className={buttonVariants({ size: "compactWide", className: "group gap-2" })}
        >
          {isBlogRoute ? (
            <Home
              className="h-4 w-4 transition-transform duration-150 motion-reduce:transition-none motion-safe:group-hover:-translate-x-0.5"
              aria-hidden="true"
            />
          ) : (
            <ArrowLeft
              className="h-4 w-4 transition-transform duration-150 motion-reduce:transition-none motion-safe:group-hover:-translate-x-0.5"
              aria-hidden="true"
            />
          )}
          <Bilingual en="Back to home" zh="返回首页" />
        </Link>
      </div>
    </div>
  )
}
