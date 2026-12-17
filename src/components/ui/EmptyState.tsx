import type { ReactNode } from 'react'

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center border border-dashed border-[#2E3033] bg-[#17181A]/60 px-6 py-14 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center border border-[#2E3033] bg-[#101112] text-[#C7A35A]">
        {icon}
      </div>
      <h3 className="font-display text-2xl tracking-wider text-[#F2F0E9]">{title}</h3>
      <p className="mt-2 max-w-md text-sm text-[#A3A096]">{description}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  )
}
