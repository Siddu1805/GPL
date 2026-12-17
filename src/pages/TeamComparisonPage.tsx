import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeftRight, Scale, Trophy } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { formatINR, formatINRCompact } from '../lib/auctionRules'
import { computeTeamStatistics } from '../lib/tournamentStats'
import { auctionService, type FullAuctionState } from '../services/auctionService'
import { StatusPill } from '../components/brand/GplCrest'
import { EmptyState } from '../components/ui/EmptyState'
import { CardSkeleton } from '../components/ui/Skeleton'

export function TeamComparisonPage() {
  const { isConfigured } = useAuth()
  const [loading, setLoading] = useState(isConfigured)
  const [state, setState] = useState<FullAuctionState | null>(null)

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

  if (!state || state.teams.length < 2) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16">
        <EmptyState
          icon={<Scale className="h-6 w-6" />}
          title="TEAM COMPARISON PENDING"
          description="Both franchises must be created in an active GPL auction room before side-by-side comparison analytics become available."
        />
      </div>
    )
  }

  const team1 = state.teams.find((t) => t.slot_number === 1) ?? state.teams[0]
  const team2 = state.teams.find((t) => t.slot_number === 2) ?? state.teams[1]
  const stats1 = computeTeamStatistics(
    team1,
    state.teamMembers.filter((m) => m.team_id === team1.id),
  )
  const stats2 = computeTeamStatistics(
    team2,
    state.teamMembers.filter((m) => m.team_id === team2.id),
  )

  const renderDualBar = (label: string, val1: number, val2: number, formatFn?: (n: number) => string) => {
    const total = val1 + val2
    const pct1 = total > 0 ? Math.round((val1 / total) * 100) : 50
    const pct2 = 100 - pct1
    return (
      <div className="border border-[#252628] bg-[#101112] p-4">
        <div className="flex items-center justify-between text-xs">
          <span className="font-mono-tabular font-bold text-[#C7A35A]">
            {formatFn ? formatFn(val1) : val1}
          </span>
          <span className="font-condensed font-bold uppercase tracking-[0.2em] text-[#A3A096]">
            {label}
          </span>
          <span className="font-mono-tabular font-bold text-[#E53935]">
            {formatFn ? formatFn(val2) : val2}
          </span>
        </div>
        <div className="mt-2.5 flex h-2.5 w-full overflow-hidden bg-[#17181A]">
          <div className="h-full bg-[#C7A35A]" style={{ width: `${pct1}%` }} />
          <div className="h-full bg-[#E53935]" style={{ width: `${pct2}%` }} />
        </div>
      </div>
    )
  }

  return (
    <div className="relative z-10 mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#252628] pb-6">
        <div>
          <div className="flex items-center gap-2 text-[#C7A35A]">
            <ArrowLeftRight className="h-4 w-4" />
            <span className="font-condensed text-xs font-bold uppercase tracking-[0.24em]">
              {state.room.title} // Franchise Tale Of The Tape
            </span>
          </div>
          <h1 className="mt-1 font-display text-4xl tracking-wider text-[#F2F0E9] sm:text-5xl">
            HEAD-TO-HEAD TEAM COMPARISON
          </h1>
        </div>
        <StatusPill status={state.room.status} />
      </div>

      {/* Franchise Headers */}
      <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
        {[
          { team: team1, stats: stats1, accent: 'border-[#C7A35A]' },
          { team: team2, stats: stats2, accent: 'border-[#E53935]' },
        ].map(({ team, stats, accent }) => (
          <div
            key={team.id}
            className={`flex items-center justify-between gap-4 border bg-[#17181A] p-6 ${accent}`}
          >
            <div className="flex items-center gap-4">
              {team.logo_url ? (
                <img
                  src={team.logo_url}
                  alt={team.name ?? ''}
                  className="h-16 w-16 border border-[#2E3033] object-cover"
                />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center border border-[#2E3033] bg-[#101112] font-display text-2xl text-[#C7A35A]">
                  0{team.slot_number}
                </div>
              )}
              <div>
                <p className="font-condensed text-xs uppercase tracking-widest text-[#A3A096]">
                  Captain: {team.captain_profile?.full_name ?? 'Assigned'}
                </p>
                <h2 className="font-display text-3xl tracking-wider text-[#F2F0E9]">
                  {team.name || `Team 0${team.slot_number}`}
                </h2>
                <Link
                  to={`/teams/${team.id}`}
                  className="mt-1 inline-block font-condensed text-xs font-bold uppercase tracking-widest text-[#C7A35A] hover:underline"
                >
                  Inspect Full Profile →
                </Link>
              </div>
            </div>
            <div className="text-right">
              <span className="font-condensed text-xs uppercase tracking-widest text-[#A3A096]">
                Squad
              </span>
              <p className="font-display text-4xl text-[#F2F0E9]">
                {stats.totalPlayers}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Quantitative Comparison Bars */}
      <div className="mt-8 space-y-4 border border-[#252628] bg-[#17181A] p-6">
        <h2 className="font-display text-2xl tracking-wider text-[#F2F0E9]">
          FINANCIAL &amp; SQUAD METRICS
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {renderDualBar('Squad Size', stats1.totalPlayers, stats2.totalPlayers)}
          {renderDualBar('Total Spending', stats1.totalSpent, stats2.totalSpent, formatINRCompact)}
          {renderDualBar('Remaining Purse', stats1.remainingBudget, stats2.remainingBudget, formatINRCompact)}
          {renderDualBar('Average Purchase Price', stats1.averagePurchasePrice, stats2.averagePurchasePrice, formatINRCompact)}
        </div>
      </div>

      {/* Role Distribution Comparison */}
      <div className="mt-8 space-y-4 border border-[#252628] bg-[#17181A] p-6">
        <h2 className="font-display text-2xl tracking-wider text-[#F2F0E9]">
          ROLE DISTRIBUTION BALANCE
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {renderDualBar('Batsmen', stats1.roleCounts.Batsman, stats2.roleCounts.Batsman)}
          {renderDualBar('Bowlers', stats1.roleCounts.Bowler, stats2.roleCounts.Bowler)}
          {renderDualBar('Wicket-Keepers', stats1.roleCounts['Wicket-Keeper'], stats2.roleCounts['Wicket-Keeper'])}
          {renderDualBar('All-Rounders', stats1.roleCounts['All-Rounder'], stats2.roleCounts['All-Rounder'])}
        </div>
      </div>

      {/* Highest-Priced Player Showdown */}
      <div className="mt-8 border border-[#252628] bg-[#17181A] p-6">
        <div className="mb-4 flex items-center gap-2">
          <Trophy className="h-5 w-5 text-[#C7A35A]" />
          <h2 className="font-display text-2xl tracking-wider text-[#F2F0E9]">
            MARQUEE HIGHEST-PRICED SIGNINGS
          </h2>
        </div>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {[
            { team: team1, member: stats1.highestPaidMember },
            { team: team2, member: stats2.highestPaidMember },
          ].map(({ team, member }) => (
            <div
              key={team.id}
              className="flex items-center gap-4 border border-[#252628] bg-[#101112] p-4"
            >
              {member?.player ? (
                <>
                  <img
                    src={member.player.photo_url}
                    alt={member.player.full_name}
                    className="h-20 w-20 object-cover object-top"
                  />
                  <div>
                    <p className="font-condensed text-xs uppercase tracking-widest text-[#A3A096]">
                      {team.name}
                    </p>
                    <h3 className="font-display text-2xl tracking-wider text-[#F2F0E9]">
                      {member.player.full_name}
                    </h3>
                    <p className="mt-1 font-mono-tabular text-base font-bold text-[#C7A35A]">
                      {formatINR(member.purchase_price)}
                    </p>
                  </div>
                </>
              ) : (
                <p className="text-xs text-[#A3A096]">
                  {team.name || `Team 0${team.slot_number}`} has no auction purchases yet.
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
