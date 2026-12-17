import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Download,
  Edit3,
  Gavel,
  Play,
  Pause,
  Radio,
  Shield,
  Square,
  Users,
  X,
} from 'lucide-react'
import {
  canAuctionStart,
  computeSquadBounds,
  formatINR,
  formatINRCompact,
  partitionRoomParticipants,
} from '../lib/auctionRules'
import { downloadCsvFile } from '../lib/tournamentStats'
import { PLAYING_ROLES } from '../lib/validators'
import { adminService } from '../services/adminService'
import { auctionService, type FullAuctionState } from '../services/auctionService'
import type {
  AuctionRoom,
  PlayerProfile,
  PlayerRegistration,
  PlayingRole,
} from '../types/gpl'
import { RoleBadge, StatusPill } from '../components/brand/GplCrest'
import { ParticipantPoolList } from '../components/auction/ParticipantPoolList'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { EmptyState } from '../components/ui/EmptyState'
import { CardSkeleton } from '../components/ui/Skeleton'
import { useToast } from '../components/ui/ToastProvider'

type AdminTab = 'players' | 'create_room' | 'active_room'
type PlayerFilter =
  | 'all'
  | 'pending_initial_review'
  | 'profile_completion_required'
  | 'pending_final_review'
  | 'approved'
  | 'sold'
  | 'unsold'
  | 'rejected'

