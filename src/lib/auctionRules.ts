import type {
  AuctionParticipant,
  AuctionRoom,
  Team,
} from '../types/gpl'

export type TournamentHeadlinePhase = 'COMING' | 'LIVE' | 'READY'

/**
 * Maps the current auction room status to the required public GPL headline.
 */
export function deriveTournamentPhase(room: AuctionRoom | null): {
  phase: TournamentHeadlinePhase
  headline: string
} {
  if (!room || room.status === 'draft' || room.status === 'setup_pending' || room.status === 'ready') {
    return { phase: 'COMING', headline: 'THE GPL AUCTION IS COMING.' }
  }
  if (room.status === 'live' || room.status === 'paused') {
    return { phase: 'LIVE', headline: 'THE GPL AUCTION IS LIVE.' }
  }
  return { phase: 'READY', headline: 'THE SQUADS ARE READY.' }
}

/**
 * Formats Indian Rupee currency cleanly in tabular scoreboard notation.
 */
export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0
  return `₹${safe.toLocaleString('en-IN')}`
}

/**
 * Compact format (e.g., ₹1.25 Cr, ₹25.0 L) for dense broadcast panels.
 */
export function formatINRCompact(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0
  if (safe >= 10_000_000) {
    return `₹${(safe / 10_000_000).toFixed(2).replace(/\.00$/, '')} Cr`
  }
  if (safe >= 100_000) {
    return `₹${(safe / 100_000).toFixed(2).replace(/\.00$/, '')} L`
  }
  return formatINR(safe)
}

/**
 * Computes dynamic min/max squad bounds from the selected participant pool
 * (which includes the 2 captains + auction pool players). Never hardcoded.
 */
export function computeSquadBounds(totalApprovedSelectedCount: number): {
  poolForBiddingCount: number
  maxPossibleEqualSquadSize: number
  recommendedMinSquadSize: number
  recommendedMaxSquadSize: number
} {
  const safeTotal = Math.max(2, totalApprovedSelectedCount)
  const poolForBiddingCount = Math.max(0, safeTotal - 2)
  const maxPossibleEqualSquadSize = Math.floor(safeTotal / 2)
  const recommendedMaxSquadSize = Math.max(2, maxPossibleEqualSquadSize)
  const recommendedMinSquadSize = Math.max(
    1,
    Math.min(recommendedMaxSquadSize, Math.max(2, Math.floor(recommendedMaxSquadSize * 0.75))),
  )
  return {
    poolForBiddingCount,
    maxPossibleEqualSquadSize,
    recommendedMinSquadSize,
    recommendedMaxSquadSize,
  }
}

/**
 * Computes the maximum bid a team can legally place right now without violating
 * squad capacity or leaving itself unable to fill remaining mandatory slots.
 */
export function calculateMaxAllowedBid(
  team: Pick<Team, 'remaining_budget' | 'players_count'>,
  room: Pick<AuctionRoom, 'min_squad_size' | 'max_squad_size'>,
  queuedParticipants: Pick<AuctionParticipant, 'id' | 'base_price' | 'status'>[],
  currentParticipantId: string | null,
): {
  maxAllowedBid: number
  slotsRemainingMax: number
  mandatorySlotsAfterThis: number
  reservedBudget: number
} {
  const slotsRemainingMax = Math.max(0, room.max_squad_size - team.players_count)
  if (slotsRemainingMax <= 0) {
    return {
      maxAllowedBid: 0,
      slotsRemainingMax: 0,
      mandatorySlotsAfterThis: 0,
      reservedBudget: team.remaining_budget,
    }
  }

  const mandatorySlotsAfterThis = Math.max(0, room.min_squad_size - (team.players_count + 1))
  if (mandatorySlotsAfterThis === 0) {
    return {
      maxAllowedBid: Math.max(0, team.remaining_budget),
      slotsRemainingMax,
      mandatorySlotsAfterThis: 0,
      reservedBudget: 0,
    }
  }

  const futureQueued = queuedParticipants.filter(
    (p) => p.status === 'queued' && p.id !== currentParticipantId,
  )
  const lowestBasePrice =
    futureQueued.length > 0
      ? Math.min(...futureQueued.map((p) => Math.max(0, p.base_price)))
      : 0

  const reservedBudget = mandatorySlotsAfterThis * lowestBasePrice
  const maxAllowedBid = Math.max(0, team.remaining_budget - reservedBudget)

  return {
    maxAllowedBid,
    slotsRemainingMax,
    mandatorySlotsAfterThis,
    reservedBudget,
  }
}

