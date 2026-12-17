import { useEffect, useMemo, useState } from 'react'
import { Gavel, Search } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { formatINR } from '../lib/auctionRules'
import { PLAYING_ROLES } from '../lib/validators'
import { auctionService, type FullAuctionState } from '../services/auctionService'
import { RoleBadge, StatusPill } from '../components/brand/GplCrest'
import { EmptyState } from '../components/ui/EmptyState'
import { CardSkeleton } from '../components/ui/Skeleton'

export function AuctionResultsPage() {
  const { isConfigured } = useAuth()
  const [loading, setLoading] = useState(isConfigured)
  const [state, setState] = useState<FullAuctionState | null>(null)

  const [search, setSearch] = useState('')
  const [teamFilter, setTeamFilter] = useState('all')
  const [roleFilter, setRoleFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState<'all' | 'sold' | 'unsold'>('all')
  const [priceRange, setPriceRange] = useState<'all' | 'under5l' | '5lto15l' | 'above15l'>('all')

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

  const filtered = useMemo(() => {
    if (!state) return []
    const q = search.trim().toLowerCase()
    return state.participants.filter((p) => {
      if (p.status !== 'sold' && p.status !== 'unsold') return false
      if (statusFilter !== 'all' && p.status !== statusFilter) return false
      if (roleFilter !== 'all' && p.player?.playing_role !== roleFilter) return false
      if (teamFilter === 'unsold_none' && p.sold_to_team_id !== null) return false
      if (teamFilter !== 'all' && teamFilter !== 'unsold_none' && p.sold_to_team_id !== teamFilter) {
        return false
      }
      if (q && !(p.player?.full_name ?? '').toLowerCase().includes(q)) return false

      const effectivePrice = p.sold_price ?? p.base_price
      if (priceRange === 'under5l' && effectivePrice >= 500_000) return false
      if (priceRange === '5lto15l' && (effectivePrice < 500_000 || effectivePrice > 1_500_000)) {
        return false
      }
      if (priceRange === 'above15l' && effectivePrice <= 1_500_000) return false
      return true
    })
  }, [state, search, teamFilter, roleFilter, statusFilter, priceRange])

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-12">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    )
  }

  if (!state) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16">
        <EmptyState
          icon={<Gavel className="h-6 w-6" />}
          title="NO AUCTION RESULTS RECORDED"
          description="Sold and unsold player records will populate here as the GPL auction progresses."
        />
      </div>
    )
  }

  return (
    <div className="relative z-10 mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#252628] pb-6">
        <div>
          <p className="font-condensed text-xs font-bold uppercase tracking-[0.24em] text-[#C7A35A]">
            {state.room.title} // Official Draft Ledger
          </p>
          <h1 className="mt-1 font-display text-4xl tracking-wider text-[#F2F0E9] sm:text-5xl">
            COMPLETE AUCTION RESULTS
          </h1>
        </div>
        <StatusPill status={state.room.status} />
      </div>

      {/* Filters & Search */}
      <div className="mt-6 grid grid-cols-1 gap-3 border border-[#252628] bg-[#17181A] p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative">
          <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#A3A096]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search player name..."
            className="w-full border border-[#2E3033] bg-[#101112] py-2 pr-3 pl-9 text-xs text-[#F2F0E9] focus:border-[#C7A35A] focus:outline-none"
          />
        </div>

        <select
          value={teamFilter}
          onChange={(e) => setTeamFilter(e.target.value)}
          className="border border-[#2E3033] bg-[#101112] px-3 py-2 text-xs text-[#F2F0E9]"
        >
          <option value="all">All Teams</option>
          {state.teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name || `Team 0${t.slot_number}`}
            </option>
          ))}
          <option value="unsold_none">Unassigned (Unsold)</option>
        </select>

        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="border border-[#2E3033] bg-[#101112] px-3 py-2 text-xs text-[#F2F0E9]"
        >
          <option value="all">All Roles</option>
          {PLAYING_ROLES.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'sold' | 'unsold')}
          className="border border-[#2E3033] bg-[#101112] px-3 py-2 text-xs text-[#F2F0E9]"
        >
          <option value="all">Sold &amp; Unsold</option>
          <option value="sold">Sold Only</option>
          <option value="unsold">Unsold Only</option>
        </select>

        <select
          value={priceRange}
          onChange={(e) =>
            setPriceRange(e.target.value as 'all' | 'under5l' | '5lto15l' | 'above15l')
          }
          className="border border-[#2E3033] bg-[#101112] px-3 py-2 text-xs text-[#F2F0E9]"
        >
          <option value="all">All Price Tiers</option>
          <option value="under5l">Under ₹5,00,000</option>
          <option value="5lto15l">₹5,00,000 – ₹15,00,000</option>
          <option value="above15l">Above ₹15,00,000</option>
        </select>
      </div>

      {/* Results List */}
      <div className="mt-8">
        {filtered.length === 0 ? (
          <EmptyState
            icon={<Gavel className="h-5 w-5" />}
            title="NO MATCHING AUCTION RESULTS"
            description="Adjust your filters or wait for players to be finalized in the live auction room."
          />
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((p) => {
              const winTeam = state.teams.find((t) => t.id === p.sold_to_team_id)
              return (
                <article
                  key={p.id}
                  className="flex flex-col justify-between border border-[#2E3033] bg-[#17181A]"
                >
                  <div className="flex gap-4 p-4">
                    {p.player?.photo_url && (
                      <img
                        src={p.player.photo_url}
                        alt={p.player.full_name}
                        className="h-24 w-20 shrink-0 border border-[#2E3033] object-cover object-top"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] text-[#A3A096]">
                          LOT #{String(p.auction_order).padStart(2, '0')}
                        </span>
                        <StatusPill status={p.status} />
                      </div>
                      <h2 className="mt-1 truncate font-display text-2xl tracking-wider text-[#F2F0E9]">
                        {p.player?.full_name}
                      </h2>
                      <div className="mt-1.5">
                        {p.player && <RoleBadge role={p.player.playing_role} />}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 border-t border-[#252628] bg-[#101112] px-4 py-3 text-xs">
                    <div>
                      <span className="block font-condensed uppercase tracking-wider text-[#A3A096]">
                        Base
                      </span>
                      <span className="font-mono-tabular text-[#F2F0E9]">
                        {formatINR(p.base_price)}
                      </span>
                    </div>
                    <div>
                      <span className="block font-condensed uppercase tracking-wider text-[#A3A096]">
                        Final
                      </span>
                      <span className="font-mono-tabular font-bold text-[#C7A35A]">
                        {p.sold_price ? formatINR(p.sold_price) : 'UNSOLD'}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="block font-condensed uppercase tracking-wider text-[#A3A096]">
                        Franchise
                      </span>
                      <span className="truncate font-semibold text-[#F2F0E9]">
                        {winTeam?.name ?? '—'}
                      </span>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
