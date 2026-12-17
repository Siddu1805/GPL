import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, ImagePlus, Radio, ShieldCheck, Trophy, Users } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { formatINR, formatINRCompact } from '../lib/auctionRules'
import { validateTeamLogo } from '../lib/validators'
import { auctionService, type FullAuctionState } from '../services/auctionService'
import { captainService } from '../services/captainService'
import type { AuctionRoom, PlayingRole, Team, TeamMember } from '../types/gpl'
import { RoleBadge, StatusPill } from '../components/brand/GplCrest'
import { ParticipantPoolList } from '../components/auction/ParticipantPoolList'
import { EmptyState } from '../components/ui/EmptyState'
import { CardSkeleton } from '../components/ui/Skeleton'
import { useToast } from '../components/ui/ToastProvider'

export function CaptainDashboard() {
  const { user, profile } = useAuth()
  const { toast } = useToast()

  const [loading, setLoading] = useState(true)
  const [team, setTeam] = useState<Team | null>(null)
  const [room, setRoom] = useState<AuctionRoom | null>(null)
  const [members, setMembers] = useState<TeamMember[]>([])
  const [fullState, setFullState] = useState<FullAuctionState | null>(null)

  const [teamName, setTeamName] = useState('')
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [logoPreview, setLogoPreview] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const initializedRef = useRef(false)

  const loadData = useCallback(async () => {
    if (!user) return
    try {
      const res = await captainService.getMyActiveTeam(user.id)
      if (!res) {
        setTeam(null)
        setRoom(null)
        return
      }
      setTeam(res.team)
      setRoom(res.room)
      setMembers(res.members)
      if (!initializedRef.current) {
        setTeamName(res.team.name ?? '')
        if (res.team.logo_url) setLogoPreview(res.team.logo_url)
        initializedRef.current = true
      }

      const full = await auctionService.getFullAuctionState(res.room.id)
      setFullState(full)
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Unable to load captain desk',
        description: err instanceof Error ? err.message : undefined,
      })
    } finally {
      setLoading(false)
    }
  }, [user, toast])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const activeRoomId = room?.id
  useEffect(() => {
    if (!activeRoomId) return
    return auctionService.subscribeToRoom(activeRoomId, () => {
      void loadData()
    })
  }, [activeRoomId, loadData])

  const handleLogoChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const err = validateTeamLogo(file)
    if (err) {
      toast({ variant: 'error', title: 'Invalid logo file', description: err })
      return
    }
    setLogoFile(file)
    setLogoPreview(URL.createObjectURL(file))
  }

  const rivalTeam = useMemo(
    () => fullState?.teams.find((t) => t.id !== team?.id) ?? null,
    [fullState?.teams, team?.id],
  )

  const handleTeamSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!user || !team) return
    setFormError(null)
    const clean = teamName.trim()
    if (clean.length < 2) {
      setFormError('Team name must be at least 2 characters.')
      return
    }
    if (
      rivalTeam?.name &&
      rivalTeam.name.trim().toLowerCase() === clean.toLowerCase()
    ) {
      setFormError(`"${rivalTeam.name}" is already claimed by the opposing franchise. Choose a unique team name.`)
      return
    }

    setSubmitting(true)
    try {
      let logoUrl = team.logo_url
      let logoPath = team.logo_path
      if (logoFile) {
        const uploaded = await captainService.uploadTeamLogo(user.id, logoFile)
        logoUrl = uploaded.url
        logoPath = uploaded.path
      }
      await captainService.submitTeamSetup({
        teamId: team.id,
        name: clean,
        logoUrl,
        logoPath,
      })
      toast({
        variant: 'success',
        title: 'Team Identity Confirmed',
        description: 'Submitted to the League Owner for final pre-auction approval.',
      })
      await loadData()
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save team identity.'
      setFormError(msg)
      toast({
        variant: 'error',
        title: 'Unable to save team identity',
        description: msg,
      })
    } finally {
      setSubmitting(false)
    }
  }

  const roleCounts = useMemo(() => {
    const counts: Record<PlayingRole, number> = {
      Batsman: 0,
      Bowler: 0,
      'Wicket-Keeper': 0,
      'All-Rounder': 0,
    }
    for (const m of members) {
      const r = m.player?.playing_role
      if (r && r in counts) counts[r]++
    }
    return counts
  }, [members])

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-12">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    )
  }

  if (!team || !room) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16">
        <EmptyState
          icon={<Trophy className="h-6 w-6" />}
          title="NO ACTIVE FRANCHISE ASSIGNED YET"
          description="Once the GPL Owner creates an auction room and assigns you to Franchise 1 or Franchise 2, your Captain Command Desk will unlock here."
        />
      </div>
    )
  }

  const availablePoolCount =
    fullState?.participants.filter((p) => p.status === 'queued' || p.status === 'on_block').length ?? 0

  return (
    <div className="relative z-10 mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#252628] pb-6">
        <div>
          <p className="font-condensed text-xs font-bold uppercase tracking-[0.24em] text-[#C7A35A]">
            Captain Command Desk // Franchise 0{team.slot_number}
          </p>
          <h1 className="mt-1 font-display text-4xl tracking-wider text-[#F2F0E9] sm:text-5xl">
            WELCOME, CAPTAIN {profile?.full_name.toUpperCase()}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <StatusPill status={room.status} />
          <Link
            to="/auction"
            className="inline-flex items-center gap-2 bg-[#E53935] px-5 py-2.5 font-condensed text-xs font-bold uppercase tracking-[0.2em] text-[#F2F0E9] hover:bg-[#c62828]"
          >
            <Radio className="h-4 w-4" />
            Enter Auction Room
          </Link>
        </div>
      </div>

      {/* Telemetry Row */}
      <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="border border-[#252628] bg-[#17181A] p-5">
          <p className="font-condensed text-xs uppercase tracking-widest text-[#A3A096]">
            Remaining Budget
          </p>
          <p className="mt-2 font-mono-tabular text-2xl font-bold text-[#C7A35A]">
            {formatINR(team.remaining_budget)}
          </p>
        </div>
        <div className="border border-[#252628] bg-[#17181A] p-5">
          <p className="font-condensed text-xs uppercase tracking-widest text-[#A3A096]">
            Current Squad
          </p>
          <p className="mt-2 font-mono-tabular text-2xl font-bold text-[#F2F0E9]">
            {team.players_count} / {room.max_squad_size}
          </p>
        </div>
        <div className="border border-[#252628] bg-[#17181A] p-5">
          <p className="font-condensed text-xs uppercase tracking-widest text-[#A3A096]">
            Available Pool
          </p>
          <p className="mt-2 font-mono-tabular text-2xl font-bold text-[#F2F0E9]">
            {availablePoolCount} Players
          </p>
        </div>
        <div className="border border-[#252628] bg-[#17181A] p-5">
          <p className="font-condensed text-xs uppercase tracking-widest text-[#A3A096]">
            Team Identity Status
          </p>
          <p className="mt-2 font-condensed text-lg font-bold uppercase tracking-wider text-emerald-400">
            {team.approved_by_owner
              ? 'Approved By Owner'
              : team.setup_completed
                ? 'Awaiting Owner Approval'
                : 'Setup Required'}
          </p>
        </div>
      </div>

      {/* Team Identity Setup + Live Preview */}
      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        <form
          onSubmit={handleTeamSubmit}
          className="space-y-5 border border-[#2E3033] bg-[#17181A] p-7 lg:col-span-6"
        >
          <div className="flex items-center justify-between border-b border-[#252628] pb-4">
            <h2 className="font-display text-2xl tracking-wider text-[#F2F0E9]">
              TEAM IDENTITY SETUP
            </h2>
            {team.approved_by_owner && (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                <CheckCircle2 className="h-4 w-4" /> Locked &amp; Verified
              </span>
            )}
          </div>

          <div>
            <label className="block font-condensed text-xs font-bold uppercase tracking-widest text-[#A3A096]">
              Unique Team Name
            </label>
            <input
              type="text"
              required
              disabled={room.status === 'live' || room.status === 'completed'}
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              placeholder="e.g. Gibbars Strikers"
              className="mt-2 w-full border border-[#2E3033] bg-[#101112] px-4 py-3 text-sm text-[#F2F0E9] focus:border-[#C7A35A] focus:outline-none disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block font-condensed text-xs font-bold uppercase tracking-widest text-[#A3A096]">
              Team Logo (Optional)
            </label>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/svg+xml"
              disabled={room.status === 'live' || room.status === 'completed'}
              onChange={handleLogoChange}
              className="mt-2 block w-full border border-[#2E3033] bg-[#101112] p-2.5 text-xs text-[#A3A096] file:mr-4 file:border-0 file:bg-[#C7A35A] file:px-4 file:py-2 file:font-condensed file:text-xs file:font-bold file:uppercase file:text-[#101112]"
            />
          </div>

          {formError && (
            <div className="border border-[#E53935]/50 bg-[#E53935]/10 px-4 py-3 text-xs text-[#F2F0E9]">
              {formError}
            </div>
          )}

          {rivalTeam && (
            <div className="border border-[#252628] bg-[#101112] px-4 py-3 text-xs text-[#A3A096]">
              Opposing Franchise (Slot 0{rivalTeam.slot_number}):{' '}
              <strong className="text-[#F2F0E9]">
                {rivalTeam.name || 'Setup Pending'}
              </strong>{' '}
              •{' '}
              <span className="text-[#C7A35A]">
                {rivalTeam.approved_by_owner
                  ? 'Approved'
                  : rivalTeam.setup_completed
                    ? 'Awaiting Owner Approval'
                    : 'Not Submitted'}
              </span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || room.status === 'live' || room.status === 'completed'}
            className="w-full bg-[#C7A35A] py-3 font-condensed text-xs font-bold uppercase tracking-[0.2em] text-[#101112] hover:bg-[#d6b673] disabled:opacity-50"
          >
            {submitting ? 'Saving Identity...' : 'Confirm Team Identity'}
          </button>
        </form>

        {/* Preview + Role Composition */}
        <div className="space-y-6 lg:col-span-6">
          <div className="border border-[#2E3033] bg-[#17181A] p-7">
            <p className="font-condensed text-xs font-bold uppercase tracking-[0.2em] text-[#A3A096]">
              Live Franchise Card Preview
            </p>
            <div className="mt-4 flex items-center gap-5 border border-[#252628] bg-[#101112] p-5">
              {logoPreview ? (
                <img
                  src={logoPreview}
                  alt="Team logo preview"
                  className="h-20 w-20 border border-[#C7A35A]/50 object-cover"
                />
              ) : (
                <div className="flex h-20 w-20 items-center justify-center border border-dashed border-[#2E3033] text-[#A3A096]">
                  <ImagePlus className="h-6 w-6" />
                </div>
              )}
              <div>
                <p className="font-condensed text-xs uppercase tracking-widest text-[#C7A35A]">
                  Franchise 0{team.slot_number}
                </p>
                <h3 className="font-display text-3xl tracking-wider text-[#F2F0E9]">
                  {teamName || 'UNNAMED FRANCHISE'}
                </h3>
                <p className="mt-1 text-xs text-[#A3A096]">
                  Captain: {profile?.full_name} • Purse: {formatINRCompact(team.remaining_budget)}
                </p>
              </div>
            </div>
          </div>

          <div className="border border-[#252628] bg-[#17181A] p-7">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl tracking-wider text-[#F2F0E9]">
                SQUAD COMPOSITION
              </h3>
              <ShieldCheck className="h-5 w-5 text-[#C7A35A]" />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {Object.entries(roleCounts).map(([role, count]) => (
                <div key={role} className="border border-[#252628] bg-[#101112] p-3 text-center">
                  <p className="font-condensed text-[11px] uppercase tracking-wider text-[#A3A096]">
                    {role}
                  </p>
                  <p className="mt-1 font-display text-3xl text-[#F2F0E9]">{count}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Current Squad & Auction History */}
      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="border border-[#252628] bg-[#17181A] p-6 lg:col-span-7">
          <div className="flex items-center gap-2 border-b border-[#252628] pb-4">
            <Users className="h-4 w-4 text-[#C7A35A]" />
            <h3 className="font-display text-2xl tracking-wider text-[#F2F0E9]">
              CURRENT SQUAD ROSTER ({members.length})
            </h3>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {members.map((m) => (
              <div
                key={m.id}
                className="flex items-center gap-3 border border-[#252628] bg-[#101112] p-3"
              >
                {m.player?.photo_url && (
                  <img
                    src={m.player.photo_url}
                    alt={m.player.full_name}
                    className="h-12 w-12 object-cover object-top"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-[#F2F0E9]">
                    {m.player?.full_name}
                  </p>
                  <div className="mt-1 flex items-center gap-2">
                    {m.player && <RoleBadge role={m.player.playing_role} />}
                    <span className="font-mono text-[11px] text-[#C7A35A]">
                      {m.is_captain ? 'CAPTAIN' : formatINRCompact(m.purchase_price)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="border border-[#252628] bg-[#17181A] p-6 lg:col-span-5">
          <h3 className="border-b border-[#252628] pb-4 font-display text-2xl tracking-wider text-[#F2F0E9]">
            ROOM AUCTION HISTORY
          </h3>
          <div className="mt-4 max-h-72 space-y-2 overflow-y-auto">
            {(fullState?.events ?? []).map((evt) => (
              <div
                key={evt.id}
                className="border border-[#252628] bg-[#101112] px-3.5 py-2.5 text-xs text-[#F2F0E9]"
              >
                {evt.summary}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Final Auction Participant Pool */}
      <div className="mt-8">
        <ParticipantPoolList
          participants={fullState?.participants ?? []}
          teams={fullState?.teams ?? []}
        />
      </div>
    </div>
  )
}
