import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeftRight,
  ArrowRight,
  Award,
  BarChart3,
  Crown,
  Flame,
  Gavel,
  Radio,
  ShieldCheck,
  Trophy,
  Users,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { deriveTournamentPhase, formatINR, formatINRCompact } from '../lib/auctionRules'
import { auctionService, type FullAuctionState } from '../services/auctionService'
import { playerService } from '../services/playerService'
import type { PlayerProfile, PlayingRole } from '../types/gpl'
import { GplCrest, RoleBadge, StatusPill } from '../components/brand/GplCrest'
import { EmptyState } from '../components/ui/EmptyState'
import { CardSkeleton } from '../components/ui/Skeleton'

export function LandingPage() {
  const { user, profile, isConfigured } = useAuth()
  const [loading, setLoading] = useState(isConfigured)
  const [auctionState, setAuctionState] = useState<FullAuctionState | null>(null)
  const [allPlayers, setAllPlayers] = useState<PlayerProfile[]>([])

  useEffect(() => {
    if (!isConfigured) return

    let mounted = true
    async function load() {
      try {
        const [room, players] = await Promise.all([
          auctionService.getLatestRoom(),
          playerService.getPublicApprovedPlayers(),
        ])
        if (!mounted) return
        setAllPlayers(players)
        if (room && room.status !== 'draft') {
          const full = await auctionService.getFullAuctionState(room.id)
          if (mounted) setAuctionState(full)
        }
      } catch {
        // Keep public landing page resilient if DB has no rooms yet
      } finally {
        if (mounted) setLoading(false)
      }
    }

    void load()
    return () => {
      mounted = false
    }
  }, [isConfigured])

  const room = auctionState?.room ?? null
  const teams = auctionState?.teams ?? []
  const events = auctionState?.events ?? []
  const { phase, headline } = deriveTournamentPhase(room)

  const ctaTarget = !user
    ? '/auth'
    : profile?.role === 'owner'
      ? '/admin'
      : profile?.role === 'captain'
        ? '/captain'
        : '/player'

  const soldParticipants = useMemo(() => {
    if (!auctionState) return []
    return auctionState.participants
      .filter((p) => p.status === 'sold' && p.sold_price !== null)
      .sort((a, b) => (b.sold_price ?? 0) - (a.sold_price ?? 0))
  }, [auctionState])

  const finishedParticipants = useMemo(() => {
    if (!auctionState) return []
    return auctionState.participants.filter(
      (p) => p.status === 'sold' || p.status === 'unsold',
    )
  }, [auctionState])

  const roleBreakdown = useMemo(() => {
    const counts: Record<PlayingRole, number> = {
      Batsman: 0,
      Bowler: 0,
      'Wicket-Keeper': 0,
      'All-Rounder': 0,
    }
    for (const p of allPlayers) {
      counts[p.playing_role]++
    }
    return counts
  }, [allPlayers])

  return (
    <div className="relative z-10">
      {/* 1. GPL HERO SECTION */}
      <section className="relative border-b border-[#252628] pt-12 pb-16 sm:pt-16 sm:pb-24">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-end gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-8">
            <div className="mb-6 flex flex-wrap items-center gap-3">
              <span className="border border-[#C7A35A]/50 bg-[#C7A35A]/10 px-3 py-1 font-condensed text-xs font-bold uppercase tracking-[0.24em] text-[#C7A35A]">
                Official Cricket Player Auction
              </span>
              {room && <StatusPill status={room.status} />}
            </div>

            <h1 className="font-display text-6xl leading-[0.9] tracking-wide text-[#F2F0E9] sm:text-8xl lg:text-[7.25rem]">
              GIBBARS PREMIER LEAGUE
            </h1>

            <p className="mt-5 font-condensed text-xl font-semibold uppercase tracking-[0.22em] text-[#C7A35A] sm:text-2xl">
              TWO TEAMS. ONE TROPHY. EVERY BID COUNTS.
            </p>

            <p className="mt-6 max-w-2xl text-base leading-relaxed text-[#A3A096]">
              An invitation-grade franchise draft engineered like a floodlit broadcast
              room. Two appointed captains battle across real-time bidding increments,
              disciplined purse management, and a high-stakes player pool for the GPL
              championship title.
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-4">
              <Link
                to={ctaTarget}
                className="group inline-flex items-center gap-3 bg-[#E53935] px-8 py-4 font-condensed text-sm font-bold uppercase tracking-[0.2em] text-[#F2F0E9] transition-colors hover:bg-[#c62828]"
              >
                {user ? 'Open My GPL Desk' : 'ENTER GPL'}
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Link>

              <Link
                to={phase === 'READY' ? '/squads' : '/auction'}
                className="inline-flex items-center gap-2.5 border border-[#2E3033] bg-[#17181A] px-7 py-4 font-condensed text-sm font-bold uppercase tracking-[0.2em] text-[#F2F0E9] transition-colors hover:border-[#C7A35A] hover:text-[#C7A35A]"
              >
                <Radio className="h-4 w-4 text-[#E53935]" />
                {phase === 'LIVE'
                  ? 'Watch Live Auction'
                  : phase === 'READY'
                    ? 'Explore Final Squads'
                    : 'Auction Room'}
              </Link>
            </div>
          </div>

          {/* Right Editorial Broadcast Scoreplate */}
          <div className="lg:col-span-4">
            <div className="border border-[#2E3033] bg-[#17181A] p-6">
              <div className="flex items-center justify-between border-b border-[#252628] pb-4">
                <div className="flex items-center gap-3">
                  <GplCrest size={34} />
                  <div>
                    <p className="font-condensed text-[11px] font-bold uppercase tracking-[0.22em] text-[#A3A096]">
                      Tournament Desk
                    </p>
                    <p className="font-display text-xl tracking-wider text-[#F2F0E9]">
                      {room ? room.title : 'EDITION 01'}
                    </p>
                  </div>
                </div>
                <span className="font-mono text-xs text-[#C7A35A]">
                  {room?.edition ?? 'GPL'}
                </span>
              </div>

              <div className="mt-5 border-l-2 border-[#E53935] bg-[#101112] p-4">
                <p className="font-condensed text-[11px] font-bold uppercase tracking-[0.2em] text-[#A3A096]">
                  Live Broadcast Status
                </p>
                <p className="mt-1 font-display text-2xl tracking-wider text-[#F2F0E9]">
                  {headline}
                </p>
              </div>

              <dl className="mt-5 grid grid-cols-2 gap-3 text-xs">
                <div className="border border-[#252628] bg-[#101112] p-3">
                  <dt className="font-condensed uppercase tracking-widest text-[#A3A096]">
                    Franchises
                  </dt>
                  <dd className="mt-1 font-mono-tabular text-lg font-bold text-[#F2F0E9]">
                    02
                  </dd>
                </div>
                <div className="border border-[#252628] bg-[#101112] p-3">
                  <dt className="font-condensed uppercase tracking-widest text-[#A3A096]">
                    Approved Pool
                  </dt>
                  <dd className="mt-1 font-mono-tabular text-lg font-bold text-[#C7A35A]">
                    {String(allPlayers.length).padStart(2, '0')}
                  </dd>
                </div>
                <div className="border border-[#252628] bg-[#101112] p-3">
                  <dt className="font-condensed uppercase tracking-widest text-[#A3A096]">
                    Team Purse
                  </dt>
                  <dd className="mt-1 font-mono-tabular text-lg font-bold text-[#F2F0E9]">
                    {room ? formatINRCompact(room.team_budget) : 'TBA'}
                  </dd>
                </div>
                <div className="border border-[#252628] bg-[#101112] p-3">
                  <dt className="font-condensed uppercase tracking-widest text-[#A3A096]">
                    Squad Window
                  </dt>
                  <dd className="mt-1 font-mono-tabular text-lg font-bold text-[#F2F0E9]">
                    {room ? `${room.min_squad_size}–${room.max_squad_size}` : 'Dynamic'}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </section>

      {/* 2. TOURNAMENT OVERVIEW */}
      <section className="border-b border-[#252628] py-16">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-5">
            <p className="font-condensed text-xs font-bold uppercase tracking-[0.24em] text-[#E53935]">
              01 // Tournament Overview
            </p>
            <h2 className="mt-2 font-display text-4xl tracking-wider text-[#F2F0E9] sm:text-5xl">
              BUILT FOR HIGH-STAKES CRICKET DRAFTING
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[#A3A096]">
              Every player clears a two-stage verification pipeline—initial registration
              approval followed by photograph, playing role, and base-price grading by
              the League Owner. Once the player pool locks, two appointed captains build
              their franchises live under atomic purse rules.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:col-span-7">
            <div className="border border-[#252628] bg-[#17181A] p-6">
              <ShieldCheck className="h-6 w-6 text-[#C7A35A]" />
              <h3 className="mt-4 font-display text-2xl tracking-wider text-[#F2F0E9]">
                VETTED POOL
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#A3A096]">
                Every player is approved by the Owner with a verified portrait, playing
                role, and official base price.
              </p>
            </div>
            <div className="border border-[#252628] bg-[#17181A] p-6">
              <Gavel className="h-6 w-6 text-[#E53935]" />
              <h3 className="mt-4 font-display text-2xl tracking-wider text-[#F2F0E9]">
                ATOMIC HAMMER
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#A3A096]">
                Bids synchronize in real time with mandatory purse reserves so neither
                captain can break squad rules.
              </p>
            </div>
            <div className="border border-[#252628] bg-[#17181A] p-6">
              <Trophy className="h-6 w-6 text-[#C7A35A]" />
              <h3 className="mt-4 font-display text-2xl tracking-wider text-[#F2F0E9]">
                TWO FRANCHISES
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#A3A096]">
                Two appointed captains establish their custom team names and crests before
                entering the live auction room.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 3. TWO TEAM PROFILES */}
      <section className="border-b border-[#252628] py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-condensed text-xs font-bold uppercase tracking-[0.24em] text-[#C7A35A]">
                02 // Two Team Profiles
              </p>
              <h2 className="mt-1 font-display text-4xl tracking-wider text-[#F2F0E9]">
                THE TWO CONTENDERS
              </h2>
            </div>
            <div className="flex flex-wrap gap-4">
              <Link
                to="/compare"
                className="inline-flex items-center gap-1.5 font-condensed text-xs font-bold uppercase tracking-[0.2em] text-[#F2F0E9] hover:text-[#C7A35A]"
              >
                <ArrowLeftRight className="h-3.5 w-3.5 text-[#C7A35A]" />
                Compare Teams
              </Link>
              <Link
                to="/squads"
                className="font-condensed text-xs font-bold uppercase tracking-[0.2em] text-[#C7A35A] hover:underline"
              >
                Inspect Full Squads →
              </Link>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <CardSkeleton />
              <CardSkeleton />
            </div>
          ) : teams.length === 2 ? (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {teams.map((team) => (
                <Link
                  key={team.id}
                  to={`/teams/${team.id}`}
                  className="flex flex-col justify-between border border-[#2E3033] bg-[#17181A] p-6 transition-colors hover:border-[#C7A35A]"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-4">
                      {team.logo_url ? (
                        <img
                          src={team.logo_url}
                          alt={team.name ?? `Team ${team.slot_number}`}
                          className="h-16 w-16 border border-[#2E3033] bg-[#101112] object-cover"
                        />
                      ) : (
                        <div className="flex h-16 w-16 items-center justify-center border border-[#C7A35A]/40 bg-[#101112] font-display text-2xl text-[#C7A35A]">
                          0{team.slot_number}
                        </div>
                      )}
                      <div>
                        <p className="font-condensed text-xs font-bold uppercase tracking-[0.2em] text-[#A3A096]">
                          Franchise 0{team.slot_number}
                        </p>
                        <h3 className="font-display text-3xl tracking-wider text-[#F2F0E9]">
                          {team.name || `Team 0${team.slot_number} (Setup Pending)`}
                        </h3>
                        <p className="mt-1 text-xs text-[#C7A35A]">
                          Captain: {team.captain_profile?.full_name ?? 'Appointed Captain'}
                        </p>
                      </div>
                    </div>
                    <span className="font-condensed text-xs font-bold uppercase tracking-widest text-[#C7A35A]">
                      Profile →
                    </span>
                  </div>

                  <div className="mt-6 grid grid-cols-3 gap-3 border-t border-[#252628] pt-4 text-xs">
                    <div>
                      <span className="font-condensed uppercase tracking-wider text-[#A3A096]">
                        Purse Left
                      </span>
                      <p className="mt-1 font-mono-tabular text-base font-bold text-[#F2F0E9]">
                        {formatINRCompact(team.remaining_budget)}
                      </p>
                    </div>
                    <div>
                      <span className="font-condensed uppercase tracking-wider text-[#A3A096]">
                        Spent
                      </span>
                      <p className="mt-1 font-mono-tabular text-base font-bold text-[#E53935]">
                        {formatINRCompact(team.total_budget - team.remaining_budget)}
                      </p>
                    </div>
                    <div>
                      <span className="font-condensed uppercase tracking-wider text-[#A3A096]">
                        Roster
                      </span>
                      <p className="mt-1 font-mono-tabular text-base font-bold text-[#C7A35A]">
                        {team.players_count} Players
                      </p>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<Users className="h-5 w-5" />}
              title="FRANCHISES AWAITING APPOINTMENT"
              description="Once the League Owner creates the auction room and confirms both team captains, the two competing GPL franchises will be unveiled here."
            />
          )}
        </div>
      </section>

      {/* 4. CAPTAIN SPOTLIGHT */}
      {teams.length > 0 && (
        <section className="border-b border-[#252628] py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <p className="font-condensed text-xs font-bold uppercase tracking-[0.24em] text-[#E53935]">
              03 // Leadership
            </p>
            <h2 className="mt-1 font-display text-4xl tracking-wider text-[#F2F0E9]">
              CAPTAIN SPOTLIGHT
            </h2>
            <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
              {teams.map((team) => (
                <div
                  key={team.id}
                  className="grid grid-cols-1 border border-[#2E3033] bg-[#17181A] sm:grid-cols-12"
                >
                  <div className="relative aspect-[4/4] bg-[#101112] sm:col-span-5">
                    {team.captain_profile?.photo_url ? (
                      <img
                        src={team.captain_profile.photo_url}
                        alt={team.captain_profile.full_name}
                        className="h-full w-full object-cover object-top"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center font-display text-3xl text-[#A3A096]">
                        CAP 0{team.slot_number}
                      </div>
                    )}
                    <div className="absolute top-3 left-3 inline-flex items-center gap-1 bg-[#C7A35A] px-2.5 py-0.5 font-condensed text-[10px] font-bold uppercase tracking-widest text-[#101112]">
                      <Crown className="h-3 w-3" /> Captain
                    </div>
                  </div>
                  <div className="flex flex-col justify-between p-6 sm:col-span-7">
                    <div>
                      <p className="font-condensed text-xs font-bold uppercase tracking-widest text-[#C7A35A]">
                        {team.name || `Franchise 0${team.slot_number}`}
                      </p>
                      <h3 className="mt-1 font-display text-3xl tracking-wider text-[#F2F0E9]">
                        {team.captain_profile?.full_name ?? 'Appointed Captain'}
                      </h3>
                      {team.captain_profile && (
                        <div className="mt-3 flex items-center gap-3">
                          <RoleBadge role={team.captain_profile.playing_role} />
                          <span className="font-mono text-xs text-[#A3A096]">
                            AGE {team.captain_profile.age}
                          </span>
                        </div>
                      )}
                    </div>
                    <Link
                      to={`/teams/${team.id}`}
                      className="mt-6 inline-block font-condensed text-xs font-bold uppercase tracking-widest text-[#C7A35A] hover:underline"
                    >
                      View Captain&apos;s Squad →
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 5. TOP PLAYER PURCHASES & 6. MOST EXPENSIVE PLAYERS */}
      <section className="border-b border-[#252628] py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-condensed text-xs font-bold uppercase tracking-[0.24em] text-[#C7A35A]">
                04 // Marquee Signings &amp; Draft Pool
              </p>
              <h2 className="mt-1 font-display text-4xl tracking-wider text-[#F2F0E9]">
                {soldParticipants.length > 0
                  ? 'MOST EXPENSIVE & TOP PLAYER PURCHASES'
                  : 'APPROVED PLAYER SPOTLIGHT'}
              </h2>
            </div>
            <Link
              to="/results"
              className="font-condensed text-xs font-bold uppercase tracking-[0.2em] text-[#C7A35A] hover:underline"
            >
              Complete Auction Results →
            </Link>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              <CardSkeleton />
              <CardSkeleton />
              <CardSkeleton />
            </div>
          ) : soldParticipants.length > 0 ? (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {soldParticipants.slice(0, 6).map((lot, idx) => {
                const winTeam = teams.find((t) => t.id === lot.sold_to_team_id)
                return (
                  <article
                    key={lot.id}
                    className={`overflow-hidden border bg-[#17181A] ${
                      idx === 0 ? 'border-[#C7A35A]' : 'border-[#252628]'
                    }`}
                  >
                    <div className="relative aspect-[4/3] bg-[#101112]">
                      {lot.player?.photo_url && (
                        <img
                          src={lot.player.photo_url}
                          alt={lot.player.full_name}
                          className="h-full w-full object-cover object-top"
                        />
                      )}
                      <div className="absolute top-3 left-3 bg-[#101112]/90 px-2.5 py-1 font-mono text-[11px] font-bold text-[#C7A35A]">
                        #{idx + 1} TOP BUY
                      </div>
                    </div>
                    <div className="p-5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="truncate font-display text-2xl tracking-wider text-[#F2F0E9]">
                          {lot.player?.full_name}
                        </h3>
                        {lot.player && <RoleBadge role={lot.player.playing_role} />}
                      </div>
                      <p className="mt-1 text-xs text-[#A3A096]">
                        Signed by <strong className="text-[#F2F0E9]">{winTeam?.name}</strong>
                      </p>
                      <div className="mt-4 flex items-center justify-between border-t border-[#252628] pt-3 text-xs">
                        <span className="font-condensed uppercase tracking-widest text-[#A3A096]">
                          Final Price
                        </span>
                        <span className="font-mono-tabular text-base font-bold text-[#C7A35A]">
                          {formatINR(lot.sold_price ?? 0)}
                        </span>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          ) : allPlayers.length > 0 ? (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {allPlayers.slice(0, 6).map((player) => (
                <article
                  key={player.id}
                  className="overflow-hidden border border-[#252628] bg-[#17181A]"
                >
                  <div className="relative aspect-[4/3] bg-[#101112]">
                    <img
                      src={player.photo_url}
                      alt={player.full_name}
                      className="h-full w-full object-cover object-top"
                    />
                    <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between">
                      <RoleBadge role={player.playing_role} />
                      <StatusPill status={player.status} />
                    </div>
                  </div>
                  <div className="p-5">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="font-display text-2xl tracking-wider text-[#F2F0E9]">
                        {player.full_name}
                      </h3>
                      <span className="font-mono text-xs text-[#A3A096]">
                        AGE {player.age}
                      </span>
                    </div>
                    <div className="mt-4 flex items-center justify-between border-t border-[#252628] pt-3">
                      <span className="font-condensed text-xs uppercase tracking-widest text-[#A3A096]">
                        Base Price
                      </span>
                      <span className="font-mono-tabular text-sm font-bold text-[#C7A35A]">
                        {formatINRCompact(player.base_price)}
                      </span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<Award className="h-5 w-5" />}
              title="NO APPROVED PLAYERS YET"
              description="Approved draft entrants with verified portraits and base prices will appear here once approved by the Owner."
              action={
                <Link
                  to="/auth"
                  className="bg-[#E53935] px-6 py-2.5 font-condensed text-xs font-bold uppercase tracking-widest text-[#F2F0E9]"
                >
                  Apply as a Player
                </Link>
              }
            />
          )}
        </div>
      </section>

      {/* 7. COMPLETE AUCTION RESULTS PREVIEW & 8. PLAYER ROLE STATISTICS */}
      <section className="py-16">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-7">
            <div className="flex items-end justify-between">
              <div>
                <p className="font-condensed text-xs font-bold uppercase tracking-[0.24em] text-[#C7A35A]">
                  05 // Official Ledger
                </p>
                <h2 className="mt-1 font-display text-4xl tracking-wider text-[#F2F0E9]">
                  AUCTION RESULTS &amp; HIGHLIGHTS
                </h2>
              </div>
              <Link
                to="/results"
                className="font-condensed text-xs font-bold uppercase tracking-widest text-[#C7A35A] hover:underline"
              >
                Filter All →
              </Link>
            </div>

            <div className="mt-6 space-y-2.5">
              {finishedParticipants.length > 0 ? (
                finishedParticipants.slice(0, 6).map((lot) => {
                  const winTeam = teams.find((t) => t.id === lot.sold_to_team_id)
                  return (
                    <div
                      key={lot.id}
                      className="flex items-center justify-between gap-4 border border-[#252628] bg-[#17181A] px-4 py-3 text-xs"
                    >
                      <div className="flex items-center gap-3">
                        <StatusPill status={lot.status} />
                        <span className="font-semibold text-[#F2F0E9]">
                          {lot.player?.full_name}
                        </span>
                        {winTeam && (
                          <span className="text-[#A3A096]">→ {winTeam.name}</span>
                        )}
                      </div>
                      <span className="font-mono-tabular font-bold text-[#C7A35A]">
                        {lot.sold_price ? formatINR(lot.sold_price) : `Base ${formatINR(lot.base_price)}`}
                      </span>
                    </div>
                  )
                })
              ) : events.length > 0 ? (
                events.slice(0, 5).map((evt) => (
                  <div
                    key={evt.id}
                    className="flex items-center gap-3 border border-[#252628] bg-[#17181A] px-4 py-3 text-xs text-[#F2F0E9]"
                  >
                    <Flame className="h-4 w-4 shrink-0 text-[#E53935]" />
                    <span>{evt.summary}</span>
                  </div>
                ))
              ) : (
                <div className="border border-[#252628] bg-[#17181A] p-6 text-sm text-[#A3A096]">
                  Live hammer calls, winning bids, and final draft results will appear here
                  once the tournament auction begins.
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#E53935]" />
              <p className="font-condensed text-xs font-bold uppercase tracking-[0.24em] text-[#E53935]">
                06 // Pool Analytics
              </p>
            </div>
            <h2 className="mt-1 font-display text-4xl tracking-wider text-[#F2F0E9]">
              PLAYER ROLE STATISTICS
            </h2>
            <div className="mt-6 grid grid-cols-2 gap-4">
              {(
                [
                  ['Batsmen', roleBreakdown.Batsman],
                  ['Bowlers', roleBreakdown.Bowler],
                  ['Wicket-Keepers', roleBreakdown['Wicket-Keeper']],
                  ['All-Rounders', roleBreakdown['All-Rounder']],
                ] as const
              ).map(([label, count]) => (
                <div
                  key={label}
                  className="border border-[#252628] bg-[#17181A] p-5"
                >
                  <p className="font-condensed text-xs uppercase tracking-widest text-[#A3A096]">
                    {label}
                  </p>
                  <p className="mt-2 font-display text-4xl text-[#F2F0E9]">
                    {count}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
