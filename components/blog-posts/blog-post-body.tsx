import { type ComponentPropsWithoutRef, isValidElement, type ReactElement, type ReactNode } from "react"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import { CodeBlock } from "@/components/blog-posts/code-block"
import { ScrollableTable } from "@/components/blog-posts/scrollable-table"
import { rehypeBlogHeadings, type BlogHeading } from "@/lib/blog-toc"
import { getPublicImageDimensions, getPublicResponsiveSrcSet } from "@/lib/image-dimensions"
import { cn } from "@/lib/utils"

export const BLOG_POST_IMAGE_SIZES = "(max-width: 768px) calc(100vw - 54px), 690px"

function normalizeCodeBlock(content: string) {
  const lines = content.replace(/\n$/, "").split("\n")

  while (lines[0] === "") lines.shift()
  while (lines[lines.length - 1] === "") lines.pop()

  return lines.filter((line, index) => !(line === "" && lines[index - 1] === "")).join("\n")
}

function extractText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (Array.isArray(node)) return node.map(extractText).join("")
  if (isValidElement<{ children?: ReactNode }>(node)) return extractText(node.props.children)
  return ""
}

export function renderBlogPostBody(markdown: string): {
  headings: BlogHeading[]
  content: ReactNode
} {
  let imageIndex = 0
  const headings: BlogHeading[] = []

  const content = ReactMarkdown({
    children: markdown,
    remarkPlugins: [remarkGfm],
    rehypePlugins: [[rehypeBlogHeadings, headings]],
    components: {
        h1: ({ children }) => (
          <h1 className="mt-2.5 text-balance text-[1.875rem] font-semibold leading-[1.15] tracking-display text-foreground sm:text-[2.25rem]">
            {children}
          </h1>
        ),
        h2: ({ id, className, children }) => {
          const isSrOnly = typeof className === "string" && className.split(/\s+/).includes("sr-only")
          return (
            <h2
              id={id}
              className={
                isSrOnly
                  ? className
                  : cn(
                      "mt-10 scroll-mt-24 border-t border-border/75 pt-7 text-lg font-semibold leading-snug tracking-tight text-foreground",
                      className,
                    )
              }
            >
              {children}
            </h2>
          )
        },
        h3: ({ id, children }) => (
          <h3
            id={id}
            className="mt-7 scroll-mt-24 text-base font-semibold tracking-tight text-foreground"
          >
            {children}
          </h3>
        ),
        h4: ({ id, children }) => (
          <h4
            id={id}
            className="mt-5 scroll-mt-24 text-base font-medium text-foreground"
          >
            {children}
          </h4>
        ),
        h5: ({ id, children }) => (
          <h2
            id={id}
            className="mt-10 scroll-mt-24 border-t border-border/75 pt-7 text-lg font-semibold leading-snug tracking-tight text-foreground"
          >
            {children}
          </h2>
        ),
        p: ({ children }) => (
          <p className="mt-4 text-base prose-leading text-foreground/[0.82]">
            {children}
          </p>
        ),
        img: ({ src, alt }) => {
          const isLeadImage = imageIndex++ === 0
          const resolvedSrc = typeof src === "string" ? src : ""
          const dimensions = getPublicImageDimensions(resolvedSrc)
          const srcSet = getPublicResponsiveSrcSet(resolvedSrc)
          return (
            <img
              src={resolvedSrc}
              srcSet={srcSet}
              sizes={srcSet ? BLOG_POST_IMAGE_SIZES : undefined}
              width={dimensions?.width}
              height={dimensions?.height}
              fetchPriority={isLeadImage ? "high" : undefined}
              loading={isLeadImage ? undefined : "lazy"}
              decoding="async"
              alt={alt ?? ""}
              className="mt-6 h-auto w-full rounded-xl border border-border/75 bg-card object-cover p-1.5 shadow-[0_8px_24px_-14px_hsl(var(--foreground)/0.12)] dark:brightness-[0.9] dark:contrast-[1.03]"
            />
          )
        },
        ul: ({ children }) => (
          <ul className="mt-4 list-disc space-y-1.5 pl-5 text-base prose-leading text-foreground/[0.82] marker:text-muted-foreground/60">
            {children}
          </ul>
        ),
        ol: ({ children }) => (
          <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-base prose-leading text-foreground/[0.82] marker:text-muted-foreground/60">
            {children}
          </ol>
        ),
        li: ({ id, className, children }) => (
          <li id={id} className={cn("pl-1", className)}>
            {children}
          </li>
        ),
        blockquote: ({ children }) => (
          <blockquote className="mt-5 border-l-2 border-accent-ink/50 pl-4 text-base prose-leading text-muted-foreground [&>p:first-child]:mt-0">
            {children}
          </blockquote>
        ),
        hr: () => <hr className="my-8 border-border/75" />,
        table: ({ children }) => <ScrollableTable>{children}</ScrollableTable>,
        thead: ({ children }) => (
          <thead className="border-b border-border/85 text-foreground">{children}</thead>
        ),
        tbody: ({ children }) => (
          <tbody className="divide-y divide-border/70 text-foreground/[0.82]">{children}</tbody>
        ),
        th: ({ children }) => (
          <th scope="col" className="py-2.5 pr-4 font-semibold tracking-tight first:pl-0 last:pr-0">{children}</th>
        ),
        td: ({ children }) => (
          <td className="py-2.5 pr-4 align-top first:pl-0 last:pr-0">{children}</td>
        ),
        pre: ({ children }) => {
          const codeElement = isValidElement<{ className?: string; children?: ReactNode }>(children)
            ? children
            : Array.isArray(children)
              ? children.find(
                  (child): child is ReactElement<{ className?: string; children?: ReactNode }> =>
                    isValidElement(child),
                )
              : undefined

          const className = codeElement?.props.className ?? ""
          const language = /language-([^\s]+)/.exec(className)?.[1]
          const rawCode = codeElement ? extractText(codeElement.props.children) : extractText(children)

          return <CodeBlock code={normalizeCodeBlock(rawCode)} language={language} />
        },
        code: ({ children }) => (
          <code className="rounded-md border border-border/60 bg-secondary/80 px-1.5 py-0.5 font-mono text-[0.875em] text-foreground">
            {children}
          </code>
        ),
        a: ({
          href,
          title,
          id,
          className,
          "aria-describedby": ariaDescribedBy,
          "aria-label": ariaLabel,
          "data-footnote-ref": dataFootnoteRef,
          "data-footnote-backref": dataFootnoteBackref,
          children,
        }: ComponentPropsWithoutRef<"a"> & {
          "data-footnote-ref"?: boolean | string
          "data-footnote-backref"?: boolean | string
        }) => (
          <a
            href={href}
            title={title}
            id={id}
            aria-describedby={ariaDescribedBy}
            aria-label={ariaLabel}
            data-footnote-ref={dataFootnoteRef}
            data-footnote-backref={dataFootnoteBackref}
            className={cn("interactive-link focus-ring rounded-sm text-foreground", className)}
          >
            {children}
          </a>
        ),
        strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
    },
  })

  return { headings, content }
}

export function BlogPostBody({ markdown }: { markdown: string }) {
  return <>{renderBlogPostBody(markdown).content}</>
}
