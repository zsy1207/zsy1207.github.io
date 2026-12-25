import type { ReactNode } from "react"
import Link from "next/link"

interface ListEntryProps {
  href: string
  external?: boolean
  title: ReactNode
  titleAs?: "h2" | "h3"
  meta: ReactNode
  summary: ReactNode
  detail?: ReactNode
  footer?: ReactNode
  action: ReactNode
}

/** One row of a ruled list (a post or a project); the whole row is the link. */
export function ListEntry({
  href,
  external = false,
  title,
  titleAs = "h2",
  meta,
  summary,
  detail,
  footer,
  action,
}: ListEntryProps) {
  const Heading = titleAs
  const arrowClassName = external
    ? "transition-transform duration-200 motion-reduce:transition-none motion-safe:[@media(hover:hover)]:group-hover:-translate-y-0.5 motion-safe:[@media(hover:hover)]:group-hover:translate-x-0.5 motion-safe:group-focus-visible:-translate-y-0.5 motion-safe:group-focus-visible:translate-x-0.5"
    : "transition-transform duration-200 motion-reduce:transition-none motion-safe:[@media(hover:hover)]:group-hover:translate-x-1 motion-safe:group-focus-visible:translate-x-1"

  const content = (
    <>
      <Heading className="break-words text-lg font-semibold leading-snug tracking-tight text-foreground transition-colors duration-150 group-hover:text-accent-ink">
        {title}
      </Heading>
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
        {meta}
      </div>
      <p className="mt-3 max-w-[62ch] text-base prose-leading text-body-foreground">{summary}</p>
      {detail && (
        <p className="mt-2 max-w-[62ch] text-base prose-leading text-body-foreground">{detail}</p>
      )}
      <div className="mt-3.5 inline-flex items-center gap-1.5 text-sm font-medium text-body-foreground transition-colors duration-150 group-hover:text-accent-ink">
        {action}
        <span aria-hidden="true" className={arrowClassName}>
          {external ? "↗" : "→"}
        </span>
      </div>
    </>
  )
  const rowClassName =
    "-mx-3 rounded-xl px-3 py-6 transition-colors duration-200 hover:bg-secondary/50 sm:py-7"

  if (footer) {
    return (
      <li className="border-b border-rule">
        <div className={rowClassName}>
          {external ? (
            <a href={href} target="_blank" rel="noopener noreferrer" className="focus-ring group block rounded-lg">
              {content}
            </a>
          ) : (
            <Link href={href} prefetch={false} className="focus-ring group block rounded-lg">
              {content}
            </Link>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm">
            {footer}
          </div>
        </div>
      </li>
    )
  }

  const className = `focus-ring group block ${rowClassName}`

  return (
    <li className="border-b border-rule">
      {external
        ? <a href={href} target="_blank" rel="noopener noreferrer" className={className}>{content}</a>
        : <Link href={href} prefetch={false} className={className}>{content}</Link>}
    </li>
  )
}

export function EmptyList({ children }: { children: ReactNode }) {
  return (
    <p className="border-b border-rule py-14 text-center text-base text-muted-foreground">
      {children}
    </p>
  )
}
