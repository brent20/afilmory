import { clsxm } from '@afilmory/utils'
import type { FC, PropsWithChildren, ReactNode } from 'react'

interface ExifSectionProps {
  title: ReactNode
  action?: ReactNode
  className?: string
  ariaLabel?: string
}

export const ExifSection: FC<PropsWithChildren<ExifSectionProps>> = ({
  title,
  action,
  className,
  ariaLabel,
  children,
}) => (
  <section className={clsxm('flex flex-col gap-2', className)} aria-label={ariaLabel}>
    {/* Smaller, spaced-out caps so headers read as labels for a group, not as another row. */}
    <div className="flex items-center justify-between gap-2">
      <h4 className="text-xs font-semibold tracking-wider text-white/80 uppercase">{title}</h4>
      {action}
    </div>
    {children}
  </section>
)

export const ExifRowGroup: FC<PropsWithChildren<{ className?: string }>> = ({ className, children }) => (
  <div className={clsxm('flex flex-col gap-1 text-sm', className)}>{children}</div>
)
