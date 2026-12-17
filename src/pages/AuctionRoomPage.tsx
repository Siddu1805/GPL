import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Clock,
  Eye,
  FastForward,
  Gavel,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Shield,
  Square,
  Trophy,
  Users,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import {
  calculateMaxAllowedBid,
  formatINR,
  formatINRCompact,
  validateBidPlacement,
} from '../lib/auctionRules'
import { auctionService, type FullAuctionState } from '../services/auctionService'
import type { Team } from '../types/gpl'
import { GplCrest, RoleBadge, StatusPill } from '../components/brand/GplCrest'
import { ParticipantPoolList } from '../components/auction/ParticipantPoolList'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { EmptyState } from '../components/ui/EmptyState'
import { CardSkeleton } from '../components/ui/Skeleton'
import { useToast } from '../components/ui/ToastProvider'

interface HammerFlash {
  outcome: 'sold' | 'unsold'
  playerName: string
  teamName: string | null
  basePrice: number
  finalBid: number
}

export function AuctionRoomPage() {
  const { user, profile, isConfigured } = useAuth()
  const { toast } = useToast()

  const [loading, setLoading] = useState(isConfigured)
  const [state, setState] = useState<FullAuctionState | null>(null)
  const [secondsLeft, setSecondsLeft] = useState<number>(0)
  const [busy, setBusy] = useState(false)
  const [realtimeStatus, setRealtimeStatus] = useState<
    'SUBSCRIBED' | 'CHANNEL_ERROR' | 'TIMED_OUT' | 'CLOSED'
  >('SUBSCRIBED')
  const [manualFlash, setManualFlash] = useState<HammerFlash | null>(null)
  const [dismissedEventId, setDismissedEventId] = useState<string | null>(null)
  const [confirmAction, setConfirmAction] = useState<
    null | 'end' | 'close_sold' | 'mark_unsold'
  >(null)
  const expiryAttemptedForRef = useRef<string | null>(null)

  const refreshState = useCallback(async (roomId?: string) => {
    try {
      const targetId = roomId ?? (await auctionService.getLatestRoom())?.id
      if (!targetId) {
        setState(null)
        return
      }
      const full = await auctionService.getFullAuctionState(targetId)
      setState(full)
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Sync error',
        description: err instanceof Error ? err.message : undefined,
      })
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    if (!isConfigured) return
    void refreshState()
  }, [isConfigured, refreshState])

  // Real-time Supabase subscription with coalesced refresh & connection telemetry
  const roomId = state?.room.id
  useEffect(() => {
    if (!roomId) return
    const unsubscribe = auctionService.subscribeToRoom(
      roomId,
      () => {
        void refreshState(roomId)
      },
      (status) => setRealtimeStatus(status),
    )
    return unsubscribe
  }, [roomId, refreshState])

  // Synchronized countdown clock derived strictly from server timer_ends_at
  useEffect(() => {
    if (!state) return
    const { room } = state

    const updateClock = () => {
      if (room.status === 'paused') {
        setSecondsLeft(
          room.timer_paused_remaining_seconds ?? room.timer_duration_seconds,
        )
        return
      }
      if (room.status !== 'live' || !room.timer_ends_at) {
        setSecondsLeft(0)
        return
      }
      const diffMs = new Date(room.timer_ends_at).getTime() - Date.now()
      const remaining = Math.max(0, Math.ceil(diffMs / 1000))
      setSecondsLeft(remaining)

      // Server-authoritative expiry trigger: PostgreSQL verifies now() >= timer_ends_at
      const lotKey = `${room.current_participant_id ?? ''}:${room.timer_ends_at}`
      if (
        diffMs <= -400 &&
        user &&
        room.current_participant_id &&
        expiryAttemptedForRef.current !== lotKey
      ) {
        expiryAttemptedForRef.current = lotKey
        void auctionService
          .resolveExpiredLot(room.id)
          .then((res) => {
            if (res.resolved && res.outcome) {
              setManualFlash({
                outcome: res.outcome,
                playerName: res.player_name ?? 'Player',
                teamName: res.team_name ?? null,
                basePrice: Number(res.base_price ?? 0),
                finalBid: Number(res.final_bid ?? 0),
              })
              void refreshState(room.id)
            }
          })
          .catch(() => {
            // Another connected participant may have already finalized or timer extended
          })
      }
    }

    updateClock()
    const id = setInterval(updateClock, 250)
    return () => clearInterval(id)
  }, [state, user, refreshState])

  const latestEvent = state?.events[0]
  const hammerFlash: HammerFlash | null = useMemo(() => {
    if (manualFlash) return manualFlash
    if (
      latestEvent &&
      dismissedEventId !== latestEvent.id &&
      (latestEvent.event_type === 'player_sold' ||
        latestEvent.event_type === 'player_unsold') &&
      state?.room.current_participant_id === null
    ) {
      const meta = latestEvent.metadata as {
        player_name?: string
        team_name?: string
        base_price?: number
        final_bid?: number
      }
      return {
        outcome: latestEvent.event_type === 'player_sold' ? 'sold' : 'unsold',
        playerName: meta.player_name ?? 'Player',
        teamName: meta.team_name ?? null,
        basePrice: Number(meta.base_price ?? 0),
        finalBid: Number(meta.final_bid ?? 0),
      }
    }
    return null
  }, [manualFlash, latestEvent, dismissedEventId, state?.room.current_participant_id])

  const isOwner = profile?.role === 'owner'
  const myCaptainTeam = useMemo(
    () => state?.teams.find((t) => t.captain_user_id === user?.id) ?? null,
    [state?.teams, user?.id],
  )

  const currentParticipant = useMemo(
    () =>
      state?.participants.find((p) => p.id === state.room.current_participant_id) ??
      null,
    [state?.participants, state?.room.current_participant_id],
  )

  const currentBids = useMemo(() => {
    if (!state || !currentParticipant) return []
    return state.bids.filter((b) => b.participant_id === currentParticipant.id)
  }, [state, currentParticipant])

  const team1 = state?.teams.find((t) => t.slot_number === 1) ?? null
  const team2 = state?.teams.find((t) => t.slot_number === 2) ?? null
  const leadingTeam =
    state?.teams.find((t) => t.id === state.room.current_leading_team_id) ?? null

  const captainConstraints = useMemo(() => {
    if (!state || !myCaptainTeam) return null
    return calculateMaxAllowedBid(
      myCaptainTeam,
      state.room,
      state.participants,
      currentParticipant?.id ?? null,
    )
  }, [state, myCaptainTeam, currentParticipant?.id])

  const handlePlaceBid = async (amount: number) => {
    if (!state || !myCaptainTeam || !currentParticipant) return
    const check = validateBidPlacement({
      room: state.room,
      team: myCaptainTeam,
      participant: currentParticipant,
      bidAmount: amount,
      queuedParticipants: state.participants,
    })
    if (!check.valid) {
      toast({ variant: 'error', title: 'Bid Blocked', description: check.reason })
      return
    }
    setBusy(true)
    try {
      await auctionService.placeBid(state.room.id, amount)
      await refreshState(state.room.id)
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Bid Rejected',
        description: err instanceof Error ? err.message : undefined,
      })
    } finally {
      setBusy(false)
    }
  }

  const handleOwnerAction = async (
    action: () => Promise<unknown>,
    successMsg?: string,
  ) => {
    setBusy(true)
    try {
      await action()
      if (successMsg) toast({ variant: 'success', title: successMsg })
      await refreshState(state?.room.id)
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Command Failed',
        description: err instanceof Error ? err.message : undefined,
      })
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-12">
        <CardSkeleton />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      </div>
    )
  }

  if (!state) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16">
        <EmptyState
          icon={<Gavel className="h-6 w-6" />}
          title="AUCTION ARENA STANDBY"
          description="No public GPL auction room is active yet. Once the Owner creates the auction room and captains configure their franchises, the live broadcast room will open here."
          action={
            <Link
              to="/"
              className="border border-[#2E3033] bg-[#17181A] px-5 py-2.5 font-condensed text-xs font-bold uppercase tracking-widest text-[#F2F0E9]"
            >
              Back to Tournament Home
            </Link>
          }
        />
      </div>
    )
  }

  const { room, participants, events, bids } = state
  const totalPool = participants.length
  const processedCount = participants.filter(
    (p) => p.status === 'sold' || p.status === 'unsold',
  ).length
  const currentPlayerNum = currentParticipant
    ? currentParticipant.auction_order
    : processedCount
  const finishedLots = participants.filter(
    (p) => p.status === 'sold' || p.status === 'unsold',
  )

  const renderTeamPanel = (team: Team | null, slot: 1 | 2) => {
    if (!team) return null
    const isLeading = room.current_leading_team_id === team.id
    const isMyTeam = myCaptainTeam?.id === team.id

    return (
      <aside
        className={`flex flex-col justify-between border bg-[#17181A] p-5 transition-all ${
          isLeading
            ? 'border-[#C7A35A] shadow-[0_0_32px_rgba(199,163,90,0.16)]'
            : 'border-[#2E3033]'
        }`}
      >
        <div>
          <div className="flex items-center justify-between border-b border-[#252628] pb-4">
            <span className="font-condensed text-xs font-bold uppercase tracking-[0.2em] text-[#A3A096]">
              Franchise 0{slot}
            </span>
            {isLeading ? (
              <span className="bg-[#C7A35A] px-2.5 py-0.5 font-condensed text-[11px] font-bold uppercase tracking-widest text-[#101112]">
                LEADING BID
              </span>
            ) : isMyTeam ? (
              <span className="border border-[#E53935] px-2 py-0.5 font-condensed text-[10px] font-bold uppercase tracking-widest text-[#E53935]">
                YOUR TEAM
              </span>
            ) : null}
          </div>

          <div className="mt-4 flex items-center gap-4">
            {team.logo_url ? (
              <img
                src={team.logo_url}
                alt={team.name ?? `Team ${slot}`}
                className="h-16 w-16 border border-[#2E3033] bg-[#101112] object-cover"
              />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center border border-[#C7A35A]/40 bg-[#101112] font-display text-2xl text-[#C7A35A]">
                0{slot}
              </div>
            )}
            <div className="min-w-0">
              <h2 className="truncate font-display text-3xl tracking-wider text-[#F2F0E9]">
                {team.name || `Team 0${slot}`}
              </h2>
              <p className="truncate text-xs text-[#C7A35A]">
                Captain: {team.captain_profile?.full_name ?? 'Appointed'}
              </p>
            </div>
          </div>

          <div className="mt-6 space-y-3 border-t border-[#252628] pt-4">
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-condensed uppercase tracking-widest text-[#A3A096]">
                Total Purse
              </span>
              <span className="font-mono-tabular text-[#F2F0E9]">
                {formatINR(team.total_budget)}
              </span>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="font-condensed text-xs uppercase tracking-widest text-[#A3A096]">
                Remaining Purse
              </span>
              <span className="font-mono-tabular text-2xl font-bold text-[#C7A35A]">
                {formatINR(team.remaining_budget)}
              </span>
            </div>
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-condensed uppercase tracking-widest text-[#A3A096]">
                Players Purchased
              </span>
              <span className="font-mono-tabular font-bold text-[#F2F0E9]">
                {team.players_count} / {room.max_squad_size}
              </span>
            </div>
          </div>
        </div>

        {/* Squad Fill Meter */}
        <div className="mt-6 border-t border-[#252628] pt-4">
          <div className="flex justify-between font-mono text-[10px] uppercase text-[#A3A096]">
            <span>Min {room.min_squad_size}</span>
            <span>Max {room.max_squad_size}</span>
          </div>
          <div className="mt-1.5 h-2 w-full bg-[#101112]">
            <div
              className="h-full bg-[#C7A35A] transition-all"
              style={{
                width: `${Math.min(100, Math.round((team.players_count / room.max_squad_size) * 100))}%`,
              }}
            />
          </div>
          {isMyTeam && captainConstraints && (
            <p className="mt-2 font-mono text-[11px] text-[#A3A096]">
              Max Legal Bid:{' '}
              <span className="font-bold text-[#F2F0E9]">
                {formatINRCompact(captainConstraints.maxAllowedBid)}
              </span>
            </p>
          )}
        </div>
      </aside>
    )
  }

  return (
    <div className="relative z-10 mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Owner Confirmation Dialogs */}
      <ConfirmDialog
        open={confirmAction === 'end'}
        danger
        loading={busy}
        title="END GPL AUCTION?"
        description="This permanently closes the auction room and locks both team squads. Remaining queued players will not be auctioned."
        confirmLabel="End Auction"
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => {
          setConfirmAction(null)
          void handleOwnerAction(
            () => auctionService.endAuction(room.id),
            'Auction Closed & Squads Locked',
          )
        }}
      />

      <ConfirmDialog
        open={confirmAction === 'close_sold'}
        loading={busy}
        title="HAMMER PLAYER SOLD?"
        description={`Confirm final sale of ${currentParticipant?.player?.full_name ?? 'this player'} to ${leadingTeam?.name ?? 'leading team'} for ${formatINR(room.current_highest_bid)}?`}
        confirmLabel="Confirm SOLD"
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => {
          setConfirmAction(null)
          void handleOwnerAction(async () => {
            const res = await auctionService.finalizeCurrentPlayer(room.id, false)
            setManualFlash({
              outcome: res.outcome,
              playerName: res.player_name,
              teamName: res.team_name,
              basePrice: Number(res.base_price ?? currentParticipant?.base_price ?? 0),
              finalBid: res.final_bid,
            })
          })
        }}
      />

      <ConfirmDialog
        open={confirmAction === 'mark_unsold'}
        danger
        loading={busy}
        title="MARK PLAYER UNSOLD?"
        description={`Are you sure you want to close bidding and mark ${currentParticipant?.player?.full_name ?? 'this player'} as UNSOLD?${room.current_leading_team_id ? ' Warning: an active highest bid exists and will be voided.' : ''}`}
        confirmLabel="Mark UNSOLD"
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => {
          setConfirmAction(null)
          void handleOwnerAction(async () => {
            const res = await auctionService.finalizeCurrentPlayer(room.id, true)
            setManualFlash({
              outcome: res.outcome,
              playerName: res.player_name,
              teamName: null,
              basePrice: Number(res.base_price ?? currentParticipant?.base_price ?? 0),
              finalBid: 0,
            })
          })
        }}
      />

      {/* DRAMATIC SOLD / UNSOLD BROADCAST OVERLAY */}
      {hammerFlash && !currentParticipant && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs">
          <div
            className={`animate-hammer-slam w-full max-w-lg border-2 p-8 text-center shadow-2xl ${
              hammerFlash.outcome === 'sold'
                ? 'border-[#C7A35A] bg-[#17181A]'
                : 'border-[#E53935] bg-[#17181A]'
            }`}
          >
            <p className="font-condensed text-xs font-bold uppercase tracking-[0.3em] text-[#A3A096]">
              GPL Official Auction Hammer
            </p>
            <h2
              className={`mt-2 font-display text-6xl tracking-wider ${
                hammerFlash.outcome === 'sold' ? 'text-[#C7A35A]' : 'text-[#E53935]'
              }`}
            >
              {hammerFlash.outcome === 'sold' ? 'PLAYER SOLD!' : 'UNSOLD'}
            </h2>
            <p className="mt-3 font-display text-3xl tracking-wider text-[#F2F0E9]">
              {hammerFlash.playerName}
            </p>
            {hammerFlash.outcome === 'sold' ? (
              <div className="mt-6 space-y-2 border-t border-b border-[#252628] py-4">
                <p className="font-condensed text-lg font-bold uppercase tracking-[0.2em] text-[#F2F0E9]">
                  SOLD TO: {hammerFlash.teamName}
                </p>
                <p className="font-mono-tabular text-3xl font-bold text-[#C7A35A]">
                  FINAL PRICE: {formatINR(hammerFlash.finalBid)}
                </p>
              </div>
            ) : (
              <div className="mt-6 border-t border-b border-[#252628] py-4">
                <p className="font-mono-tabular text-xl font-bold text-[#A3A096]">
                  BASE PRICE: {formatINR(hammerFlash.basePrice)}
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                setManualFlash(null)
                if (latestEvent) setDismissedEventId(latestEvent.id)
              }}
              className="mt-6 bg-[#F2F0E9] px-7 py-2.5 font-condensed text-xs font-bold uppercase tracking-[0.2em] text-[#101112]"
            >
              Continue Broadcast
            </button>
          </div>
        </div>
      )}

      {/* REALTIME RECONNECT BANNER */}
      {(realtimeStatus === 'CHANNEL_ERROR' || realtimeStatus === 'TIMED_OUT') && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border border-[#E53935]/60 bg-[#E53935]/15 px-4 py-2.5 text-xs text-[#F2F0E9]">
          <span>
            Live auction stream interrupted. Attempting automatic reconnection...
          </span>
          <button
            type="button"
            onClick={() => void refreshState(room.id)}
            className="border border-[#F2F0E9]/40 bg-[#101112] px-3 py-1 font-condensed text-[11px] font-bold uppercase tracking-widest text-[#F2F0E9]"
          >
            Sync Now
          </button>
        </div>
      )}

      {/* TOP BROADCAST STATUS STRIP */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border border-[#2E3033] bg-[#17181A] px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-4">
          <GplCrest size={36} />
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <StatusPill status={room.status} />
              <span className="border border-[#2E3033] bg-[#101112] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#C7A35A]">
                PLAYER {String(currentPlayerNum).padStart(2, '0')} / {String(totalPool).padStart(2, '0')}
              </span>
            </div>
            <h1 className="mt-1 font-display text-2xl tracking-wider text-[#F2F0E9]">
              {room.title}
            </h1>
          </div>
        </div>

        {/* Synchronized Countdown Clock */}
        <div className="flex items-center gap-3">
          <div
            className={`flex items-center gap-2.5 border px-4 py-2 ${
              secondsLeft > 0 && secondsLeft <= 5 && room.status === 'live'
                ? 'border-[#E53935] bg-[#E53935]/15 text-[#E53935]'
                : 'border-[#2E3033] bg-[#101112] text-[#F2F0E9]'
            }`}
          >
            <Clock className="h-4 w-4" />
            <span className="font-mono-tabular text-2xl font-bold">
              {String(secondsLeft).padStart(2, '0')}s
            </span>
          </div>
          <Link
            to="/squads"
            className="inline-flex items-center gap-1.5 border border-[#2E3033] bg-[#101112] px-3.5 py-2.5 font-condensed text-xs font-bold uppercase tracking-widest text-[#C7A35A] hover:border-[#C7A35A]"
          >
            <Users className="h-3.5 w-3.5" />
            Squads
          </Link>
        </div>
      </div>

      {/* MAIN 3-COLUMN BROADCAST ARENA */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT: TEAM 1 */}
        <div className="order-2 lg:order-1 lg:col-span-3">
          {renderTeamPanel(team1, 1)}
        </div>

        {/* CENTER: ACTIVE PLAYER ON THE BLOCK */}
        <div className="order-1 border border-[#2E3033] bg-[#17181A] lg:order-2 lg:col-span-6">
          {currentParticipant && currentParticipant.player ? (
            <div
              key={currentParticipant.id}
              className="animate-player-reveal grid grid-cols-1 sm:grid-cols-12"
            >
              <div className="relative aspect-[4/5] bg-[#101112] sm:col-span-6">
                <img
                  src={currentParticipant.player.photo_url}
                  alt={currentParticipant.player.full_name}
                  fetchPriority="high"
                  className="h-full w-full object-cover object-top"
                />
                <div className="absolute top-3 left-3 bg-[#101112]/90 px-2.5 py-1 font-mono text-[11px] uppercase text-[#C7A35A]">
                  LOT #{String(currentParticipant.auction_order).padStart(2, '0')}
                </div>
                <div className="absolute right-3 bottom-3 left-3">
                  <div
                    className={`px-3 py-1.5 text-center font-condensed text-xs font-bold uppercase tracking-[0.22em] ${
                      room.status === 'live'
                        ? 'bg-[#E53935] text-[#F2F0E9]'
                        : 'border border-[#C7A35A] bg-[#101112]/95 text-[#C7A35A]'
                    }`}
                  >
                    {room.status === 'live'
                      ? 'UP FOR BIDDING'
                      : 'PLAYER REVEALED — AWAITING BID START'}
                  </div>
                </div>
              </div>

              <div className="flex flex-col justify-between p-6 sm:col-span-6">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <RoleBadge role={currentParticipant.player.playing_role} />
                    <StatusPill status={currentParticipant.status} />
                  </div>

                  <h2 className="mt-4 font-display text-4xl leading-none tracking-wider text-[#F2F0E9]">
                    {currentParticipant.player.full_name}
                  </h2>
                  <p className="mt-2 font-mono text-xs text-[#A3A096]">
                    AGE {currentParticipant.player.age}
                  </p>

                  <div className="mt-5 border-t border-[#252628] pt-4">
                    <p className="font-condensed text-xs uppercase tracking-widest text-[#A3A096]">
                      Base Price
                    </p>
                    <p className="mt-0.5 font-mono-tabular text-lg font-bold text-[#F2F0E9]">
                      {formatINR(currentParticipant.base_price)}
                    </p>
                  </div>

                  <div className="mt-4 border border-[#C7A35A]/40 bg-[#101112] p-4">
                    <p className="font-condensed text-xs font-bold uppercase tracking-[0.2em] text-[#C7A35A]">
                      {room.current_highest_bid > 0
                        ? 'Current Highest Bid'
                        : 'Awaiting Opening Bid'}
                    </p>
                    <p className="mt-1 font-mono-tabular text-3xl font-bold text-[#F2F0E9]">
                      {room.current_highest_bid > 0
                        ? formatINR(room.current_highest_bid)
                        : formatINR(currentParticipant.base_price)}
                    </p>
                    {leadingTeam && (
                      <p className="mt-1.5 font-condensed text-xs font-bold uppercase tracking-widest text-[#C7A35A]">
                        Leading Team: {leadingTeam.name}
                      </p>
                    )}
                  </div>
                </div>

                {/* Live Bid Controls strictly for Appointed Captains */}
                {myCaptainTeam ? (
                  <div className="mt-5 border-t border-[#252628] pt-4">
                    <p className="mb-2.5 font-condensed text-xs font-bold uppercase tracking-[0.2em] text-[#E53935]">
                      Captain Bidding Console ({myCaptainTeam.name})
                    </p>

                    {room.status !== 'live' ? (
                      <p className="border border-[#252628] bg-[#101112] px-3 py-2.5 text-xs text-[#A3A096]">
                        Bidding is locked until the Owner starts bidding on this player.
                      </p>
                    ) : room.current_leading_team_id === null ? (
                      <div className="space-y-2">
                        <button
                          type="button"
                          disabled={
                            busy ||
                            !validateBidPlacement({
                              room,
                              team: myCaptainTeam,
                              participant: currentParticipant,
                              bidAmount: currentParticipant.base_price,
                              queuedParticipants: participants,
                            }).valid
                          }
                          onClick={() => void handlePlaceBid(currentParticipant.base_price)}
                          className="w-full bg-[#E53935] py-3 font-condensed text-sm font-bold uppercase tracking-[0.2em] text-[#F2F0E9] hover:bg-[#c62828] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Bid Base Price: {formatINR(currentParticipant.base_price)}
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        {room.bid_increments.map((inc) => {
                          const nextBid = room.current_highest_bid + inc
                          const check = validateBidPlacement({
                            room,
                            team: myCaptainTeam,
                            participant: currentParticipant,
                            bidAmount: nextBid,
                            queuedParticipants: participants,
                          })
                          return (
                            <button
                              key={inc}
                              type="button"
                              disabled={busy || !check.valid}
                              title={check.reason}
                              onClick={() => void handlePlaceBid(nextBid)}
                              className="border border-[#E53935] bg-[#E53935]/15 px-3 py-2.5 text-center transition-colors hover:bg-[#E53935] disabled:cursor-not-allowed disabled:border-[#2E3033] disabled:bg-[#101112] disabled:text-[#A3A096]/40"
                            >
                              <span className="block font-mono-tabular text-xs font-bold text-[#F2F0E9]">
                                +{formatINRCompact(inc)}
                              </span>
                              <span className="block font-mono-tabular text-[10px] text-[#C7A35A]">
                                Next: {formatINR(nextBid)}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                ) : !isOwner ? (
                  <div className="mt-5 flex items-center gap-2 border-t border-[#252628] pt-4 text-xs text-[#A3A096]">
                    <Eye className="h-4 w-4 text-[#C7A35A]" />
                    <span>Spectator View-Only Broadcast Mode</span>
                  </div>
                ) : null}
              </div>
            </div>
          ) : room.status === 'completed' ? (
            <div className="flex min-h-[400px] flex-col items-center justify-center p-8 text-center">
              <GplCrest size={52} />
              <p className="mt-4 font-condensed text-xs font-bold uppercase tracking-[0.28em] text-[#C7A35A]">
                Gibbars Premier League // Official Wrap
              </p>
              <h2 className="mt-2 font-display text-4xl tracking-wider text-[#F2F0E9] sm:text-5xl">
                THE AUCTION IS COMPLETE.
              </h2>
              <p className="mt-1 font-display text-2xl tracking-wider text-[#C7A35A]">
                THE SQUADS ARE READY.
              </p>

              <div className="mt-6 grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
                {[team1, team2].filter(Boolean).map((t) => (
                  <Link
                    key={t!.id}
                    to={`/teams/${t!.id}`}
                    className="border border-[#2E3033] bg-[#101112] p-4 text-left transition-colors hover:border-[#C7A35A]"
                  >
                    <p className="font-condensed text-xs font-bold uppercase tracking-widest text-[#C7A35A]">
                      {t!.name || `Team 0${t!.slot_number}`}
                    </p>
                    <p className="mt-1 font-mono text-xs text-[#A3A096]">
                      {t!.players_count} Players • Spent{' '}
                      {formatINRCompact(t!.total_budget - t!.remaining_budget)}
                    </p>
                  </Link>
                ))}
              </div>

              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <Link
                  to="/squads"
                  className="inline-flex items-center gap-2 bg-[#C7A35A] px-5 py-2.5 font-condensed text-xs font-bold uppercase tracking-widest text-[#101112]"
                >
                  <Trophy className="h-4 w-4" />
                  Team Squads
                </Link>
                <Link
                  to="/compare"
                  className="border border-[#2E3033] bg-[#101112] px-5 py-2.5 font-condensed text-xs font-bold uppercase tracking-widest text-[#F2F0E9]"
                >
                  Compare Teams
                </Link>
                <Link
                  to="/results"
                  className="border border-[#2E3033] bg-[#101112] px-5 py-2.5 font-condensed text-xs font-bold uppercase tracking-widest text-[#F2F0E9]"
                >
                  Full Results
                </Link>
              </div>
            </div>
          ) : (
            <div className="flex min-h-[380px] flex-col items-center justify-center p-8 text-center">
              <Radio className="h-8 w-8 text-[#C7A35A]" />
              <h2 className="mt-4 font-display text-4xl tracking-wider text-[#F2F0E9]">
                {room.status === 'setup_pending'
                  ? 'AWAITING CAPTAIN TEAM SETUP'
                  : 'NEXT PLAYER STANDING BY'}
              </h2>
              <p className="mt-2 max-w-md text-sm text-[#A3A096]">
                The Owner controls when the next lot enters the auction stage.
              </p>
            </div>
          )}
        </div>

        {/* RIGHT: TEAM 2 */}
        <div className="order-3 lg:col-span-3">{renderTeamPanel(team2, 2)}</div>
      </div>

      {/* OWNER BROADCAST CONTROL CONSOLE */}
      {isOwner && (
        <div className="mt-6 border border-[#C7A35A]/60 bg-[#17181A] p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-[#C7A35A]">
              <Shield className="h-4 w-4" />
              <span className="font-condensed text-xs font-bold uppercase tracking-[0.22em]">
                Owner Auctioneer Controls
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {(room.status === 'ready' || room.status === 'paused') && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void handleOwnerAction(
                      () => auctionService.startOrResume(room.id),
                      currentParticipant ? 'Bidding Started' : 'Auction Live',
                    )
                  }
                  className="inline-flex items-center gap-1.5 bg-emerald-600 px-4 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#F2F0E9]"
                >
                  <Play className="h-3.5 w-3.5" />
                  {room.status === 'paused'
                    ? currentParticipant && room.current_highest_bid === 0
                      ? 'Start Player Bidding'
                      : 'Resume Auction'
                    : 'Start Auction'}
                </button>
              )}

              {room.status === 'live' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void handleOwnerAction(() => auctionService.pause(room.id), 'Auction Paused')
                  }
                  className="inline-flex items-center gap-1.5 bg-[#C7A35A] px-4 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#101112]"
                >
                  <Pause className="h-3.5 w-3.5" />
                  Pause
                </button>
              )}

              {currentParticipant && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void handleOwnerAction(() => auctionService.resetTimer(room.id))
                    }
                    className="inline-flex items-center gap-1.5 border border-[#2E3033] bg-[#101112] px-3.5 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#F2F0E9]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset Clock
                  </button>

                  {room.current_leading_team_id && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmAction('close_sold')}
                      className="inline-flex items-center gap-1.5 bg-[#C7A35A] px-5 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#101112]"
                    >
                      <Gavel className="h-3.5 w-3.5" />
                      Close Bidding (SOLD)
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmAction('mark_unsold')}
                    className="inline-flex items-center gap-1.5 border border-[#E53935] px-4 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#E53935]"
                  >
                    Mark UNSOLD
                  </button>
                </>
              )}

              {!currentParticipant && room.status !== 'completed' && room.status !== 'setup_pending' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void handleOwnerAction(
                      () => auctionService.advanceToNextPlayer(room.id),
                      'Next Player Presented On Stage',
                    )
                  }
                  className="inline-flex items-center gap-1.5 bg-[#E53935] px-5 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#F2F0E9]"
                >
                  <FastForward className="h-3.5 w-3.5" />
                  Next Player
                </button>
              )}

              {room.status !== 'completed' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmAction('end')}
                  className="inline-flex items-center gap-1.5 border border-[#2E3033] px-3.5 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#A3A096] hover:text-[#E53935]"
                >
                  <Square className="h-3.5 w-3.5" />
                  End Auction
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* BOTTOM SECTION: LIVE BID LOG & EVENT FEED */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="border border-[#252628] bg-[#17181A] p-5 lg:col-span-6">
          <h3 className="border-b border-[#252628] pb-3 font-display text-2xl tracking-wider text-[#F2F0E9]">
            CURRENT LOT BID LOG
          </h3>
          <div className="mt-3 max-h-56 space-y-2 overflow-y-auto">
            {currentBids.length > 0 ? (
              currentBids.map((bid) => {
                const bTeam = state.teams.find((t) => t.id === bid.team_id)
                return (
                  <div
                    key={bid.id}
                    className="flex items-center justify-between border border-[#252628] bg-[#101112] px-3.5 py-2 text-xs"
                  >
                    <span className="font-bold text-[#F2F0E9]">
                      {bTeam?.name ?? 'Franchise'}
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="font-mono-tabular font-bold text-[#C7A35A]">
                        {formatINR(bid.amount)}
                      </span>
                      <span className="font-mono text-[10px] text-[#A3A096]">
                        {new Date(bid.created_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>
                )
              })
            ) : (
              <p className="py-4 text-xs text-[#A3A096]">
                No bids recorded for the current lot yet.
              </p>
            )}
          </div>
        </div>

        <div className="border border-[#252628] bg-[#17181A] p-5 lg:col-span-6">
          <h3 className="border-b border-[#252628] pb-3 font-display text-2xl tracking-wider text-[#F2F0E9]">
            LIVE AUCTION EVENT FEED
          </h3>
          <div className="mt-3 max-h-56 space-y-2 overflow-y-auto">
            {events.slice(0, 20).map((evt) => (
              <div
                key={evt.id}
                className="flex items-center justify-between gap-3 border border-[#252628] bg-[#101112] px-3.5 py-2 text-xs"
              >
                <span className="text-[#F2F0E9]">{evt.summary}</span>
                <span className="shrink-0 font-mono text-[10px] text-[#A3A096]">
                  {new Date(evt.created_at).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* COMPLETED LOTS LEDGER */}
      {finishedLots.length > 0 && (
        <div className="mt-6 border border-[#252628] bg-[#17181A] p-5">
          <h3 className="border-b border-[#252628] pb-3 font-display text-2xl tracking-wider text-[#F2F0E9]">
            COMPLETED AUCTION LEDGER ({finishedLots.length})
          </h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#252628] font-condensed uppercase tracking-widest text-[#A3A096]">
                <tr>
                  <th className="py-2 pr-4">Lot</th>
                  <th className="py-2 pr-4">Player</th>
                  <th className="py-2 pr-4">Base Price</th>
                  <th className="py-2 pr-4">Bids</th>
                  <th className="py-2 pr-4">Outcome</th>
                  <th className="py-2 pr-4">Winning Team</th>
                  <th className="py-2 text-right">Final Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#252628]">
                {finishedLots.map((lot) => {
                  const winTeam = state.teams.find((t) => t.id === lot.sold_to_team_id)
                  const lotBids = bids.filter((b) => b.participant_id === lot.id).length
                  return (
                    <tr key={lot.id}>
                      <td className="py-2.5 pr-4 font-mono text-[#C7A35A]">
                        #{String(lot.auction_order).padStart(2, '0')}
                      </td>
                      <td className="py-2.5 pr-4 font-semibold text-[#F2F0E9]">
                        {lot.player?.full_name ?? 'Player'}
                      </td>
                      <td className="py-2.5 pr-4 font-mono-tabular text-[#A3A096]">
                        {formatINR(lot.base_price)}
                      </td>
                      <td className="py-2.5 pr-4 font-mono-tabular text-[#A3A096]">
                        {lotBids}
                      </td>
                      <td className="py-2.5 pr-4">
                        <StatusPill status={lot.status} />
                      </td>
                      <td className="py-2.5 pr-4 text-[#F2F0E9]">
                        {winTeam?.name ?? '—'}
                      </td>
                      <td className="py-2.5 text-right font-mono-tabular font-bold text-[#C7A35A]">
                        {lot.sold_price ? formatINR(lot.sold_price) : '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* FINAL AUCTION PARTICIPANT POOL */}
      <div className="mt-6">
        <ParticipantPoolList
          participants={participants}
          teams={state.teams}
          title="AUCTION DRAFT POOL"
        />
      </div>
    </div>
  )
}