export function AdminDashboard() {
  const { toast } = useToast()
  const [tab, setTab] = useState<AdminTab>('players')
  const [filter, setFilter] = useState<PlayerFilter>('all')
  const [loading, setLoading] = useState(true)

  const [registrations, setRegistrations] = useState<PlayerRegistration[]>([])
  const [profiles, setProfiles] = useState<PlayerProfile[]>([])
  const [rooms, setRooms] = useState<AuctionRoom[]>([])
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null)
  const [activeState, setActiveState] = useState<FullAuctionState | null>(null)

  // Per-profile base price inputs and inline editor
  const [basePrices, setBasePrices] = useState<Record<string, string>>({})
  const [editingProfile, setEditingProfile] = useState<PlayerProfile | null>(null)
  const [editName, setEditName] = useState('')
  const [editAge, setEditAge] = useState('')
  const [editRole, setEditRole] = useState<PlayingRole>('Batsman')
  const [editBasePrice, setEditBasePrice] = useState('')

  // Confirm reject dialog
  const [confirmReject, setConfirmReject] = useState<{
    type: 'initial' | 'final'
    id: string
    name: string
  } | null>(null)
  const [busyAction, setBusyAction] = useState(false)

  // Create Room Form State
  const [roomTitle, setRoomTitle] = useState('GPL Season 01 Auction')
  const [roomEdition, setRoomEdition] = useState('Edition 01 // 2026')
  const [teamBudget, setTeamBudget] = useState('10000000')
  const [incrementsText, setIncrementsText] = useState('50000, 100000, 200000, 500000')
  const [timerSeconds, setTimerSeconds] = useState('15')
  const [orderingMode, setOrderingMode] = useState<'manual' | 'random'>('manual')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [captain1Id, setCaptain1Id] = useState('')
  const [captain2Id, setCaptain2Id] = useState('')
  const [minSquadSize, setMinSquadSize] = useState('4')
  const [maxSquadSize, setMaxSquadSize] = useState('6')
  const [rulesNote, setRulesNote] = useState(
    'Balanced squad rule: reserve purse for mandatory minimum roster slots.',
  )
  const [showRoomPreview, setShowRoomPreview] = useState(false)

  const loadAll = useCallback(async (roomIdOverride?: string | null) => {
    setLoading(true)
    try {
      const [regs, profs, allRooms] = await Promise.all([
        adminService.listAllRegistrations(),
        adminService.listAllPlayerProfiles(),
        auctionService.listRooms(),
      ])
      setRegistrations(regs)
      setProfiles(profs)
      setRooms(allRooms)

      const defaults: Record<string, string> = {}
      for (const p of profs) {
        defaults[p.id] = p.base_price > 0 ? String(p.base_price) : '200000'
      }
      setBasePrices(defaults)

      const targetRoomId = roomIdOverride ?? selectedRoomId ?? allRooms[0]?.id ?? null
      if (targetRoomId) {
        setSelectedRoomId(targetRoomId)
        const full = await auctionService.getFullAuctionState(targetRoomId)
        setActiveState(full)
      } else {
        setActiveState(null)
      }
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Failed to load admin data',
        description: err instanceof Error ? err.message : undefined,
      })
    } finally {
      setLoading(false)
    }
  }, [toast, selectedRoomId])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  const approvedPlayers = useMemo(
    () => profiles.filter((p) => p.status === 'approved'),
    [profiles],
  )

  const bounds = useMemo(
    () => computeSquadBounds(selectedIds.length),
    [selectedIds.length],
  )

  const syncBoundsForCount = (count: number) => {
    if (count >= 2) {
      const next = computeSquadBounds(count)
      setMinSquadSize(String(next.recommendedMinSquadSize))
      setMaxSquadSize(String(next.recommendedMaxSquadSize))
    }
  }

  const profileByRegId = useMemo(() => {
    const map = new Map<string, PlayerProfile>()
    for (const p of profiles) map.set(p.registration_id, p)
    return map
  }, [profiles])

  const filteredRegistrations = useMemo(() => {
    return registrations.filter((reg) => {
      const prof = profileByRegId.get(reg.id)
      const effectiveStatus = prof?.status ?? reg.status
      if (filter === 'all') return true
      return effectiveStatus === filter
    })
  }, [registrations, profileByRegId, filter])

  const handleInitialReview = async (regId: string, approve: boolean) => {
    setBusyAction(true)
    try {
      await adminService.reviewInitialRegistration(regId, approve)
      toast({
        variant: 'success',
        title: approve ? 'Initial Registration Approved' : 'Registration Rejected',
      })
      await loadAll()
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Action failed',
        description: err instanceof Error ? err.message : undefined,
      })
    } finally {
      setBusyAction(false)
      setConfirmReject(null)
    }
  }

  const handleFinalApproval = async (prof: PlayerProfile, approve: boolean) => {
    const parsedPrice = Number.parseInt(basePrices[prof.id] || '0', 10)
    if (approve && (!Number.isFinite(parsedPrice) || parsedPrice <= 0)) {
      toast({
        variant: 'error',
        title: 'Invalid Base Price',
        description: 'Enter a positive base price in INR before approving.',
      })
      return
    }
    setBusyAction(true)
    try {
      await adminService.finalizePlayerProfile(prof.id, approve, parsedPrice)
      toast({
        variant: 'success',
        title: approve ? 'Player Approved & Base Price Saved' : 'Player Profile Rejected',
      })
      await loadAll()
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Finalization failed',
        description: err instanceof Error ? err.message : undefined,
      })
    } finally {
      setBusyAction(false)
      setConfirmReject(null)
    }
  }

  const handleSaveEdit = async () => {
    if (!editingProfile) return
    const parsedAge = Number.parseInt(editAge, 10)
    const parsedPrice = Number.parseInt(editBasePrice, 10)
    if (editName.trim().length < 2 || !Number.isInteger(parsedAge) || parsedAge < 14 || parsedAge > 65) {
      toast({ variant: 'error', title: 'Invalid player name or age (14–65).' })
      return
    }
    try {
      await adminService.updatePlayerDetails(editingProfile.id, {
        full_name: editName.trim(),
        age: parsedAge,
        playing_role: editRole,
        ...(Number.isFinite(parsedPrice) && parsedPrice >= 0
          ? { base_price: parsedPrice }
          : {}),
      })
      toast({ variant: 'success', title: 'Player details updated' })
      setEditingProfile(null)
      await loadAll()
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Update failed',
        description: err instanceof Error ? err.message : undefined,
      })
    }
  }

  const toggleParticipant = (id: string) => {
    const next = selectedIds.includes(id)
      ? selectedIds.filter((x) => x !== id)
      : [...selectedIds, id]
    if (!next.includes(id)) {
      if (captain1Id === id) setCaptain1Id('')
      if (captain2Id === id) setCaptain2Id('')
    }
    setSelectedIds(next)
    syncBoundsForCount(next.length)
  }

  const moveSelectedOrder = (id: string, dir: -1 | 1) => {
    setSelectedIds((prev) => {
      const idx = prev.indexOf(id)
      if (idx === -1) return prev
      const nextIdx = idx + dir
      if (nextIdx < 0 || nextIdx >= prev.length) return prev
      const copy = [...prev]
      const [item] = copy.splice(idx, 1)
      copy.splice(nextIdx, 0, item)
      return copy
    })
  }

  const parsedIncrements = useMemo(() => {
    return incrementsText
      .split(',')
      .map((v) => Number.parseInt(v.trim(), 10))
      .filter((n) => Number.isFinite(n) && n > 0)
  }, [incrementsText])

  const handleCreateRoom = async () => {
    const budget = Number.parseInt(teamBudget, 10)
    const minSq = Number.parseInt(minSquadSize, 10)
    const maxSq = Number.parseInt(maxSquadSize, 10)
    const timer = Number.parseInt(timerSeconds, 10)

    const partition = partitionRoomParticipants({
      selectedProfileIds: selectedIds,
      captain1ProfileId: captain1Id,
      captain2ProfileId: captain2Id,
      minSquadSize: minSq,
      maxSquadSize: maxSq,
    })
    if (!partition.valid) {
      toast({
        variant: 'error',
        title: 'Invalid Tournament Configuration',
        description: partition.reason,
      })
      return
    }
    if (!Number.isFinite(budget) || budget <= 0) {
      toast({ variant: 'error', title: 'Provide a valid positive team budget' })
      return
    }
    if (parsedIncrements.length === 0) {
      toast({ variant: 'error', title: 'Provide valid bid increments' })
      return
    }

    setBusyAction(true)
    try {
      const createdRoomId = await adminService.createAuctionRoom({
        title: roomTitle,
        edition: roomEdition,
        teamBudget: budget,
        bidIncrements: parsedIncrements,
        minSquadSize: minSq,
        maxSquadSize: maxSq,
        orderingMode,
        timerDurationSeconds: timer,
        selectionRules: { notes: rulesNote },
        captain1ProfileId: captain1Id,
        captain2ProfileId: captain2Id,
        participantProfileIds: selectedIds,
      })
      toast({
        variant: 'success',
        title: 'Auction Room Created',
        description: 'Both captains have been promoted and notified to configure their team names.',
      })
      setShowRoomPreview(false)
      setTab('active_room')
      await loadAll(createdRoomId)
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Failed to create auction room',
        description: err instanceof Error ? err.message : undefined,
      })
    } finally {
      setBusyAction(false)
    }
  }

  const handleTeamApproval = async (teamId: string, approved: boolean) => {
    try {
      await adminService.approveTeamIdentity(teamId, approved)
      toast({
        variant: 'success',
        title: approved ? 'Team Identity Approved' : 'Revision Requested',
      })
      await loadAll()
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Action failed',
        description: err instanceof Error ? err.message : undefined,
      })
    }
  }

  const handleExportRegistrations = () => {
    downloadCsvFile(
      'gpl-player-registrations.csv',
      ['Full Name', 'Email', 'Effective Status', 'Age', 'Playing Role', 'Base Price (INR)', 'Registered At'],
      registrations.map((reg) => {
        const prof = profileByRegId.get(reg.id)
        return [
          prof?.full_name ?? reg.full_name,
          reg.email,
          prof?.status ?? reg.status,
          prof?.age ?? '',
          prof?.playing_role ?? '',
          prof?.base_price ?? 0,
          reg.created_at,
        ]
      }),
    )
    toast({ variant: 'success', title: 'Exported Player Registration CSV' })
  }

  const handleExportTeamSquad = (slot: 1 | 2) => {
    if (!activeState) return
    const team = activeState.teams.find((t) => t.slot_number === slot)
    if (!team) return
    const members = activeState.teamMembers.filter((m) => m.team_id === team.id)
    downloadCsvFile(
      `gpl-team-${slot}-squad.csv`,
      ['Team Name', 'Player Name', 'Role', 'Age', 'Captain', 'Purchase Price (INR)'],
      members.map((m) => [
        team.name || `Team 0${slot}`,
        m.player?.full_name ?? '',
        m.player?.playing_role ?? '',
        m.player?.age ?? '',
        m.is_captain ? 'Yes' : 'No',
        m.purchase_price,
      ]),
    )
    toast({ variant: 'success', title: `Exported Team ${slot} Squad CSV` })
  }

  const handleExportAuctionResults = () => {
    if (!activeState) return
    downloadCsvFile(
      'gpl-auction-results.csv',
      ['Lot #', 'Player Name', 'Role', 'Base Price (INR)', 'Status', 'Winning Team', 'Final Price (INR)', 'Sold At'],
      activeState.participants.map((p) => {
        const winTeam = activeState.teams.find((t) => t.id === p.sold_to_team_id)
        return [
          p.auction_order,
          p.player?.full_name ?? '',
          p.player?.playing_role ?? '',
          p.base_price,
          p.status,
          winTeam?.name ?? '',
          p.sold_price ?? 0,
          p.sold_at ?? '',
        ]
      }),
    )
    toast({ variant: 'success', title: 'Exported Complete Auction Results CSV' })
  }

  const regStats = useMemo(() => {
    let pending = 0
    let approved = 0
    let rejected = 0
    for (const reg of registrations) {
      const st = profileByRegId.get(reg.id)?.status ?? reg.status
      if (st === 'approved' || st === 'sold' || st === 'unsold') approved++
      else if (st === 'rejected') rejected++
      else pending++
    }
    return {
      total: registrations.length,
      pending,
      approved,
      rejected,
    }
  }, [registrations, profileByRegId])

  const handleRoomControl = async (action: 'start' | 'pause' | 'end') => {
    if (!activeState) return
    try {
      if (action === 'start') await auctionService.startOrResume(activeState.room.id)
      if (action === 'pause') await auctionService.pause(activeState.room.id)
      if (action === 'end') await auctionService.endAuction(activeState.room.id)
      toast({ variant: 'success', title: `Auction ${action} executed` })
      await loadAll()
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Auction control failed',
        description: err instanceof Error ? err.message : undefined,
      })
    }
  }

  return (
    <div className="relative z-10 mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <ConfirmDialog
        open={Boolean(confirmReject)}
        danger
        loading={busyAction}
        title="CONFIRM REJECTION"
        description={`Reject ${confirmReject?.name ?? 'this applicant'}? They will be notified and blocked from the current draft pool.`}
        confirmLabel="Reject Applicant"
        onCancel={() => setConfirmReject(null)}
        onConfirm={() => {
          if (!confirmReject) return
          if (confirmReject.type === 'initial') {
            void handleInitialReview(confirmReject.id, false)
          } else {
            const prof = profiles.find((p) => p.id === confirmReject.id)
            if (prof) void handleFinalApproval(prof, false)
          }
        }}
      />

      {/* Inline Edit Modal */}
      {editingProfile && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md border border-[#2E3033] bg-[#17181A] p-6">
            <div className="flex items-center justify-between border-b border-[#252628] pb-3">
              <h3 className="font-display text-2xl tracking-wider text-[#F2F0E9]">
                EDIT PLAYER DETAILS
              </h3>
              <button
                type="button"
                onClick={() => setEditingProfile(null)}
                className="text-[#A3A096] hover:text-[#F2F0E9]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-4">
              <div>
                <label className="block font-condensed text-xs font-bold uppercase tracking-widest text-[#A3A096]">
                  Full Name
                </label>
                <input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mt-1.5 w-full border border-[#2E3033] bg-[#101112] px-3 py-2.5 text-sm text-[#F2F0E9]"
                />
              </div>
              <div>
                <label className="block font-condensed text-xs font-bold uppercase tracking-widest text-[#A3A096]">
                  Age
                </label>
                <input
                  type="number"
                  min={14}
                  max={65}
                  value={editAge}
                  onChange={(e) => setEditAge(e.target.value)}
                  className="mt-1.5 w-full border border-[#2E3033] bg-[#101112] px-3 py-2.5 text-sm text-[#F2F0E9]"
                />
              </div>
              <div>
                <label className="block font-condensed text-xs font-bold uppercase tracking-widest text-[#A3A096]">
                  Playing Role
                </label>
                <select
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value as PlayingRole)}
                  className="mt-1.5 w-full border border-[#2E3033] bg-[#101112] px-3 py-2.5 text-sm text-[#F2F0E9]"
                >
                  {PLAYING_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-condensed text-xs font-bold uppercase tracking-widest text-[#A3A096]">
                  Base Price (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  step={50000}
                  value={editBasePrice}
                  onChange={(e) => setEditBasePrice(e.target.value)}
                  className="mt-1.5 w-full border border-[#2E3033] bg-[#101112] px-3 py-2.5 font-mono-tabular text-sm text-[#F2F0E9]"
                />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditingProfile(null)}
                className="border border-[#2E3033] px-4 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#A3A096]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                className="bg-[#C7A35A] px-5 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#101112]"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Owner Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#252628] pb-6">
        <div>
          <div className="flex items-center gap-2 text-[#C7A35A]">
            <Shield className="h-4 w-4" />
            <span className="font-condensed text-xs font-bold uppercase tracking-[0.24em]">
              Central Tournament Authority
            </span>
          </div>
          <h1 className="mt-1 font-display text-4xl tracking-wider text-[#F2F0E9] sm:text-5xl">
            OWNER CONTROL DESK
          </h1>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'players', label: 'Player Management', icon: Users },
            { id: 'create_room', label: 'Configure Auction Room', icon: Gavel },
            { id: 'active_room', label: 'Active Room & Teams', icon: Radio },
          ].map((item) => {
            const Icon = item.icon
            const active = tab === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as AdminTab)}
                className={`inline-flex items-center gap-2 border px-4 py-2.5 font-condensed text-xs font-bold uppercase tracking-[0.18em] transition-colors ${
                  active
                    ? 'border-[#C7A35A] bg-[#C7A35A] text-[#101112]'
                    : 'border-[#2E3033] bg-[#17181A] text-[#A3A096] hover:text-[#F2F0E9]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Tournament Operations Telemetry */}
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        <div className="border border-[#252628] bg-[#17181A] p-4">
          <p className="font-condensed text-[11px] uppercase tracking-widest text-[#A3A096]">
            Registered
          </p>
          <p className="mt-1 font-display text-3xl text-[#F2F0E9]">{regStats.total}</p>
        </div>
        <div className="border border-[#252628] bg-[#17181A] p-4">
          <p className="font-condensed text-[11px] uppercase tracking-widest text-[#A3A096]">
            Pending
          </p>
          <p className="mt-1 font-display text-3xl text-[#C7A35A]">{regStats.pending}</p>
        </div>
        <div className="border border-[#252628] bg-[#17181A] p-4">
          <p className="font-condensed text-[11px] uppercase tracking-widest text-[#A3A096]">
            Approved
          </p>
          <p className="mt-1 font-display text-3xl text-emerald-400">{regStats.approved}</p>
        </div>
        <div className="border border-[#252628] bg-[#17181A] p-4">
          <p className="font-condensed text-[11px] uppercase tracking-widest text-[#A3A096]">
            Rejected
          </p>
          <p className="mt-1 font-display text-3xl text-[#E53935]">{regStats.rejected}</p>
        </div>
        <div className="border border-[#252628] bg-[#17181A] p-4">
          <p className="font-condensed text-[11px] uppercase tracking-widest text-[#A3A096]">
            Pool Size
          </p>
          <p className="mt-1 font-display text-3xl text-[#F2F0E9]">
            {activeState?.participants.length ?? 0}
          </p>
        </div>
        <div className="border border-[#252628] bg-[#17181A] p-4">
          <p className="font-condensed text-[11px] uppercase tracking-widest text-[#A3A096]">
            Sold
          </p>
          <p className="mt-1 font-display text-3xl text-[#C7A35A]">
            {activeState?.participants.filter((p) => p.status === 'sold').length ?? 0}
          </p>
        </div>
        <div className="border border-[#252628] bg-[#17181A] p-4">
          <p className="font-condensed text-[11px] uppercase tracking-widest text-[#A3A096]">
            Unsold
          </p>
          <p className="mt-1 font-display text-3xl text-[#A3A096]">
            {activeState?.participants.filter((p) => p.status === 'unsold').length ?? 0}
          </p>
        </div>
      </div>

      {/* TAB 1: PLAYER MANAGEMENT */}
      {tab === 'players' && (
        <div className="mt-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
            {(
              [
                ['all', 'All'],
                ['pending_initial_review', 'Pending Initial'],
                ['profile_completion_required', 'Awaiting Profile'],
                ['pending_final_review', 'Pending Final'],
                ['approved', 'Approved'],
                ['sold', 'Sold'],
                ['unsold', 'Unsold'],
                ['rejected', 'Rejected'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`border px-3 py-1.5 font-condensed text-xs font-bold uppercase tracking-widest ${
                  filter === key
                    ? 'border-[#E53935] bg-[#E53935]/15 text-[#F2F0E9]'
                    : 'border-[#252628] bg-[#17181A] text-[#A3A096] hover:text-[#F2F0E9]'
                }`}
              >
                {label}
              </button>
            ))}
            </div>
            <button
              type="button"
              onClick={handleExportRegistrations}
              className="inline-flex items-center gap-1.5 border border-[#C7A35A]/60 bg-[#C7A35A]/10 px-3.5 py-1.5 font-condensed text-xs font-bold uppercase tracking-widest text-[#C7A35A] hover:bg-[#C7A35A]/20"
            >
              <Download className="h-3.5 w-3.5" />
              Export Registrations CSV
            </button>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <CardSkeleton />
              <CardSkeleton />
            </div>
          ) : filteredRegistrations.length === 0 ? (
            <EmptyState
              icon={<Users className="h-5 w-5" />}
              title="NO REGISTRATIONS MATCH THIS FILTER"
              description="New player applications will appear here as players register through the GPL portal."
            />
          ) : (
            <div className="space-y-4">
              {filteredRegistrations.map((reg) => {
                const prof = profileByRegId.get(reg.id)
                const effectiveStatus = prof?.status ?? reg.status

                return (
                  <div
                    key={reg.id}
                    className="grid grid-cols-1 items-center gap-6 border border-[#2E3033] bg-[#17181A] p-5 lg:grid-cols-12"
                  >
                    <div className="flex items-center gap-4 lg:col-span-4">
                      {prof?.photo_url ? (
                        <img
                          src={prof.photo_url}
                          alt={prof.full_name}
                          className="h-16 w-16 shrink-0 border border-[#2E3033] object-cover object-top"
                        />
                      ) : (
                        <div className="flex h-16 w-16 shrink-0 items-center justify-center border border-[#2E3033] bg-[#101112] font-display text-xl text-[#A3A096]">
                          {reg.full_name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h3 className="truncate font-display text-2xl tracking-wider text-[#F2F0E9]">
                          {prof?.full_name ?? reg.full_name}
                        </h3>
                        <p className="truncate text-xs text-[#A3A096]">{reg.email}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <StatusPill status={effectiveStatus} />
                          {prof && <RoleBadge role={prof.playing_role} />}
                        </div>
                      </div>
                    </div>

                    <div className="lg:col-span-3">
                      {prof ? (
                        <div className="grid grid-cols-2 gap-3 text-xs">
                          <div>
                            <span className="font-condensed uppercase tracking-widest text-[#A3A096]">
                              Age
                            </span>
                            <p className="mt-0.5 font-mono-tabular text-sm font-bold text-[#F2F0E9]">
                              {prof.age}
                            </p>
                          </div>
                          <div>
                            <span className="font-condensed uppercase tracking-widest text-[#A3A096]">
                              Base Price
                            </span>
                            <p className="mt-0.5 font-mono-tabular text-sm font-bold text-[#C7A35A]">
                              {prof.base_price > 0
                                ? formatINRCompact(prof.base_price)
                                : 'Unassigned'}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-[#A3A096]">
                          {reg.status === 'pending_initial_review'
                            ? 'Awaiting initial registration approval.'
                            : reg.status === 'profile_completion_required'
                              ? 'Approved initially; awaiting player photo & role.'
                              : 'No profile submitted.'}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2.5 lg:col-span-5">
                      {reg.status === 'pending_initial_review' && (
                        <>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleInitialReview(reg.id, true)}
                            className="inline-flex items-center gap-1.5 bg-emerald-600 px-4 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#F2F0E9] hover:bg-emerald-500"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Approve Initial
                          </button>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() =>
                              setConfirmReject({
                                type: 'initial',
                                id: reg.id,
                                name: reg.full_name,
                              })
                            }
                            className="inline-flex items-center gap-1.5 border border-[#E53935]/50 px-4 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#E53935] hover:bg-[#E53935]/10"
                          >
                            <X className="h-3.5 w-3.5" />
                            Reject
                          </button>
                        </>
                      )}

                      {reg.status === 'profile_completion_required' && !prof && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await adminService.sendProfileCompletionReminder(reg.id)
                              toast({
                                variant: 'success',
                                title: 'Profile Reminder Sent',
                                description: `Notification queued for ${reg.full_name}.`,
                              })
                            } catch (err) {
                              toast({
                                variant: 'error',
                                title: 'Reminder failed',
                                description: err instanceof Error ? err.message : undefined,
                              })
                            }
                          }}
                          className="border border-[#C7A35A]/60 bg-[#C7A35A]/10 px-3 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#C7A35A] hover:bg-[#C7A35A]/20"
                        >
                          Send Profile Reminder
                        </button>
                      )}

                      {prof && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingProfile(prof)
                            setEditName(prof.full_name)
                            setEditAge(String(prof.age))
                            setEditRole(prof.playing_role)
                            setEditBasePrice(String(prof.base_price))
                          }}
                          className="inline-flex items-center gap-1 border border-[#2E3033] bg-[#101112] px-3 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#A3A096] hover:text-[#F2F0E9]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                      )}

                      {prof && prof.status === 'pending_final_review' && (
                        <>
                          <input
                            type="number"
                            min={10000}
                            step={50000}
                            value={basePrices[prof.id] ?? '200000'}
                            onChange={(e) =>
                              setBasePrices((prev) => ({
                                ...prev,
                                [prof.id]: e.target.value,
                              }))
                            }
                            aria-label="Base price in INR"
                            className="w-32 border border-[#2E3033] bg-[#101112] px-3 py-2 font-mono-tabular text-xs text-[#F2F0E9]"
                          />
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleFinalApproval(prof, true)}
                            className="bg-[#C7A35A] px-4 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#101112] hover:bg-[#d6b673]"
                          >
                            Approve &amp; Set Price
                          </button>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() =>
                              setConfirmReject({
                                type: 'final',
                                id: prof.id,
                                name: prof.full_name,
                              })
                            }
                            className="border border-[#E53935]/50 px-3 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#E53935]"
                          >
                            Reject
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CREATE AUCTION ROOM */}
      {tab === 'create_room' && (
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-6 border border-[#2E3033] bg-[#17181A] p-7 lg:col-span-7">
            <h2 className="font-display text-3xl tracking-wider text-[#F2F0E9]">
              TOURNAMENT &amp; AUCTION RULES
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block font-condensed text-xs font-bold uppercase tracking-widest text-[#A3A096]">
                  Auction Title
                </label>
                <input
                  value={roomTitle}
                  onChange={(e) => setRoomTitle(e.target.value)}
                  className="mt-2 w-full border border-[#2E3033] bg-[#101112] px-3.5 py-2.5 text-sm text-[#F2F0E9]"
                />
              </div>
              <div>
                <label className="block font-condensed text-xs font-bold uppercase tracking-widest text-[#A3A096]">
                  Edition Label
                </label>
                <input
                  value={roomEdition}
                  onChange={(e) => setRoomEdition(e.target.value)}
                  className="mt-2 w-full border border-[#2E3033] bg-[#101112] px-3.5 py-2.5 text-sm text-[#F2F0E9]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="block font-condensed text-xs font-bold uppercase tracking-widest text-[#A3A096]">
                  Budget Per Team (₹)
                </label>
                <input
                  type="number"
                  value={teamBudget}
                  onChange={(e) => setTeamBudget(e.target.value)}
                  className="mt-2 w-full border border-[#2E3033] bg-[#101112] px-3.5 py-2.5 font-mono-tabular text-sm text-[#F2F0E9]"
                />
              </div>
              <div>
                <label className="block font-condensed text-xs font-bold uppercase tracking-widest text-[#A3A096]">
                  Timer Clock (Sec)
                </label>
                <input
                  type="number"
                  min={10}
                  max={180}
                  value={timerSeconds}
                  onChange={(e) => setTimerSeconds(e.target.value)}
                  className="mt-2 w-full border border-[#2E3033] bg-[#101112] px-3.5 py-2.5 font-mono-tabular text-sm text-[#F2F0E9]"
                />
              </div>
              <div>
                <label className="block font-condensed text-xs font-bold uppercase tracking-widest text-[#A3A096]">
                  Player Ordering
                </label>
                <select
                  value={orderingMode}
                  onChange={(e) => setOrderingMode(e.target.value as 'manual' | 'random')}
                  className="mt-2 w-full border border-[#2E3033] bg-[#101112] px-3.5 py-2.5 text-sm text-[#F2F0E9]"
                >
                  <option value="manual">Manual Order</option>
                  <option value="random">Random Shuffle</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block font-condensed text-xs font-bold uppercase tracking-widest text-[#A3A096]">
                Bid Increments (comma-separated ₹)
              </label>
              <input
                value={incrementsText}
                onChange={(e) => setIncrementsText(e.target.value)}
                className="mt-2 w-full border border-[#2E3033] bg-[#101112] px-3.5 py-2.5 font-mono-tabular text-sm text-[#F2F0E9]"
              />
            </div>

            {/* Dynamic Squad Size Derived from Approved Selection */}
            <div className="border border-[#252628] bg-[#101112] p-4">
              <div className="flex items-center justify-between">
                <p className="font-condensed text-xs font-bold uppercase tracking-widest text-[#C7A35A]">
                  Dynamic Squad Bounds ({selectedIds.length} Selected Participants)
                </p>
                <span className="font-mono text-[11px] text-[#A3A096]">
                  Auction Pool: {bounds.poolForBiddingCount} + 2 Captains
                </span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#A3A096]">Min Squad Size</label>
                  <input
                    type="number"
                    min={1}
                    max={bounds.maxPossibleEqualSquadSize || 1}
                    value={minSquadSize}
                    onChange={(e) => setMinSquadSize(e.target.value)}
                    className="mt-1 w-full border border-[#2E3033] bg-[#17181A] px-3 py-2 font-mono-tabular text-sm text-[#F2F0E9]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A3A096]">Max Squad Size</label>
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, selectedIds.length - 1)}
                    value={maxSquadSize}
                    onChange={(e) => setMaxSquadSize(e.target.value)}
                    className="mt-1 w-full border border-[#2E3033] bg-[#17181A] px-3 py-2 font-mono-tabular text-sm text-[#F2F0E9]"
                  />
                </div>
              </div>
              <input
                value={rulesNote}
                onChange={(e) => setRulesNote(e.target.value)}
                placeholder="Selection rules summary..."
                className="mt-3 w-full border border-[#2E3033] bg-[#17181A] px-3 py-2 text-xs text-[#A3A096]"
              />
            </div>

            {/* Captain Selection */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block font-condensed text-xs font-bold uppercase tracking-widest text-[#C7A35A]">
                  Team 1 Captain (Excluded From Pool)
                </label>
                <select
                  value={captain1Id}
                  onChange={(e) => {
                    const id = e.target.value
                    setCaptain1Id(id)
                    if (id && !selectedIds.includes(id)) {
                      const next = [...selectedIds, id]
                      setSelectedIds(next)
                      syncBoundsForCount(next.length)
                    }
                  }}
                  className="mt-2 w-full border border-[#2E3033] bg-[#101112] px-3.5 py-2.5 text-sm text-[#F2F0E9]"
                >
                  <option value="">Select Captain 1...</option>
                  {approvedPlayers
                    .filter((p) => p.id !== captain2Id)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.full_name} ({p.playing_role})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block font-condensed text-xs font-bold uppercase tracking-widest text-[#E53935]">
                  Team 2 Captain (Excluded From Pool)
                </label>
                <select
                  value={captain2Id}
                  onChange={(e) => {
                    const id = e.target.value
                    setCaptain2Id(id)
                    if (id && !selectedIds.includes(id)) {
                      const next = [...selectedIds, id]
                      setSelectedIds(next)
                      syncBoundsForCount(next.length)
                    }
                  }}
                  className="mt-2 w-full border border-[#2E3033] bg-[#101112] px-3.5 py-2.5 text-sm text-[#F2F0E9]"
                >
                  <option value="">Select Captain 2...</option>
                  {approvedPlayers
                    .filter((p) => p.id !== captain1Id)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.full_name} ({p.playing_role})
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowRoomPreview((v) => !v)}
              className="w-full border border-[#C7A35A] bg-[#C7A35A]/10 py-3 font-condensed text-xs font-bold uppercase tracking-[0.2em] text-[#C7A35A] hover:bg-[#C7A35A]/20"
            >
              {showRoomPreview ? 'Hide Pre-Auction Preview' : 'Review Tournament Preview'}
            </button>

            {showRoomPreview && (
              <div className="border border-[#C7A35A] bg-[#101112] p-5">
                <h3 className="font-display text-2xl tracking-wider text-[#F2F0E9]">
                  PRE-AUCTION CONFIGURATION PREVIEW
                </h3>
                <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <dt className="text-[#A3A096]">Title &amp; Edition</dt>
                    <dd className="font-bold text-[#F2F0E9]">
                      {roomTitle} ({roomEdition})
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#A3A096]">Purse Per Franchise</dt>
                    <dd className="font-mono-tabular font-bold text-[#C7A35A]">
                      {formatINR(Number.parseInt(teamBudget || '0', 10))}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#A3A096]">Team 1 Captain</dt>
                    <dd className="font-bold text-[#F2F0E9]">
                      {approvedPlayers.find((p) => p.id === captain1Id)?.full_name || 'Unselected'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#A3A096]">Team 2 Captain</dt>
                    <dd className="font-bold text-[#F2F0E9]">
                      {approvedPlayers.find((p) => p.id === captain2Id)?.full_name || 'Unselected'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#A3A096]">Bidding Pool Size</dt>
                    <dd className="font-mono-tabular font-bold text-[#F2F0E9]">
                      {Math.max(0, selectedIds.length - (captain1Id ? 1 : 0) - (captain2Id ? 1 : 0))} Players
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#A3A096]">Squad Window</dt>
                    <dd className="font-mono-tabular font-bold text-[#F2F0E9]">
                      {minSquadSize} – {maxSquadSize} Players / Team
                    </dd>
                  </div>
                </dl>

                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleCreateRoom()}
                  className="mt-5 w-full bg-[#E53935] py-3.5 font-condensed text-xs font-bold uppercase tracking-[0.22em] text-[#F2F0E9] hover:bg-[#c62828] disabled:opacity-50"
                >
                  {busyAction ? 'Creating Auction Room...' : 'Confirm & Create GPL Auction Room'}
                </button>
              </div>
            )}
          </div>

          {/* Right Panel: Select & Order Approved Players */}
          <div className="border border-[#2E3033] bg-[#17181A] p-7 lg:col-span-5">
            <div className="flex items-center justify-between border-b border-[#252628] pb-4">
              <div>
                <h2 className="font-display text-2xl tracking-wider text-[#F2F0E9]">
                  APPROVED POOL ({approvedPlayers.length})
                </h2>
                <p className="text-xs text-[#A3A096]">
                  Select participants and set draft order
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const next =
                    selectedIds.length === approvedPlayers.length
                      ? []
                      : approvedPlayers.map((p) => p.id)
                  setSelectedIds(next)
                  syncBoundsForCount(next.length)
                }}
                className="border border-[#2E3033] px-3 py-1.5 font-condensed text-[11px] font-bold uppercase tracking-widest text-[#C7A35A]"
              >
                {selectedIds.length === approvedPlayers.length ? 'Clear' : 'Select All'}
              </button>
            </div>

            <div className="mt-4 max-h-[540px] space-y-2.5 overflow-y-auto pr-1">
              {approvedPlayers.map((player) => {
                const isSelected = selectedIds.includes(player.id)
                const isCaptain = player.id === captain1Id || player.id === captain2Id
                return (
                  <div
                    key={player.id}
                    className={`flex items-center justify-between gap-3 border p-3 ${
                      isSelected
                        ? 'border-[#C7A35A]/60 bg-[#101112]'
                        : 'border-[#252628] bg-[#101112]/50'
                    }`}
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleParticipant(player.id)}
                        className="h-4 w-4 accent-[#C7A35A]"
                      />
                      <img
                        src={player.photo_url}
                        alt={player.full_name}
                        className="h-10 w-10 object-cover object-top"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#F2F0E9]">
                          {player.full_name}{' '}
                          {isCaptain && (
                            <span className="ml-1 font-mono text-[10px] text-[#C7A35A]">
                              [CAPTAIN • EXCLUDED FROM POOL]
                            </span>
                          )}
                        </p>
                        <p className="font-mono text-[11px] text-[#A3A096]">
                          {player.playing_role} • {formatINRCompact(player.base_price)}
                        </p>
                      </div>
                    </label>

                    {isSelected && orderingMode === 'manual' && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveSelectedOrder(player.id, -1)}
                          className="border border-[#252628] p-1 text-[#A3A096] hover:text-[#F2F0E9]"
                          title="Move up"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveSelectedOrder(player.id, 1)}
                          className="border border-[#252628] p-1 text-[#A3A096] hover:text-[#F2F0E9]"
                          title="Move down"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ACTIVE ROOM & TEAM APPROVALS */}
      {tab === 'active_room' && (
        <div className="mt-8 space-y-8">
          {rooms.length > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border border-[#252628] bg-[#17181A] px-5 py-3">
              <span className="font-condensed text-xs font-bold uppercase tracking-widest text-[#A3A096]">
                Select Auction Room ({rooms.length})
              </span>
              <select
                value={activeState?.room.id ?? ''}
                onChange={(e) => {
                  const nextId = e.target.value
                  setSelectedRoomId(nextId)
                  void loadAll(nextId)
                }}
                className="border border-[#2E3033] bg-[#101112] px-3 py-1.5 text-xs text-[#F2F0E9]"
              >
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title} ({r.edition}) — {r.status.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>
          )}

          {!activeState ? (
            <EmptyState
              icon={<Gavel className="h-5 w-5" />}
              title="NO AUCTION ROOM CONFIGURED"
              description="Create a GPL auction room in the Configuration tab once you have approved participating players."
            />
          ) : (
            <>
              {/* Room Status & Controls */}
              <div className="flex flex-wrap items-center justify-between gap-4 border border-[#2E3033] bg-[#17181A] p-6">
                <div>
                  <div className="flex items-center gap-3">
                    <StatusPill status={activeState.room.status} />
                    <span className="font-mono text-xs text-[#C7A35A]">
                      {activeState.room.edition}
                    </span>
                  </div>
                  <h2 className="mt-2 font-display text-3xl tracking-wider text-[#F2F0E9]">
                    {activeState.room.title}
                  </h2>
                  <p className="mt-1 font-mono text-[11px] text-[#A3A096]">
                    Budget: {formatINRCompact(activeState.room.team_budget)} • Squad:{' '}
                    {activeState.room.min_squad_size}–{activeState.room.max_squad_size} Players • Pool:{' '}
                    {activeState.participants.length} Players
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {(activeState.room.status === 'ready' ||
                    activeState.room.status === 'paused') &&
                    (activeState.room.status === 'paused' ||
                      canAuctionStart(activeState.teams)) && (
                    <button
                      type="button"
                      onClick={() => void handleRoomControl('start')}
                      className="inline-flex items-center gap-2 bg-emerald-600 px-5 py-2.5 font-condensed text-xs font-bold uppercase tracking-widest text-[#F2F0E9]"
                    >
                      <Play className="h-4 w-4" />
                      {activeState.room.status === 'paused' ? 'Resume Auction' : 'Start Auction'}
                    </button>
                  )}

                  {activeState.room.status === 'live' && (
                    <button
                      type="button"
                      onClick={() => void handleRoomControl('pause')}
                      className="inline-flex items-center gap-2 bg-[#C7A35A] px-5 py-2.5 font-condensed text-xs font-bold uppercase tracking-widest text-[#101112]"
                    >
                      <Pause className="h-4 w-4" />
                      Pause
                    </button>
                  )}

                  {activeState.room.status !== 'completed' && (
                    <button
                      type="button"
                      onClick={() => void handleRoomControl('end')}
                      className="inline-flex items-center gap-2 border border-[#E53935] px-4 py-2.5 font-condensed text-xs font-bold uppercase tracking-widest text-[#E53935]"
                    >
                      <Square className="h-3.5 w-3.5" />
                      End Auction
                    </button>
                  )}

                  <Link
                    to="/auction"
                    className="inline-flex items-center gap-2 bg-[#E53935] px-5 py-2.5 font-condensed text-xs font-bold uppercase tracking-widest text-[#F2F0E9]"
                  >
                    <Radio className="h-4 w-4" />
                    Open Broadcast Console
                  </Link>
                </div>
              </div>

              {/* Pre-Start Readiness Checklist */}
              {activeState.room.status === 'setup_pending' && (
                <div className="border border-[#C7A35A]/50 bg-[#17181A] p-5">
                  <p className="font-condensed text-xs font-bold uppercase tracking-[0.2em] text-[#C7A35A]">
                    Pre-Start Gate // Auction Locked Until Both Teams Are Configured &amp; Approved
                  </p>
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {activeState.teams.map((t) => (
                      <div
                        key={t.id}
                        className="flex items-center gap-2 border border-[#252628] bg-[#101112] px-3.5 py-2.5 text-xs"
                      >
                        <CheckCircle2
                          className={`h-4 w-4 shrink-0 ${
                            t.setup_completed && t.approved_by_owner
                              ? 'text-emerald-400'
                              : 'text-[#A3A096]/40'
                          }`}
                        />
                        <span className="text-[#F2F0E9]">
                          Franchise 0{t.slot_number}:{' '}
                          {t.approved_by_owner
                            ? 'Approved'
                            : t.setup_completed
                              ? 'Review Team Setup'
                              : 'Waiting on Captain'}
                        </span>
                      </div>
                    ))}
                    <div className="flex items-center gap-2 border border-[#252628] bg-[#101112] px-3.5 py-2.5 text-xs">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                      <span className="text-[#F2F0E9]">
                        Auction Pool: {activeState.participants.length} Players Ready
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Team Identities Verification */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                {activeState.teams.map((team) => (
                  <div
                    key={team.id}
                    className="border border-[#2E3033] bg-[#17181A] p-6"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-center gap-4">
                        {team.logo_url ? (
                          <img
                            src={team.logo_url}
                            alt={team.name ?? ''}
                            className="h-14 w-14 border border-[#2E3033] object-cover"
                          />
                        ) : (
                          <div className="flex h-14 w-14 items-center justify-center border border-[#2E3033] bg-[#101112] font-display text-2xl text-[#C7A35A]">
                            0{team.slot_number}
                          </div>
                        )}
                        <div>
                          <p className="font-condensed text-xs uppercase tracking-widest text-[#A3A096]">
                            Slot 0{team.slot_number} • Captain:{' '}
                            {team.captain_profile?.full_name ?? 'Assigned'}
                          </p>
                          <h3 className="font-display text-2xl tracking-wider text-[#F2F0E9]">
                            {team.name || 'Awaiting Captain Setup'}
                          </h3>
                        </div>
                      </div>
                      <span
                        className={`border px-2.5 py-1 font-condensed text-[11px] font-bold uppercase tracking-widest ${
                          team.approved_by_owner
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                            : 'border-[#C7A35A]/40 bg-[#C7A35A]/10 text-[#C7A35A]'
                        }`}
                      >
                        {team.approved_by_owner
                          ? 'Approved'
                          : team.setup_completed
                            ? 'Needs Owner Approval'
                            : 'Captain Setup Pending'}
                      </span>
                    </div>

                    {team.setup_completed && (
                      <div className="mt-5 flex gap-3 border-t border-[#252628] pt-4">
                        <button
                          type="button"
                          onClick={() => void handleTeamApproval(team.id, true)}
                          className="bg-emerald-600 px-4 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#F2F0E9]"
                        >
                          Approve Team Name
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleTeamApproval(team.id, false)}
                          className="border border-[#2E3033] px-4 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#A3A096]"
                        >
                          Request Revision
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Final Auction Participant Pool */}
              <ParticipantPoolList
                participants={activeState.participants}
                teams={activeState.teams}
              />

              {/* Stage 4 Final Analytics & CSV Exports */}
              <div className="border border-[#C7A35A]/40 bg-[#17181A] p-6">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#252628] pb-4">
                  <div>
                    <h3 className="font-display text-2xl tracking-wider text-[#F2F0E9]">
                      FRANCHISE BUDGETS &amp; CSV EXPORTS
                    </h3>
                    <p className="text-xs text-[#A3A096]">
                      Download official tournament reports directly from live Supabase records
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleExportTeamSquad(1)}
                      className="inline-flex items-center gap-1.5 border border-[#2E3033] bg-[#101112] px-3.5 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#F2F0E9] hover:border-[#C7A35A]"
                    >
                      <Download className="h-3.5 w-3.5 text-[#C7A35A]" />
                      Team 1 Squad CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportTeamSquad(2)}
                      className="inline-flex items-center gap-1.5 border border-[#2E3033] bg-[#101112] px-3.5 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#F2F0E9] hover:border-[#C7A35A]"
                    >
                      <Download className="h-3.5 w-3.5 text-[#C7A35A]" />
                      Team 2 Squad CSV
                    </button>
                    <button
                      type="button"
                      onClick={handleExportAuctionResults}
                      className="inline-flex items-center gap-1.5 border border-[#2E3033] bg-[#101112] px-3.5 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#F2F0E9] hover:border-[#C7A35A]"
                    >
                      <Download className="h-3.5 w-3.5 text-[#E53935]" />
                      Auction Results CSV
                    </button>
                    <button
                      type="button"
                      onClick={handleExportRegistrations}
                      className="inline-flex items-center gap-1.5 border border-[#2E3033] bg-[#101112] px-3.5 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#F2F0E9] hover:border-[#C7A35A]"
                    >
                      <Download className="h-3.5 w-3.5 text-[#C7A35A]" />
                      Registrations CSV
                    </button>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {activeState.teams.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between border border-[#252628] bg-[#101112] p-4 text-xs"
                    >
                      <div>
                        <p className="font-condensed font-bold uppercase tracking-widest text-[#C7A35A]">
                          {t.name || `Team 0${t.slot_number}`}
                        </p>
                        <p className="mt-1 text-[#A3A096]">
                          Spent: <strong className="text-[#E53935]">{formatINR(t.total_budget - t.remaining_budget)}</strong>
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-condensed uppercase tracking-widest text-[#A3A096]">
                          Remaining
                        </p>
                        <p className="mt-1 font-mono-tabular text-base font-bold text-[#F2F0E9]">
                          {formatINR(t.remaining_budget)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Complete Auction History */}
              <div className="border border-[#252628] bg-[#17181A] p-6">
                <h3 className="font-display text-2xl tracking-wider text-[#F2F0E9]">
                  AUCTION AUDIT HISTORY
                </h3>
                <div className="mt-4 max-h-72 space-y-2 overflow-y-auto">
                  {activeState.events.map((evt) => (
                    <div
                      key={evt.id}
                      className="flex items-center justify-between border border-[#252628] bg-[#101112] px-4 py-2.5 text-xs"
                    >
                      <span className="text-[#F2F0E9]">{evt.summary}</span>
                      <span className="font-mono text-[#A3A096]">
                        {new Date(evt.created_at).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
