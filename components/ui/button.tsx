import { cn } from "@/lib/utils"

const BUTTON_BASE =
  "focus-ring inline-flex items-center justify-center whitespace-nowrap rounded-lg border text-sm font-medium transition-[background-color,border-color,box-shadow,color] duration-150 ease-out disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11"

const BUTTON_VARIANTS = {
  outline:
    "border-control-border bg-card text-foreground shadow-control-outline hover:border-foreground/60 hover:bg-secondary/70 active:bg-secondary",
  primary:
    "border-primary bg-primary text-primary-foreground shadow-control hover:bg-primary/90 active:bg-primary/80",
} as const

const BUTTON_SIZES = {
  compact: "h-9 px-3.5",
  compactWide: "h-9 px-4",
} as const

export type ButtonVariant = keyof typeof BUTTON_VARIANTS
export type ButtonSize = keyof typeof BUTTON_SIZES

export interface ButtonVariantsOptions {
  variant?: ButtonVariant
  size?: ButtonSize
  className?: string
}

export function buttonVariants({
  variant = "outline",
  size = "compact",
  className,
}: ButtonVariantsOptions = {}) {
  return cn(BUTTON_BASE, BUTTON_VARIANTS[variant], BUTTON_SIZES[size], className)
}
