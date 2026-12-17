import type {
  AuctionRoomStatus,
  PlayerRegistrationStatus,
  PlayingRole,
} from '../../types/gpl'

export function GplCrest({ size = 40 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Gibbars Premier League Crest"
      className="shrink-0"
    >
      <path
        d="M6 6H58V40L32 58L6 40V6Z"
        fill="#17181A"
        stroke="#C7A35A"
        strokeWidth="2.5"
      />
      <path d="M12 12H52V37L32 51L12 37V12Z" stroke="#2E3033" strokeWidth="1" />
      <path d="M22 17V39M32 14V42M42 17V39" stroke="#F2F0E9" strokeWidth="2.75" />
      <path d="M18 17H46" stroke="#C7A35A" strokeWidth="2.5" />
      <circle cx="32" cy="28" r="5.5" fill="#E53935" />
      <path d="M27.5 28C29.5 26 34.5 26 36.5 28" stroke="#F2F0E9" strokeWidth="1.2" />
    </svg>
  )
}

export function StatusPill({
  status,
}: {
  status: PlayerRegistrationStatus | AuctionRoomStatus | string
}) {
  const styles: Record<string, string> = {
    pending_initial_review: 'border-[#C7A35A]/40 bg-[#C7A35A]/10 text-[#C7A35A]',
    profile_completion_required: 'border-[#F2F0E9]/40 bg-[#F2F0E9]/10 text-[#F2F0E9]',
    pending_final_review: 'border-[#C7A35A]/40 bg-[#C7A35A]/10 text-[#C7A35A]',
    approved: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
    rejected: 'border-[#E53935]/50 bg-[#E53935]/15 text-[#E53935]',
    sold: 'border-[#C7A35A] bg-[#C7A35A]/20 text-[#C7A35A]',
    unsold: 'border-[#A3A096]/40 bg-[#252628] text-[#A3A096]',
    live: 'border-[#E53935] bg-[#E53935]/20 text-[#E53935]',
    paused: 'border-[#C7A35A] bg-[#C7A35A]/15 text-[#C7A35A]',
    ready: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
    setup_pending: 'border-[#C7A35A]/40 bg-[#C7A35A]/10 text-[#C7A35A]',
    completed: 'border-[#F2F0E9]/30 bg-[#252628] text-[#F2F0E9]',
    draft: 'border-[#2E3033] bg-[#17181A] text-[#A3A096]',
  }

  const labelMap: Record<string, string> = {
    pending_initial_review: 'REGISTRATION UNDER REVIEW',
    profile_completion_required: 'PROFILE COMPLETION REQUIRED',
    pending_final_review: 'PENDING FINAL REVIEW',
    approved: 'APPROVED',
    rejected: 'REJECTED',
    sold: 'SOLD',
    unsold: 'UNSOLD',
    live: 'LIVE AUCTION',
    paused: 'PAUSED',
    ready: 'READY TO START',
    setup_pending: 'TEAM SETUP PENDING',
    completed: 'SQUADS LOCKED',
    draft: 'DRAFT',
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 border px-2.5 py-0.5 font-condensed text-[11px] font-bold uppercase tracking-[0.14em] ${
        styles[status] ?? 'border-[#2E3033] bg-[#17181A] text-[#A3A096]'
      }`}
    >
      {status === 'live' && (
        <span className="h-1.5 w-1.5 animate-ping rounded-full bg-[#E53935]" />
      )}
      {labelMap[status] ?? status.replace(/_/g, ' ').toUpperCase()}
    </span>
  )
}

export function RoleBadge({ role }: { role: PlayingRole }) {
  return (
    <span className="inline-flex items-center border border-[#2E3033] bg-[#101112] px-2.5 py-0.5 font-condensed text-[11px] font-bold uppercase tracking-[0.14em] text-[#C7A35A]">
      {role}
    </span>
  )
}
