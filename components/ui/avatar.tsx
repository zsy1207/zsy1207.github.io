import * as React from "react"

import { cn } from "@/lib/utils"

export interface AvatarProps extends React.HTMLAttributes<HTMLSpanElement> {
  sizeClassName?: string
}

const Avatar = React.forwardRef<HTMLSpanElement, AvatarProps>(
  ({ className, sizeClassName = "h-10 w-10", ...props }, ref) => (
    <span
      ref={ref}
      className={cn(
        "relative flex shrink-0 overflow-hidden rounded-full",
        sizeClassName,
        className
      )}
      {...props}
    />
  )
)
Avatar.displayName = "Avatar"

export { Avatar }
