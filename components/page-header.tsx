import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

interface PageHeaderProps {
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
  className?: string
  titleClassName?: string
}

export function PageHeader({ title, description, children, className, titleClassName }: PageHeaderProps) {
  return (
    <div className={cn("mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-4", className)}>
      <div className="min-w-0">
        <h1 className={cn("text-[1.875rem] font-semibold leading-display tracking-display text-foreground sm:text-[2.25rem]", titleClassName)}>
          {title}
        </h1>
        {description && <p className="mt-2 max-w-[42rem] text-base prose-leading text-muted-foreground">{description}</p>}
      </div>
      {children}
    </div>
  )
}
