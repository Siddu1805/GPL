import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeftRight,
  Award,
  BarChart3,
  Crown,
  Trophy,
  Users,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { formatINR, formatINRCompact } from '../lib/auctionRules'
import { computeTeamStatistics } from '../lib/tournamentStats'
import { auctionService, type FullAuctionState } from '../services/auctionService'
import type { PlayingRole } from '../types/gpl'
import { GplCrest, RoleBadge, StatusPill } from '../components/brand/GplCrest'
import { EmptyState } from '../components/ui/EmptyState'
import { CardSkeleton } from '../components/ui/Skeleton'

type SquadCategory = 'ALL' | PlayingRole

export function TeamProfilePage() {
  const { teamId } = useParams<{ teamId: string }>()
  const { isConfigured } = useAuth()
  const [loading, setLoading] = useState(isConfigured)
  const [state, setState] = useState<FullAuctionState | null>(null)
  const [category, setCategory] = useState<SquadCategory>('ALL')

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

  const team = useMemo(() => {
    if (!state) return null
    return (
      state.teams.find(
        (t) => t.id === teamId || String(t.slot_number) === teamId,
      ) ?? state.teams[0] ?? null
    )
  }, [state, teamId])

  const otherTeam = useMemo(() => {
    if (!state || !team) return null
    return state.teams.find((t) => t.id !== team.id) ?? null
  }, [state, team])

  const members = useMemo(() => {
    if (!state || !team) return []
    return state.teamMembers.filter((m) => m.team_id === team.id)
  }, [state, team])

  const stats = useMemo(() => {
    if (!team) return null
    return computeTeamStatistics(team, members)
  }, [team, members])

  const filteredMembers = useMemo(() => {
    if (category === 'ALL') return members
    return members.filter((m) => m.player?.playing_role === category)
  }, [members, category])

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-12">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    )
  }

  if (!state || !team || !stats) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16">
        <EmptyState
          icon={<Trophy className="h-6 w-6" />}
          title="FRANCHISE PROFILE NOT AVAILABLE"
          description="This team profile will unlock once the GPL Owner creates the tournament auction room and appoints the two franchises."
        />
      </div>
    )
  }

  const budgetUsedPct =
    team.total_budget > 0
      ? Math.min(100, Math.round((stats.totalSpent / team.total_budget) * 100))
      : 0

  return (
    <div className="relative z-10 mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Top Breadcrumb Bar */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-xs">
          <Link
            to="/squads"
            className="font-condensed font-bold uppercase tracking-widest text-[#A3A096] hover:text-[#F2F0E9]"
          >
            All Squads
          </Link>
          <span className="text-[#2E3033]">/</span>
          <span className="font-condensed font-bold uppercase tracking-widest text-[#C7A35A]">
            {team.name || `Franchise 0${team.slot_number}`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {otherTeam && (
            <Link
              to={`/teams/${otherTeam.id}`}
              className="border border-[#2E3033] bg-[#17181A] px-3.5 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#F2F0E9] hover:border-[#C7A35A]"
            >
              View {otherTeam.name || `Team 0${otherTeam.slot_number}`} →
            </Link>
          )}
          <Link
            to="/compare"
            className="inline-flex items-center gap-1.5 border border-[#C7A35A]/60 bg-[#C7A35A]/10 px-3.5 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#C7A35A]"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            Compare Teams
          </Link>
        </div>
      </div>

      {/* FRANCHISE HERO PROFILE */}
      <section className="grid grid-cols-1 gap-6 border border-[#2E3033] bg-[#17181A] p-6 sm:p-8 lg:grid-cols-12">
        <div className="flex flex-col justify-between lg:col-span-8">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <GplCrest size={30} />
              <span className="font-condensed text-xs font-bold uppercase tracking-[0.24em] text-[#C7A35A]">
                {state.room.title} • Franchise 0{team.slot_number}
              </span>
              <StatusPill status={state.room.status} />
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-6">
              {team.logo_url ? (
                <img
                  src={team.logo_url}
                  alt={team.name ?? ''}
                  className="h-24 w-24 border-2 border-[#C7A35A] bg-[#101112] object-cover"
                />
              ) : (
                <div className="flex h-24 w-24 items-center justify-center border-2 border-[#C7A35A] bg-[#101112] font-display text-4xl text-[#C7A35A]">
                  0{team.slot_number}
                </div>
              )}
              <div>
                <h1 className="font-display text-5xl leading-none tracking-wider text-[#F2F0E9] sm:text-6xl">
                  {team.name || `TEAM 0${team.slot_number}`}
                </h1>
                <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#A3A096]">
                  Official Gibbars Premier League franchise led by Captain{' '}
                  <strong className="text-[#F2F0E9]">
                    {team.captain_profile?.full_name ?? 'Appointed Captain'}
                  </strong>
                  . Built with {stats.totalPlayers} squad members ({stats.roleCounts.Batsman}{' '}
                  Batsmen, {stats.roleCounts.Bowler} Bowlers,{' '}
                  {stats.roleCounts['Wicket-Keeper']} Wicket-Keepers,{' '}
                  {stats.roleCounts['All-Rounder']} All-Rounders).
                </p>
              </div>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-2 gap-4 border-t border-[#252628] pt-6 sm:grid-cols-4">
            <div>
              <p className="font-condensed text-xs uppercase tracking-widest text-[#A3A096]">
                Squad Size
              </p>
              <p className="mt-1 font-display text-4xl text-[#F2F0E9]">
                {stats.totalPlayers}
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
                Remaining Purse
              </p>
              <p className="mt-1 font-mono-tabular text-xl font-bold text-[#C7A35A]">
                {formatINRCompact(stats.remainingBudget)}
              </p>
            </div>
            <div>
              <p className="font-condensed text-xs uppercase tracking-widest text-[#A3A096]">
                Avg Purchase
              </p>
              <p className="mt-1 font-mono-tabular text-xl font-bold text-[#F2F0E9]">
                {stats.averagePurchasePrice > 0
                  ? formatINRCompact(stats.averagePurchasePrice)
                  : '—'}
              </p>
            </div>
          </div>
        </div>

        {/* Captain Feature Portrait */}
        <div className="border border-[#C7A35A]/50 bg-[#101112] lg:col-span-4">
          {team.captain_profile ? (
            <>
              <div className="relative aspect-[4/4] bg-[#17181A]">
                <img
                  src={team.captain_profile.photo_url}
                  alt={team.captain_profile.full_name}
                  className="h-full w-full object-cover object-top"
                />
                <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 bg-[#C7A35A] px-3 py-1 font-condensed text-xs font-bold uppercase tracking-widest text-[#101112]">
                  <Crown className="h-3.5 w-3.5" />
                  Franchise Captain
                </div>
              </div>
              <div className="p-4">
                <h2 className="font-display text-2xl tracking-wider text-[#F2F0E9]">
                  {team.captain_profile.full_name}
                </h2>
                <div className="mt-1.5 flex items-center justify-between text-xs text-[#A3A096]">
                  <RoleBadge role={team.captain_profile.playing_role} />
                  <span>AGE {team.captain_profile.age}</span>
                </div>
              </div>
            </>
          ) : (
            <div className="flex h-full min-h-[240px] items-center justify-center p-6 text-xs text-[#A3A096]">
              Captain profile pending
            </div>
          )}
        </div>
      </section>

      {/* TEAM STATISTICS & VISUAL BREAKDOWN */}
      <section className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="border border-[#252628] bg-[#17181A] p-6 lg:col-span-7">
          <div className="flex items-center gap-2 border-b border-[#252628] pb-3">
            <BarChart3 className="h-4 w-4 text-[#C7A35A]" />
            <h2 className="font-display text-2xl tracking-wider text-[#F2F0E9]">
              ROLE &amp; PURSE ANALYTICS
            </h2>
          </div>

          <div className="mt-5 space-y-4">
            {(
              [
                ['Batsmen', stats.roleCounts.Batsman],
                ['Bowlers', stats.roleCounts.Bowler],
                ['Wicket-Keepers', stats.roleCounts['Wicket-Keeper']],
                ['All-Rounders', stats.roleCounts['All-Rounder']],
              ] as const
            ).map(([label, count]) => {
              const pct =
                stats.totalPlayers > 0
                  ? Math.round((count / stats.totalPlayers) * 100)
                  : 0
              return (
                <div key={label}>
                  <div className="flex justify-between text-xs">
                    <span className="font-condensed font-bold uppercase tracking-widest text-[#F2F0E9]">
                      {label}
                    </span>
                    <span className="font-mono text-[#C7A35A]">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="mt-1.5 h-2.5 w-full bg-[#101112]">
                    <div
                      className="h-full bg-[#C7A35A]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </div>

          <div className="mt-6 border-t border-[#252628] pt-5">
            <div className="flex justify-between text-xs">
              <span className="font-condensed font-bold uppercase tracking-widest text-[#A3A096]">
                Purse Utilized ({budgetUsedPct}%)
              </span>
              <span className="font-mono text-[#F2F0E9]">
                {formatINR(stats.totalSpent)} / {formatINR(team.total_budget)}
              </span>
            </div>
            <div className="mt-2 h-3 w-full bg-[#101112]">
              <div
                className="h-full bg-[#E53935]"
                style={{ width: `${budgetUsedPct}%` }}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-between border border-[#252628] bg-[#17181A] p-6 lg:col-span-5">
          <div>
            <div className="flex items-center gap-2 border-b border-[#252628] pb-3">
              <Award className="h-4 w-4 text-[#C7A35A]" />
              <h2 className="font-display text-2xl tracking-wider text-[#F2F0E9]">
                TOP ACQUISITION
              </h2>
            </div>

            {stats.highestPaidMember?.player ? (
              <div className="mt-5 flex items-center gap-4 border border-[#C7A35A]/40 bg-[#101112] p-4">
                <img
                  src={stats.highestPaidMember.player.photo_url}
                  alt={stats.highestPaidMember.player.full_name}
                  className="h-20 w-20 object-cover object-top"
                />
                <div>
                  <p className="font-condensed text-[11px] font-bold uppercase tracking-widest text-[#C7A35A]">
                    Highest Purchase Price
                  </p>
                  <h3 className="font-display text-2xl tracking-wider text-[#F2F0E9]">
                    {stats.highestPaidMember.player.full_name}
                  </h3>
                  <p className="mt-1 font-mono-tabular text-lg font-bold text-[#C7A35A]">
                    {formatINR(stats.highestPurchasePrice)}
                  </p>
                </div>
              </div>
            ) : (
              <p className="mt-5 text-xs text-[#A3A096]">
                No auction acquisitions recorded yet for this franchise.
              </p>
            )}
          </div>

          <dl className="mt-6 grid grid-cols-2 gap-3 border-t border-[#252628] pt-4 text-xs">
            <div className="border border-[#252628] bg-[#101112] p-3">
              <dt className="font-condensed uppercase tracking-wider text-[#A3A096]">
                Auction Buys
              </dt>
              <dd className="mt-1 font-mono-tabular text-lg font-bold text-[#F2F0E9]">
                {stats.purchasedPlayersCount}
              </dd>
            </div>
            <div className="border border-[#252628] bg-[#101112] p-3">
              <dt className="font-condensed uppercase tracking-wider text-[#A3A096]">
                Remaining Purse
              </dt>
              <dd className="mt-1 font-mono-tabular text-lg font-bold text-[#C7A35A]">
                {formatINRCompact(stats.remainingBudget)}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* CATEGORIZED SQUAD DISPLAY */}
      <section className="mt-10">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-[#252628] pb-4">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-[#C7A35A]" />
            <h2 className="font-display text-3xl tracking-wider text-[#F2F0E9]">
              COMPLETE SQUAD ROSTER
            </h2>
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                ['ALL', `Complete Squad (${members.length})`],
                ['Batsman', `Batsmen (${stats.roleCounts.Batsman})`],
                ['Bowler', `Bowlers (${stats.roleCounts.Bowler})`],
                ['Wicket-Keeper', `Wicket-Keepers (${stats.roleCounts['Wicket-Keeper']})`],
                ['All-Rounder', `All-Rounders (${stats.roleCounts['All-Rounder']})`],
              ] as const
            ).map(([cat, label]) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`border px-3 py-1.5 font-condensed text-xs font-bold uppercase tracking-widest ${
                  category === cat
                    ? 'border-[#C7A35A] bg-[#C7A35A] text-[#101112]'
                    : 'border-[#2E3033] bg-[#17181A] text-[#A3A096] hover:text-[#F2F0E9]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredMembers.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="NO PLAYERS IN THIS CATEGORY"
            description="Select Complete Squad or another playing role filter to inspect the rest of the roster."
          />
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {filteredMembers.map((m) => (
              <article
                key={m.id}
                className="overflow-hidden border border-[#2E3033] bg-[#17181A]"
              >
                <div className="relative aspect-[4/4] bg-[#101112]">
                  {m.player?.photo_url && (
                    <img
                      src={m.player.photo_url}
                      alt={m.player.full_name}
                      className="h-full w-full object-cover object-top"
                    />
                  )}
                  {m.is_captain && (
                    <span className="absolute top-3 right-3 inline-flex items-center gap-1 bg-[#C7A35A] px-2.5 py-0.5 font-condensed text-[11px] font-bold uppercase tracking-widest text-[#101112]">
                      <Crown className="h-3 w-3" /> Captain
                    </span>
                  )}
                </div>
                <div className="p-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="truncate font-display text-2xl tracking-wider text-[#F2F0E9]">
                      {m.player?.full_name}
                    </h3>
                    {m.player && (
                      <span className="shrink-0 font-mono text-[11px] text-[#A3A096]">
                        AGE {m.player.age}
                      </span>
                    )}
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-[#252628] pt-3">
                    {m.player && <RoleBadge role={m.player.playing_role} />}
                    <span className="font-mono-tabular text-xs font-bold text-[#C7A35A]">
                      {m.is_captain ? 'CAPTAIN' : formatINR(m.purchase_price)}
                    </span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
