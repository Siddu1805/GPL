import { describe, expect, it } from 'vitest'
import { buildCsvContent, computeRoleCounts, computeTeamStatistics } from '../tournamentStats'
import type { Team, TeamMember } from '../../types/gpl'

const mockTeam: Team = {
  id: 'team-1',
  auction_room_id: 'room-1',
  captain_user_id: 'u1',
  slot_number: 1,
  name: 'Gibbars Royals',
  logo_url: null,
  logo_path: null,
  setup_completed: true,
  approved_by_owner: true,
  total_budget: 10_000_000,
  remaining_budget: 6_500_000,
  players_count: 3,
  created_at: '',
  updated_at: '',
}

const makeMember = (
  id: string,
  role: 'Batsman' | 'Bowler' | 'Wicket-Keeper' | 'All-Rounder',
  price: number,
  isCaptain = false,
): TeamMember => ({
  id,
  team_id: 'team-1',
  auction_room_id: 'room-1',
  player_profile_id: `p-${id}`,
  purchase_price: price,
  is_captain: isCaptain,
  acquired_at: '',
  player: {
    id: `p-${id}`,
    user_id: `u-${id}`,
    registration_id: `r-${id}`,
    full_name: `Player ${id}`,
    age: 24,
    playing_role: role,
    photo_url: 'https://example.com/p.jpg',
    photo_path: null,
    base_price: 200_000,
    status: 'sold',
    approved_by: null,
    approved_at: null,
    rejection_reason: null,
    created_at: '',
    updated_at: '',
  },
})

describe('tournamentStats', () => {
  it('computes team statistics excluding captain 0-cost from average purchase price', () => {
    const members = [
      makeMember('cap', 'All-Rounder', 0, true),
      makeMember('m1', 'Batsman', 1_500_000, false),
      makeMember('m2', 'Bowler', 2_000_000, false),
    ]
    const roles = computeRoleCounts(members)
    expect(roles['All-Rounder']).toBe(1)
    expect(roles.Batsman).toBe(1)
    expect(roles.Bowler).toBe(1)

    const stats = computeTeamStatistics(mockTeam, members)
    expect(stats.totalPlayers).toBe(3)
    expect(stats.purchasedPlayersCount).toBe(2)
    expect(stats.totalSpent).toBe(3_500_000)
    expect(stats.remainingBudget).toBe(6_500_000)
    expect(stats.averagePurchasePrice).toBe(1_750_000)
    expect(stats.highestPurchasePrice).toBe(2_000_000)
    expect(stats.highestPaidMember?.id).toBe('m2')
  })

  it('escapes CSV cells properly according to RFC 4180', () => {
    const csv = buildCsvContent(
      ['Name', 'Role', 'Price'],
      [['Sharma, "Aarav"', 'Batsman', 500000]],
    )
    expect(csv).toBe('Name,Role,Price\r\n"Sharma, ""Aarav""",Batsman,500000')
  })
})
