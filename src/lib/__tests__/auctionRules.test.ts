import { describe, expect, it } from 'vitest'
import {
  calculateMaxAllowedBid,
  canAuctionStart,
  computeSquadBounds,
  deriveTournamentPhase,
  formatINR,
  formatINRCompact,
  partitionRoomParticipants,
  validateBidPlacement,
} from '../auctionRules'
import type { AuctionParticipant, AuctionRoom, Team } from '../../types/gpl'

const baseRoom: AuctionRoom = {
  id: 'room-1',
  title: 'GPL Season 01',
  edition: '2026',
  created_by: 'owner-1',
  status: 'live',
  team_budget: 10_000_000,
  bid_increments: [100_000, 200_000, 500_000],
  min_squad_size: 4,
  max_squad_size: 6,
  selection_rules: {},
  ordering_mode: 'manual',
  timer_duration_seconds: 30,
  timer_ends_at: null,
  timer_paused_remaining_seconds: null,
  current_participant_id: 'part-1',
  current_highest_bid: 0,
  current_leading_team_id: null,
  started_at: null,
  ended_at: null,
  created_at: '',
  updated_at: '',
}

const makeTeam = (overrides: Partial<Team> = {}): Team => ({
  id: 'team-1',
  auction_room_id: 'room-1',
  captain_user_id: 'cap-1',
  slot_number: 1,
  name: 'Royal Strikers',
  logo_url: null,
  logo_path: null,
  setup_completed: true,
  approved_by_owner: true,
  total_budget: 10_000_000,
  remaining_budget: 5_000_000,
  players_count: 1,
  created_at: '',
  updated_at: '',
  ...overrides,
})

const makeParticipant = (id: string, basePrice: number, status: AuctionParticipant['status'] = 'queued'): AuctionParticipant => ({
  id,
  auction_room_id: 'room-1',
  player_profile_id: `profile-${id}`,
  auction_order: 1,
  status,
  base_price: basePrice,
  sold_price: null,
  sold_to_team_id: null,
  sold_at: null,
  created_at: '',
  updated_at: '',
})

