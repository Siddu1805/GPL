import { Users } from 'lucide-react'
import { formatINRCompact } from '../../lib/auctionRules'
import type { AuctionParticipant, Team } from '../../types/gpl'
import { RoleBadge, StatusPill } from '../brand/GplCrest'

export function ParticipantPoolList({
  participants,
  teams,
  title = 'FINAL AUCTION PARTICIPANT POOL',
}: {
  participants: AuctionParticipant[]
  teams: Team[]
  title?: string
}) {
  return (
    <div className="border border-[#252628] bg-[#17181A] p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#252628] pb-4">
        <div className="flex items-center gap-2.5">
          <Users className="h-4 w-4 text-[#C7A35A]" />
          <h3 className="font-display text-2xl tracking-wider text-[#F2F0E9]">
            {title} ({participants.length})
          </h3>
        </div>
        <span className="font-mono text-[11px] uppercase text-[#A3A096]">
          Appointed Captains Excluded From Bidding Pool
        </span>
      </div>

      {teams.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-3">
          {teams.map((t) => (
            <div
              key={t.id}
              className="flex items-center gap-2 border border-[#C7A35A]/30 bg-[#101112] px-3 py-1.5 text-xs"
            >
              <span className="font-mono text-[10px] uppercase text-[#C7A35A]">
                Captain 0{t.slot_number}:
              </span>
              <span className="font-semibold text-[#F2F0E9]">
                {t.captain_profile?.full_name ?? 'Assigned'}
              </span>
              {t.name && (
                <span className="text-[#A3A096]">({t.name})</span>
              )}
            </div>
          ))}
        </div>
      )}

      {participants.length === 0 ? (
        <p className="mt-4 text-xs text-[#A3A096]">
          No players currently listed in this auction pool.
        </p>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {participants.map((p) => (
            <div
              key={p.id}
              className="flex items-center gap-3 border border-[#252628] bg-[#101112] p-3"
            >
              <span className="w-7 shrink-0 text-center font-mono text-xs font-bold text-[#C7A35A]">
                #{String(p.auction_order).padStart(2, '0')}
              </span>
              {p.player?.photo_url && (
                <img
                  src={p.player.photo_url}
                  alt={p.player.full_name}
                  loading="lazy"
                  decoding="async"
                  className="h-12 w-12 shrink-0 border border-[#2E3033] object-cover object-top"
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-[#F2F0E9]">
                  {p.player?.full_name ?? 'Player'}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {p.player && <RoleBadge role={p.player.playing_role} />}
                  <span className="font-mono-tabular text-[11px] text-[#C7A35A]">
                    {formatINRCompact(p.base_price)}
                  </span>
                </div>
              </div>
              <StatusPill status={p.status} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
