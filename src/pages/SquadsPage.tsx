import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeftRight, Gavel, Trophy, Users } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { formatINR, formatINRCompact } from '../lib/auctionRules'
import { computeTeamStatistics } from '../lib/tournamentStats'
import { auctionService, type FullAuctionState } from '../services/auctionService'
import { RoleBadge, StatusPill } from '../components/brand/GplCrest'
import { EmptyState } from '../components/ui/EmptyState'
import { CardSkeleton } from '../components/ui/Skeleton'

export function SquadsPage() {
  const { isConfigured } = useAuth()
  const [loading, setLoading] = useState(isConfigured)
  const [state, setState] = useState<FullAuctionState | null>(null)
  const [selectedTeamSlot, setSelectedTeamSlot] = useState<'all' | 1 | 2>('all')

  useEffect(() => {
    if (!isConfigured) return
    let mounted = true
    async function load() {
      try {
        const room = await auctionService.getLatestRoom()
        if (!mounted || !room) return
        const full = await auctionService.getFullAuctionState(room.id)
        if (mounted) setState(full)
      } finally {
        if (mounted) setLoading(false)
      }
    }
    void load()
    return () => {
      mounted = false
    }
  }, [isConfigured])

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-12">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    )
  }

  if (!state || state.teams.length === 0) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16">
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="SQUADS NOT FORMED YET"
          description="Once the GPL Owner creates an auction room and teams begin acquiring players, official franchise rosters and role breakdowns will appear here."
        />
      </div>
    )
  }

  const visibleTeams = state.teams.filter(
    (t) => selectedTeamSlot === 'all' || t.slot_number === selectedTeamSlot,
  )

  return (
    <div className="relative z-10 mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#252628] pb-6">
        <div>
          <p className="font-condensed text-xs font-bold uppercase tracking-[0.24em] text-[#C7A35A]">
            {state.room.title} // {state.room.edition}
          </p>
          <h1 className="mt-1 font-display text-4xl tracking-wider text-[#F2F0E9] sm:text-5xl">
            FRANCHISE SQUADS
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StatusPill status={state.room.status} />
          <Link
            to="/compare"
            className="inline-flex items-center gap-1.5 border border-[#C7A35A]/60 bg-[#C7A35A]/10 px-3.5 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#C7A35A]"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            Team Comparison
          </Link>
          <Link
            to="/results"
            className="inline-flex items-center gap-1.5 border border-[#2E3033] bg-[#17181A] px-3.5 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#F2F0E9]"
          >
            <Gavel className="h-3.5 w-3.5 text-[#E53935]" />
            Auction Results
          </Link>
          <div className="flex border border-[#2E3033] bg-[#17181A] p-1">
            {(
              [
                ['all', 'Both Franchises'],
                [1, state.teams[0]?.name || 'Team 01'],
                [2, state.teams[1]?.name || 'Team 02'],
              ] as const
            ).map(([slot, label]) => (
              <button
                key={String(slot)}
                type="button"
                onClick={() => setSelectedTeamSlot(slot)}
                className={`px-3.5 py-1.5 font-condensed text-xs font-bold uppercase tracking-widest ${
                  selectedTeamSlot === slot
                    ? 'bg-[#C7A35A] text-[#101112]'
                    : 'text-[#A3A096] hover:text-[#F2F0E9]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Team Squad Cards */}
      <div className="mt-8 space-y-12">
        {visibleTeams.map((team) => {
          const members = state.teamMembers.filter((m) => m.team_id === team.id)
          const stats = computeTeamStatistics(team, members)
          const roles = stats.roleCounts

          return (
            <section
              key={team.id}
              className="border border-[#2E3033] bg-[#17181A] p-6 sm:p-8"
            >
              {/* Team Header */}
              <div className="flex flex-wrap items-center justify-between gap-6 border-b border-[#252628] pb-6">
                <div className="flex items-center gap-4">
                  {team.logo_url ? (
                    <img
                      src={team.logo_url}
                      alt={team.name ?? ''}
                      className="h-20 w-20 border border-[#C7A35A]/60 object-cover"
                    />
                  ) : (
                    <div className="flex h-20 w-20 items-center justify-center border border-[#C7A35A]/50 bg-[#101112] font-display text-3xl text-[#C7A35A]">
                      0{team.slot_number}
                    </div>
                  )}
                  <div>
                    <p className="font-condensed text-xs font-bold uppercase tracking-[0.22em] text-[#C7A35A]">
                      Franchise 0{team.slot_number} • Captain:{' '}
                      {team.captain_profile?.full_name ?? 'Assigned'}
                    </p>
                    <h2 className="font-display text-4xl tracking-wider text-[#F2F0E9]">
                      {team.name || `Team 0${team.slot_number}`}
                    </h2>
                    <Link
                      to={`/teams/${team.id}`}
                      className="mt-1 inline-block font-condensed text-xs font-bold uppercase tracking-widest text-[#C7A35A] hover:underline"
                    >
                      Open Full Franchise Profile &amp; Stats →
                    </Link>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-6 text-right sm:grid-cols-5">
                  <div>
                    <p className="font-condensed text-xs uppercase tracking-widest text-[#A3A096]">
                      Total Players
                    </p>
                    <p className="mt-1 font-display text-3xl text-[#F2F0E9]">
                      {members.length}
                    </p>
                  </div>
                  <div>
                    <p className="font-condensed text-xs uppercase tracking-widest text-[#A3A096]">
                      Total Spent
                    </p>
                    <p className="mt-1 font-mono-tabular text-xl font-bold text-[#E53935]">
                      {formatINRCompact(stats.totalSpent)}
                    </p>
                  </div>
                  <div>
                    <p className="font-condensed text-xs uppercase tracking-widest text-[#A3A096]">
                      Remaining
                    </p>
                    <p className="mt-1 font-mono-tabular text-xl font-bold text-[#C7A35A]">
                      {formatINRCompact(team.remaining_budget)}
                    </p>
                  </div>
                  <div className="hidden sm:block">
                    <p className="font-condensed text-xs uppercase tracking-widest text-[#A3A096]">
                      Avg Buy
                    </p>
                    <p className="mt-1 font-mono-tabular text-lg font-bold text-[#F2F0E9]">
                      {stats.averagePurchasePrice > 0 ? formatINRCompact(stats.averagePurchasePrice) : '—'}
                    </p>
                  </div>
                  <div className="hidden sm:block">
                    <p className="font-condensed text-xs uppercase tracking-widest text-[#A3A096]">
                      Top Buy
                    </p>
                    <p className="mt-1 font-mono-tabular text-lg font-bold text-[#C7A35A]">
                      {stats.highestPurchasePrice > 0 ? formatINRCompact(stats.highestPurchasePrice) : '—'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Role Distribution */}
              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(
                  [
                    ['Batsmen', roles.Batsman],
                    ['Bowlers', roles.Bowler],
                    ['Wicket-Keepers', roles['Wicket-Keeper']],
                    ['All-Rounders', roles['All-Rounder']],
                  ] as const
                ).map(([label, count]) => (
                  <div
                    key={label}
                    className="flex items-center justify-between border border-[#252628] bg-[#101112] px-4 py-3"
                  >
                    <span className="font-condensed text-xs uppercase tracking-widest text-[#A3A096]">
                      {label}
                    </span>
                    <span className="font-display text-2xl text-[#F2F0E9]">{count}</span>
                  </div>
                ))}
              </div>

              {/* Player Roster Grid */}
              <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {members.map((m) => (
                  <div
                    key={m.id}
                    className="overflow-hidden border border-[#252628] bg-[#101112]"
                  >
                    <div className="relative aspect-[4/4] bg-[#17181A]">
                      {m.player?.photo_url && (
                        <img
                          src={m.player.photo_url}
                          alt={m.player.full_name}
                          className="h-full w-full object-cover object-top"
                        />
                      )}
                      {m.is_captain && (
                        <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 bg-[#C7A35A] px-2.5 py-0.5 font-condensed text-[10px] font-bold uppercase tracking-widest text-[#101112]">
                          <Trophy className="h-3 w-3" /> Captain
                        </span>
                      )}
                    </div>
                    <div className="p-4">
                      <h3 className="truncate font-display text-2xl tracking-wider text-[#F2F0E9]">
                        {m.player?.full_name}
                      </h3>
                      <div className="mt-2 flex items-center justify-between">
                        {m.player && <RoleBadge role={m.player.playing_role} />}
                        <span className="font-mono-tabular text-xs font-bold text-[#C7A35A]">
                          {m.is_captain ? 'CAPTAIN' : formatINR(m.purchase_price)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )
        })}
      </div>

      {/* Complete Auction History */}
      <section className="mt-12 border border-[#252628] bg-[#17181A] p-6">
        <h2 className="border-b border-[#252628] pb-4 font-display text-3xl tracking-wider text-[#F2F0E9]">
          COMPLETE AUCTION HISTORY
        </h2>
        <div className="mt-4 max-h-96 space-y-2 overflow-y-auto">
          {state.events.map((evt) => (
            <div
              key={evt.id}
              className="flex items-center justify-between gap-4 border border-[#252628] bg-[#101112] px-4 py-3 text-xs"
            >
              <span className="text-[#F2F0E9]">{evt.summary}</span>
              <span className="shrink-0 font-mono text-[#A3A096]">
                {new Date(evt.created_at).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
