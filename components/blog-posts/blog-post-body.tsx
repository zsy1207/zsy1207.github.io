import { type ComponentPropsWithoutRef, isValidElement, type ReactElement, type ReactNode } from "react"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import { BlogImageLightbox } from "@/components/blog-posts/blog-image-lightbox"
import { CodeBlock } from "@/components/blog-posts/code-block"
import { HeadingAnchorLink } from "@/components/blog-posts/heading-anchor-link"
import { ScrollableTable } from "@/components/blog-posts/scrollable-table"
import type { BlogLeadImageLoading } from "@/content/blog-posts/types"
import { rehypeBlogHeadings, type BlogHeading } from "@/lib/blog-toc"
import { getPublicImageDimensions, getPublicResponsiveSrcSet } from "@/lib/image-dimensions"
import { renderHighlightedCode } from "@/lib/syntax-highlight"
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

function isExternalHttpUrl(href?: string): boolean {
  if (!href) return false
  try {
    const parsed = new URL(href)
    return parsed.protocol === "http:" || parsed.protocol === "https:"
  } catch {
    return false
  }
}

export interface RenderBlogPostBodyOptions {
  leadImageLoading?: BlogLeadImageLoading
}

function resolveImageLoadingPolicy(
  isFirstImage: boolean,
  leadImageLoading: BlogLeadImageLoading,
): { loading: "eager" | "lazy"; fetchPriority?: "high" } {
  if (!isFirstImage || leadImageLoading === "lazy") {
    return { loading: "lazy" }
  }
  if (leadImageLoading === "priority") {
    return { loading: "eager", fetchPriority: "high" }
  }
  return { loading: "eager" }
}

