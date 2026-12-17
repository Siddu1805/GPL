import type { PlayingRole, Team, TeamMember } from '../types/gpl'

export interface RoleCounts {
  Batsman: number
  Bowler: number
  'Wicket-Keeper': number
  'All-Rounder': number
}

export interface TeamStatistics {
  totalPlayers: number
  purchasedPlayersCount: number
  roleCounts: RoleCounts
  totalSpent: number
  remainingBudget: number
  averagePurchasePrice: number
  highestPurchasePrice: number
  highestPaidMember: TeamMember | null
}

export function computeRoleCounts(members: TeamMember[]): RoleCounts {
  const counts: RoleCounts = {
    Batsman: 0,
    Bowler: 0,
    'Wicket-Keeper': 0,
    'All-Rounder': 0,
  }
  for (const m of members) {
    const role = m.player?.playing_role as PlayingRole | undefined
    if (role && role in counts) {
      counts[role]++
    }
  }
  return counts
}

export function computeTeamStatistics(
  team: Team,
  members: TeamMember[],
): TeamStatistics {
  const roleCounts = computeRoleCounts(members)
  const purchased = members.filter((m) => !m.is_captain)
  const totalSpent = team.total_budget - team.remaining_budget
  const purchasedTotal = purchased.reduce((acc, m) => acc + m.purchase_price, 0)
  const averagePurchasePrice =
    purchased.length > 0 ? Math.round(purchasedTotal / purchased.length) : 0

  let highestPaidMember: TeamMember | null = null
  let highestPurchasePrice = 0
  for (const m of purchased) {
    if (m.purchase_price >= highestPurchasePrice) {
      highestPurchasePrice = m.purchase_price
      highestPaidMember = m
    }
  }

  return {
    totalPlayers: members.length,
    purchasedPlayersCount: purchased.length,
    roleCounts,
    totalSpent,
    remainingBudget: team.remaining_budget,
    averagePurchasePrice,
    highestPurchasePrice,
    highestPaidMember,
  }
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value)
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function buildCsvContent(
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>,
): string {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ]
  return lines.join('\r\n')
}

export function downloadCsvFile(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>,
): void {
  const csv = buildCsvContent(headers, rows)
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.setAttribute('download', filename)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