export interface BidValidationResult {
  valid: boolean
  reason?: string
}

/**
 * Client-side mirror of the PostgreSQL `place_bid` validation rules so
 * buttons and error notices respond instantaneously. Backend remains authoritative.
 */
export function validateBidPlacement(params: {
  room: AuctionRoom
  team: Team
  participant: AuctionParticipant
  bidAmount: number
  queuedParticipants: AuctionParticipant[]
}): BidValidationResult {
  const { room, team, participant, bidAmount, queuedParticipants } = params

  if (room.status !== 'live') {
    return { valid: false, reason: 'Auction is not live.' }
  }
  if (participant.status !== 'on_block' || room.current_participant_id !== participant.id) {
    return { valid: false, reason: 'Player is not currently on the auction block.' }
  }
  if (room.timer_ends_at && new Date(room.timer_ends_at).getTime() < Date.now()) {
    return { valid: false, reason: 'Bidding clock has expired.' }
  }
  if (team.players_count >= room.max_squad_size) {
    return { valid: false, reason: `Max squad size (${room.max_squad_size}) reached.` }
  }
  if (room.current_leading_team_id === team.id) {
    return { valid: false, reason: 'Your team already holds the highest bid.' }
  }
  if (room.current_leading_team_id === null) {
    const validOpening =
      bidAmount === participant.base_price ||
      (bidAmount > participant.base_price &&
        room.bid_increments.includes(bidAmount - participant.base_price))
    if (!validOpening) {
      return {
        valid: false,
        reason: `Opening bid must be ${formatINR(participant.base_price)} or plus a configured increment.`,
      }
    }
  } else if (
    bidAmount <= room.current_highest_bid ||
    !room.bid_increments.includes(bidAmount - room.current_highest_bid)
  ) {
    return {
      valid: false,
      reason: `Bid must use a configured increment above ${formatINR(room.current_highest_bid)}.`,
    }
  }
  if (bidAmount > team.remaining_budget) {
    return { valid: false, reason: 'Exceeds remaining team purse.' }
  }

  const { maxAllowedBid, reservedBudget, mandatorySlotsAfterThis } = calculateMaxAllowedBid(
    team,
    room,
    queuedParticipants,
    participant.id,
  )
  if (bidAmount > maxAllowedBid) {
    return {
      valid: false,
      reason: `Must reserve ${formatINR(reservedBudget)} for ${mandatorySlotsAfterThis} mandatory remaining slot(s).`,
    }
  }

  return { valid: true }
}

/**
 * Excludes the two appointed captains from the auction bidding pool
 * and validates that enough pool players remain for both teams' minimum squads.
 */
export function partitionRoomParticipants(params: {
  selectedProfileIds: string[]
  captain1ProfileId: string
  captain2ProfileId: string
  minSquadSize: number
  maxSquadSize: number
}): {
  valid: boolean
  poolProfileIds: string[]
  reason?: string
} {
  const { selectedProfileIds, captain1ProfileId, captain2ProfileId, minSquadSize, maxSquadSize } =
    params

  if (!captain1ProfileId || !captain2ProfileId || captain1ProfileId === captain2ProfileId) {
    return {
      valid: false,
      poolProfileIds: [],
      reason: 'Exactly two distinct approved players must be selected as captains.',
    }
  }

  if (minSquadSize < 1 || maxSquadSize < minSquadSize) {
    return {
      valid: false,
      poolProfileIds: [],
      reason: 'Invalid minimum/maximum squad size bounds.',
    }
  }

  const poolProfileIds = selectedProfileIds.filter(
    (id) => id !== captain1ProfileId && id !== captain2ProfileId,
  )

  const requiredPool = 2 * (minSquadSize - 1)
  if (poolProfileIds.length < requiredPool) {
    return {
      valid: false,
      poolProfileIds,
      reason: `Need at least ${requiredPool} non-captain players in the pool for a minimum squad size of ${minSquadSize}.`,
    }
  }

  return { valid: true, poolProfileIds }
}

/**
 * Verifies whether both franchises are configured and approved by the Owner.
 */
export function canAuctionStart(teams: Pick<Team, 'setup_completed' | 'approved_by_owner'>[]): boolean {
  if (teams.length !== 2) return false
  return teams.every((t) => t.setup_completed && t.approved_by_owner)
}