describe('auctionRules', () => {
  it('derives public GPL tournament phase headlines accurately', () => {
    expect(deriveTournamentPhase(null).headline).toBe('THE GPL AUCTION IS COMING.')
    expect(deriveTournamentPhase({ ...baseRoom, status: 'ready' }).headline).toBe('THE GPL AUCTION IS COMING.')
    expect(deriveTournamentPhase({ ...baseRoom, status: 'live' }).headline).toBe('THE GPL AUCTION IS LIVE.')
    expect(deriveTournamentPhase({ ...baseRoom, status: 'paused' }).headline).toBe('THE GPL AUCTION IS LIVE.')
    expect(deriveTournamentPhase({ ...baseRoom, status: 'completed' }).headline).toBe('THE SQUADS ARE READY.')
  })

  it('formats INR currencies cleanly', () => {
    expect(formatINR(500000)).toBe('₹5,00,000')
    expect(formatINRCompact(15000000)).toBe('₹1.50 Cr')
    expect(formatINRCompact(500000)).toBe('₹5 L')
  })

  it('computes dynamic squad bounds based on participant count', () => {
    const bounds = computeSquadBounds(14)
    expect(bounds.poolForBiddingCount).toBe(12)
    expect(bounds.maxPossibleEqualSquadSize).toBe(7)
    expect(bounds.recommendedMaxSquadSize).toBe(7)
    expect(bounds.recommendedMinSquadSize).toBe(5)
  })

  it('reserves minimum budget for remaining mandatory squad slots', () => {
    const team = makeTeam({ remaining_budget: 2_000_000, players_count: 1 })
    const queued = [
      makeParticipant('part-1', 200_000, 'on_block'),
      makeParticipant('part-2', 300_000, 'queued'),
      makeParticipant('part-3', 500_000, 'queued'),
    ]
    // min_squad_size = 4, players_count = 1 -> after winning part-1 (players=2), needs 2 more slots at min base 300_000 = 600_000 reserve
    const calc = calculateMaxAllowedBid(team, baseRoom, queued, 'part-1')
    expect(calc.mandatorySlotsAfterThis).toBe(2)
    expect(calc.reservedBudget).toBe(600_000)
    expect(calc.maxAllowedBid).toBe(1_400_000)
  })

  it('blocks bids violating reserve, capacity, or self-outbidding', () => {
    const team = makeTeam({ remaining_budget: 2_000_000, players_count: 1 })
    const current = makeParticipant('part-1', 200_000, 'on_block')
    const queued = [current, makeParticipant('part-2', 300_000, 'queued')]

    // Valid opening bid at base price
    expect(
      validateBidPlacement({ room: baseRoom, team, participant: current, bidAmount: 200_000, queuedParticipants: queued }).valid,
    ).toBe(true)

    // Invalid: violates reserve (max allowed 1,400,000) with a valid +200,000 increment
    const tooHigh = validateBidPlacement({
      room: { ...baseRoom, current_highest_bid: 1_300_000, current_leading_team_id: 'team-2' },
      team,
      participant: current,
      bidAmount: 1_500_000,
      queuedParticipants: queued,
    })
    expect(tooHigh.valid).toBe(false)
    expect(tooHigh.reason).toContain('reserve')

    // Invalid: self outbid
    const selfBid = validateBidPlacement({
      room: { ...baseRoom, current_highest_bid: 500_000, current_leading_team_id: 'team-1' },
      team,
      participant: current,
      bidAmount: 600_000,
      queuedParticipants: queued,
    })
    expect(selfBid.valid).toBe(false)

    // Invalid: arbitrary increment not in configured room.bid_increments
    const badIncrement = validateBidPlacement({
      room: { ...baseRoom, current_highest_bid: 500_000, current_leading_team_id: 'team-2' },
      team,
      participant: current,
      bidAmount: 500_001,
      queuedParticipants: queued,
    })
    expect(badIncrement.valid).toBe(false)

    // Invalid: expired server timer
    const expiredTimer = validateBidPlacement({
      room: {
        ...baseRoom,
        current_highest_bid: 500_000,
        current_leading_team_id: 'team-2',
        timer_ends_at: new Date(Date.now() - 5000).toISOString(),
      },
      team,
      participant: current,
      bidAmount: 600_000,
      queuedParticipants: queued,
    })
    expect(expiredTimer.valid).toBe(false)

    // Invalid: max squad size reached
    const fullTeam = makeTeam({ players_count: 6 })
    expect(
      validateBidPlacement({
        room: baseRoom,
        team: fullTeam,
        participant: current,
        bidAmount: 200_000,
        queuedParticipants: queued,
      }).valid,
    ).toBe(false)
  })

  it('excludes selected captains from auction pool and enforces Stage 2 start gate', () => {
    const partition = partitionRoomParticipants({
      selectedProfileIds: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'],
      captain1ProfileId: 'p1',
      captain2ProfileId: 'p2',
      minSquadSize: 3,
      maxSquadSize: 4,
    })
    expect(partition.valid).toBe(true)
    expect(partition.poolProfileIds).toEqual(['p3', 'p4', 'p5', 'p6'])
    expect(partition.poolProfileIds).not.toContain('p1')
    expect(partition.poolProfileIds).not.toContain('p2')

    const tooFew = partitionRoomParticipants({
      selectedProfileIds: ['p1', 'p2', 'p3'],
      captain1ProfileId: 'p1',
      captain2ProfileId: 'p2',
      minSquadSize: 3,
      maxSquadSize: 4,
    })
    expect(tooFew.valid).toBe(false)

    expect(
      canAuctionStart([
        makeTeam({ setup_completed: true, approved_by_owner: false }),
        makeTeam({ id: 'team-2', slot_number: 2, setup_completed: true, approved_by_owner: true }),
      ]),
    ).toBe(false)

    expect(
      canAuctionStart([
        makeTeam({ setup_completed: true, approved_by_owner: true }),
        makeTeam({ id: 'team-2', slot_number: 2, setup_completed: true, approved_by_owner: true }),
      ]),
    ).toBe(true)
  })
})