export function renderBlogPostBody(
  markdown: string,
  options?: RenderBlogPostBodyOptions,
): {
  headings: BlogHeading[]
  content: ReactNode
} {
  const leadImageLoading: BlogLeadImageLoading = options?.leadImageLoading ?? "lazy"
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
          if (isSrOnly) {
            return (
              <h2 id={id} className={className}>
                {children}
              </h2>
            )
          }

          const headingText = extractText(children).trim()

          return (
            <div className="group relative">
              {id && (
                <HeadingAnchorLink
                  id={id}
                  headingText={headingText}
                  className="absolute right-0 top-7 md:-left-7 md:right-auto"
                />
              )}
              <h2
                id={id}
                className={cn(
                  "mt-10 scroll-mt-24 border-t border-rule pr-8 pt-7 text-lg font-semibold leading-snug tracking-tight text-foreground md:pr-0",
                  className,
                )}
              >
                {children}
              </h2>
            </div>
          )
        },
        h3: ({ id, className, children }) => {
          const headingText = extractText(children).trim()

          return (
            <div className="group relative">
              {id && (
                <HeadingAnchorLink
                  id={id}
                  headingText={headingText}
                  className="absolute right-0 top-0 md:-left-7 md:right-auto"
                />
              )}
              <h3
                id={id}
                className={cn(
                  "mt-7 scroll-mt-24 pr-8 text-base font-semibold tracking-tight text-foreground md:pr-0",
                  className,
                )}
              >
                {children}
              </h3>
            </div>
          )
        },
        h4: ({ id, className, children }) => (
          <h4 id={id} className={cn("mt-5 scroll-mt-24 text-base font-medium text-foreground", className)}>
            {children}
          </h4>
        ),
        h5: ({ id, className, children }) => {
          const headingText = extractText(children).trim()

          return (
            <div className="group relative">
              {id && (
                <HeadingAnchorLink
                  id={id}
                  headingText={headingText}
                  className="absolute right-0 top-7 md:-left-7 md:right-auto"
                />
              )}
              <h2
                id={id}
                className={cn(
                  "mt-10 scroll-mt-24 border-t border-rule pr-8 pt-7 text-lg font-semibold leading-snug tracking-tight text-foreground md:pr-0",
                  className,
                )}
              >
                {children}
              </h2>
            </div>
          )
        },
        p: ({ node, children }) => {
          const onlyChild = node?.children?.length === 1 ? node.children[0] : undefined
          if (onlyChild && onlyChild.type === "element" && onlyChild.tagName === "img") {
            const props = onlyChild.properties ?? {}
            const resolvedSrc = typeof props.src === "string" ? props.src : ""
            const alt = typeof props.alt === "string" ? props.alt : ""
            const isFirstImage = imageIndex++ === 0
            const { loading, fetchPriority } = resolveImageLoadingPolicy(isFirstImage, leadImageLoading)
            const dimensions = getPublicImageDimensions(resolvedSrc)
            const srcSet = getPublicResponsiveSrcSet(resolvedSrc)
            return (
              <BlogImageLightbox
                src={resolvedSrc}
                srcSet={srcSet}
                sizes={srcSet ? BLOG_POST_IMAGE_SIZES : undefined}
                width={dimensions?.width}
                height={dimensions?.height}
                loading={loading}
                fetchPriority={fetchPriority}
                alt={alt}
              />
            )
          }
          return (
            <p className="mt-4 text-base prose-leading text-body-foreground">
              {children}
            </p>
          )
        },
        img: ({ src, alt }) => {
          const isFirstImage = imageIndex++ === 0
          const { loading, fetchPriority } = resolveImageLoadingPolicy(isFirstImage, leadImageLoading)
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
              fetchPriority={fetchPriority}
              loading={loading === "lazy" ? "lazy" : undefined}
              decoding="async"
              alt={alt ?? ""}
              className="inline-block h-auto max-w-full rounded-lg border border-rule-strong bg-card dark:brightness-[0.9] dark:contrast-[1.03]"
              style={{ verticalAlign: "middle" }}
            />
          )
        },
        ul: ({ children }) => (
          <ul className="mt-4 list-disc space-y-1.5 pl-5 text-base prose-leading text-body-foreground marker:text-muted-foreground/60">
            {children}
          </ul>
        ),
        ol: ({ children }) => (
          <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-base prose-leading text-body-foreground marker:text-muted-foreground/60">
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
        hr: () => <hr className="my-8 border-rule" />,
        table: ({ children }) => <ScrollableTable>{children}</ScrollableTable>,
        thead: ({ children }) => (
          <thead className="border-b border-rule-strong text-foreground">{children}</thead>
        ),
        tbody: ({ children }) => (
          <tbody className="divide-y divide-rule-subtle text-body-foreground">{children}</tbody>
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
          const normalizedCode = normalizeCodeBlock(rawCode)
          const highlighted = renderHighlightedCode(normalizedCode, language)

          return (
            <CodeBlock language={language}>
              {highlighted}
            </CodeBlock>
          )
        },
        code: ({ children }) => (
          <code className="rounded-md border border-rule-subtle bg-secondary/80 px-1.5 py-0.5 font-mono text-[0.875em] text-foreground">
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
        }) => {
          const external = isExternalHttpUrl(href)
          return (
            <a
              href={href}
              title={title}
              id={id}
              target={external ? "_blank" : undefined}
              rel={external ? "noopener noreferrer" : undefined}
              aria-describedby={ariaDescribedBy}
              aria-label={ariaLabel}
              data-footnote-ref={dataFootnoteRef}
              data-footnote-backref={dataFootnoteBackref}
              className={cn("interactive-link focus-ring rounded-sm text-foreground", className)}
            >
              {children}
            </a>
          )
        },
        strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
    },
  })

  return { headings, content }
}

export function BlogPostBody({
  markdown,
  leadImageLoading = "lazy",
}: {
  markdown: string
  leadImageLoading?: BlogLeadImageLoading
}) {
  return <>{renderBlogPostBody(markdown, { leadImageLoading }).content}</>
}
