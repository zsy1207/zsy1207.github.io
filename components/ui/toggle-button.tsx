"use client"

import type { ButtonHTMLAttributes, ReactNode } from "react"
import { cn } from "@/lib/utils"

/**
 * Builds a static accessible name for a toggle button whose visible label
 * appears as a contiguous prefix (WCAG 2.2 SC 2.5.3 Label in Name,
 * Techniques G208 & G211) while pressed state is exposed via `aria-pressed`
 * (WCAG 2.2 SC 4.1.2, Technique G108).
 */
export function buildToggleAriaLabel(
  visibleLabel: string,
  detail?: string,
  separator = " ",
): string {
  const trimmedLabel = visibleLabel.trim()
  const trimmedDetail = detail?.trim()
  if (!trimmedLabel) return trimmedDetail ?? ""
  if (!trimmedDetail) return trimmedLabel
  return `${trimmedLabel}${separator}${trimmedDetail}`
}

export interface ToggleButtonProps
  extends Omit<
    ButtonHTMLAttributes<HTMLButtonElement>,
    "aria-pressed" | "aria-label" | "children" | "type"
  > {
  /** Current toggle state exposed via `aria-pressed`. Pass `undefined` before hydration if not yet interactive. */
  pressed?: boolean
  /** Static visible label rendered inside the button across both pressed states. */
  label: ReactNode
  /**
   * Plain-text visible label used when extending the accessible name with
   * `accessibleDetail`. Guarantees the visible label is a contiguous prefix
   * of `aria-label`.
   */
  visibleText?: string
  /** Optional static context suffix appended to `visibleText` to form `aria-label`. */
  accessibleDetail?: string
  /** Separator between `visibleText` and `accessibleDetail` (defaults to `" "`). */
  accessibleDetailSeparator?: string
  /** Optional leading decorative icon (should be `aria-hidden="true"`). */
  icon?: ReactNode
  /** Classes applied when `pressed` is true. */
  pressedClassName?: string
  /** Classes applied when `pressed` is false or undefined. */
  unpressedClassName?: string
}

export function ToggleButton({
  pressed,
  label,
  visibleText,
  accessibleDetail,
  accessibleDetailSeparator = " ",
  icon,
  className,
  pressedClassName,
  unpressedClassName,
  "aria-labelledby": ariaLabelledBy,
  ...props
}: ToggleButtonProps) {
  const computedAriaLabel =
    !ariaLabelledBy && visibleText && accessibleDetail
      ? buildToggleAriaLabel(visibleText, accessibleDetail, accessibleDetailSeparator)
      : undefined

  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={computedAriaLabel}
      aria-labelledby={ariaLabelledBy}
      className={cn(className, pressed ? pressedClassName : unpressedClassName)}
      {...props}
    >
      {icon}
      <span>{label}</span>
    </button>
  )
}
