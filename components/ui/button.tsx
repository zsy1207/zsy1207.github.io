import { cn } from "@/lib/utils"

const OUTLINE_LINK_BASE =
  "focus-ring inline-flex items-center justify-center whitespace-nowrap rounded-lg border border-control-border bg-card text-sm font-medium text-foreground shadow-control-outline transition-[background-color,border-color,box-shadow,color] duration-150 ease-out hover:border-foreground/60 hover:bg-secondary/70 active:bg-secondary disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11"

const BUTTON_SIZES = {
  compact: "h-9 px-3.5",
  compactWide: "h-9 px-4",
} as const

export type ButtonSize = keyof typeof BUTTON_SIZES

export interface ButtonVariantsOptions {
  size?: ButtonSize
  className?: string
}

export function buttonVariants({
  size = "compact",
  className,
}: ButtonVariantsOptions = {}) {
  return cn(OUTLINE_LINK_BASE, BUTTON_SIZES[size], className)
}
