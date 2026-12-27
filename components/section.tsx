import type { ReactNode } from "react"

/** A ruled page section: stacked heading on mobile, quiet left-rail label at md+. */
export function Section({ label, className, children }: { label: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className="grid gap-x-8 gap-y-5 border-t border-rule py-8 sm:py-9 md:grid-cols-[10rem_minmax(0,1fr)]">
      <h2 className="text-lg font-semibold leading-snug tracking-tight text-foreground md:sticky md:top-24 md:self-start md:text-sm md:font-medium md:leading-[1.7] md:tracking-normal md:text-muted-foreground print:static break-after-avoid">{label}</h2>
      <div className={className}>{children}</div>
    </section>
  )
}
