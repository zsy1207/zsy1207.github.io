"use client"

import { AlertCircle, Home, RotateCcw } from "lucide-react"
import Link from "next/link"
import { Bilingual } from "@/components/bilingual"
import { buttonVariants } from "@/components/ui/button"

interface RouteErrorProps {
  error: Error & { digest?: string }
  reset: () => void
}

export default function RouteError({ reset }: RouteErrorProps) {
  return (
    <div className="flex min-h-[calc(100dvh-15rem)] flex-col items-center justify-center py-8 text-center">
      <AlertCircle
        aria-hidden="true"
        className="h-12 w-12 text-muted-foreground"
        strokeWidth={1.5}
      />
      <h1 className="mt-4 text-balance text-[1.875rem] font-semibold leading-display tracking-display text-foreground sm:text-[2.25rem]">
        <Bilingual en="Something went wrong" zh="页面出现了一些问题" />
      </h1>
      <p className="mt-3 max-w-[30rem] text-base prose-leading text-muted-foreground">
        <Bilingual
          en="An unexpected error occurred while loading this page. Please try again or return home."
          zh="加载此页面时发生了意外错误，请重试或返回首页。"
        />
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className={buttonVariants({ size: "compactWide", className: "group gap-2" })}
        >
          <RotateCcw
            className="h-4 w-4 transition-transform duration-150 motion-reduce:transition-none motion-safe:group-hover:-rotate-45"
            aria-hidden="true"
          />
          <Bilingual en="Try again" zh="重试" />
        </button>
        <Link
          href="/"
          prefetch={false}
          className={buttonVariants({ size: "compactWide", className: "group gap-2" })}
        >
          <Home
            className="h-4 w-4 transition-transform duration-150 motion-reduce:transition-none motion-safe:group-hover:-translate-x-0.5"
            aria-hidden="true"
          />
          <Bilingual en="Back to home" zh="返回首页" />
        </Link>
      </div>
    </div>
  )
}
