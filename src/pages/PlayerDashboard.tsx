import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  CheckCircle2,
  Clock,
  ImagePlus,
  ShieldAlert,
  Sparkles,
  Trophy,
  UserCheck,
  X,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { formatINR } from '../lib/auctionRules'
import {
  PLAYING_ROLES,
  validatePlayerPhoto,
  validatePlayerProfileInput,
} from '../lib/validators'
import { playerService } from '../services/playerService'
import type {
  PlayerProfile,
  PlayerRegistration,
  PlayerRegistrationStatus,
  PlayingRole,
  Team,
  TeamMember,
} from '../types/gpl'
import { RoleBadge, StatusPill } from '../components/brand/GplCrest'
import { CardSkeleton } from '../components/ui/Skeleton'
import { useToast } from '../components/ui/ToastProvider'

export function PlayerDashboard() {
  const { user, profile } = useAuth()
  const { toast } = useToast()

  const [loading, setLoading] = useState(true)
  const [registration, setRegistration] = useState<PlayerRegistration | null>(null)
  const [playerProfile, setPlayerProfile] = useState<PlayerProfile | null>(null)
  const [teamAssignment, setTeamAssignment] = useState<{
    membership: TeamMember
    team: Team
    captainName: string | null
  } | null>(null)

  // Profile completion form state
  const [fullName, setFullName] = useState('')
  const [age, setAge] = useState('22')
  const [playingRole, setPlayingRole] = useState<PlayingRole>('Batsman')
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [photoPreview, setPhotoPreview] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [showApprovalPopup, setShowApprovalPopup] = useState(false)
  const nameInitializedRef = useRef(false)

  const loadData = useCallback(async () => {
    if (!user) return
    setLoading(true)
    try {
      const [reg, prof] = await Promise.all([
        playerService.getMyRegistration(user.id),
        playerService.getMyProfile(user.id),
      ])
      setRegistration(reg)
      setPlayerProfile(prof)
      if (reg && !nameInitializedRef.current) {
        setFullName(reg.full_name)
        nameInitializedRef.current = true
      }

      if (prof) {
        const assignment = await playerService.getMyTeamAssignment(prof.id)
        setTeamAssignment(assignment)
        if (prof.status === 'approved') {
          const seenKey = `gpl_approved_popup_${prof.id}`
          if (!localStorage.getItem(seenKey)) {
            setShowApprovalPopup(true)
            localStorage.setItem(seenKey, '1')
          }
        }
      }
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Unable to load player status',
        description: err instanceof Error ? err.message : undefined,
      })
    } finally {
      setLoading(false)
    }
  }, [user, toast])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const effectiveStatus: PlayerRegistrationStatus =
    playerProfile?.status ?? registration?.status ?? 'pending_initial_review'

  const handlePhotoSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const err = validatePlayerPhoto(file)
    if (err) {
      setFormError(err)
      return
    }
    setFormError(null)
    setPhotoFile(file)
    setPhotoPreview(URL.createObjectURL(file))
  }

  const handleProfileSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!user || !registration) return
    setFormError(null)

    const parsedAge = Number.parseInt(age, 10)
    const err = validatePlayerProfileInput({
      fullName,
      age: parsedAge,
      playingRole,
      hasPhoto: Boolean(photoFile),
    })
    if (err) {
      setFormError(err)
      return
    }

    setSubmitting(true)
    try {
      const uploaded = await playerService.uploadPlayerPhoto(user.id, photoFile!)
      await playerService.submitCompletedProfile({
        userId: user.id,
        registrationId: registration.id,
        fullName,
        age: parsedAge,
        playingRole,
        photoUrl: uploaded.url,
        photoPath: uploaded.path,
      })
      toast({
        variant: 'success',
        title: 'Profile Submitted for Final Review',
        description: 'The GPL Administrator will verify your profile and assign your base price.',
      })
      await loadData()
    } catch (submitErr) {
      setFormError(
        submitErr instanceof Error ? submitErr.message : 'Failed to submit profile.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-12">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    )
  }

  return (
    <div className="relative z-10 mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      {/* Final Approval Success Popup */}
      {showApprovalPopup && playerProfile && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md border border-[#C7A35A] bg-[#17181A] p-7 shadow-2xl">
            <div className="flex items-start justify-between">
              <div className="flex h-11 w-11 items-center justify-center border border-[#C7A35A] bg-[#C7A35A]/15 text-[#C7A35A]">
                <Sparkles className="h-5 w-5" />
              </div>
              <button
                type="button"
                onClick={() => setShowApprovalPopup(false)}
                className="text-[#A3A096] hover:text-[#F2F0E9]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-5 font-condensed text-xs font-bold uppercase tracking-[0.22em] text-[#C7A35A]">
              Official Draft Clearance
            </p>
            <h2 className="mt-1 font-display text-4xl tracking-wider text-[#F2F0E9]">
              YOU ARE APPROVED!
            </h2>
            <p className="mt-3 text-sm text-[#A3A096]">
              Your GPL player profile has passed final inspection. Your official auction
              base price has been locked at:
            </p>
            <div className="mt-5 border border-[#2E3033] bg-[#101112] p-4 text-center">
              <p className="font-mono-tabular text-3xl font-bold text-[#C7A35A]">
                {formatINR(playerProfile.base_price)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowApprovalPopup(false)}
              className="mt-6 w-full bg-[#C7A35A] py-3 font-condensed text-xs font-bold uppercase tracking-[0.2em] text-[#101112] hover:bg-[#d6b673]"
            >
              Enter Player Desk
            </button>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#252628] pb-6">
        <div>
          <p className="font-condensed text-xs font-bold uppercase tracking-[0.24em] text-[#C7A35A]">
            Player Portal // {profile?.role.toUpperCase()}
          </p>
          <h1 className="mt-1 font-display text-4xl tracking-wider text-[#F2F0E9] sm:text-5xl">
            {playerProfile?.full_name ?? registration?.full_name ?? profile?.full_name}
          </h1>
        </div>
        <StatusPill status={effectiveStatus} />
      </div>

      {/* STATE 1: Pending Initial Review */}
      {effectiveStatus === 'pending_initial_review' && (
        <div className="mt-8 border border-[#C7A35A]/40 bg-[#17181A] p-8">
          <div className="flex items-center gap-3 text-[#C7A35A]">
            <Clock className="h-5 w-5" />
            <span className="font-condensed text-xs font-bold uppercase tracking-[0.2em]">
              Step 1 of 3 // Initial Review
            </span>
          </div>
          <h2 className="mt-4 font-display text-4xl tracking-wider text-[#F2F0E9]">
            YOUR GPL JOURNEY STARTS HERE.
          </h2>
          <p className="mt-2 font-condensed text-lg font-bold uppercase tracking-[0.18em] text-[#C7A35A]">
            STATUS: REGISTRATION UNDER REVIEW
          </p>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[#A3A096]">
            The GPL Central Administrator is reviewing your initial registration. You
            cannot participate in the auction until your entry is approved and your full
            player profile is verified. Check back here or watch your email for
            approval.
          </p>
        </div>
      )}

      {/* STATE 2: Profile Completion Required */}
      {effectiveStatus === 'profile_completion_required' && !playerProfile && (
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="border border-[#252628] bg-[#17181A] p-6 lg:col-span-5">
            <p className="font-condensed text-xs font-bold uppercase tracking-[0.2em] text-[#C7A35A]">
              Step 2 of 3 // Profile Submission
            </p>
            <h2 className="mt-2 font-display text-3xl tracking-wider text-[#F2F0E9]">
              COMPLETE YOUR PLAYER CARD
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#A3A096]">
              Your initial registration is approved! Upload a sharp, high-contrast
              portrait photograph and confirm your cricket playing role so the Owner can
              verify your profile and assign your official auction base price.
            </p>

            {photoPreview ? (
              <div className="mt-6 border border-[#2E3033] bg-[#101112] p-3">
                <img
                  src={photoPreview}
                  alt="Player portrait preview"
                  className="aspect-[4/5] w-full object-cover object-top"
                />
                <p className="mt-2 text-center font-mono text-[11px] uppercase text-[#C7A35A]">
                  Broadcast Portrait Preview
                </p>
              </div>
            ) : (
              <div className="mt-6 flex aspect-[4/5] flex-col items-center justify-center border border-dashed border-[#2E3033] bg-[#101112] p-6 text-center">
                <ImagePlus className="h-8 w-8 text-[#A3A096]" />
                <p className="mt-3 font-condensed text-xs font-bold uppercase tracking-widest text-[#A3A096]">
                  Portrait Preview Appears Here
                </p>
                <p className="mt-1 text-[11px] text-[#A3A096]/70">
                  JPG, PNG, or WebP • Max 5 MB
                </p>
              </div>
            )}
          </div>

          <form
            onSubmit={handleProfileSubmit}
            className="space-y-5 border border-[#2E3033] bg-[#17181A] p-8 lg:col-span-7"
          >
            <div>
              <label className="block font-condensed text-xs font-bold uppercase tracking-[0.18em] text-[#A3A096]">
                Profile Photograph (Required)
              </label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePhotoSelect}
                required
                className="mt-2 block w-full border border-[#2E3033] bg-[#101112] p-2.5 text-xs text-[#A3A096] file:mr-4 file:border-0 file:bg-[#C7A35A] file:px-4 file:py-2 file:font-condensed file:text-xs file:font-bold file:uppercase file:tracking-widest file:text-[#101112]"
              />
            </div>

            <div>
              <label className="block font-condensed text-xs font-bold uppercase tracking-[0.18em] text-[#A3A096]">
                Full Name
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-2 w-full border border-[#2E3033] bg-[#101112] px-4 py-3 text-sm text-[#F2F0E9] focus:border-[#C7A35A] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block font-condensed text-xs font-bold uppercase tracking-[0.18em] text-[#A3A096]">
                  Age
                </label>
                <input
                  type="number"
                  min={14}
                  max={65}
                  required
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  className="mt-2 w-full border border-[#2E3033] bg-[#101112] px-4 py-3 font-mono-tabular text-sm text-[#F2F0E9] focus:border-[#C7A35A] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-condensed text-xs font-bold uppercase tracking-[0.18em] text-[#A3A096]">
                  Playing Role
                </label>
                <select
                  value={playingRole}
                  onChange={(e) => setPlayingRole(e.target.value as PlayingRole)}
                  className="mt-2 w-full border border-[#2E3033] bg-[#101112] px-4 py-3 text-sm text-[#F2F0E9] focus:border-[#C7A35A] focus:outline-none"
                >
                  {PLAYING_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {formError && (
              <div className="border border-[#E53935]/50 bg-[#E53935]/10 px-4 py-3 text-xs text-[#F2F0E9]">
                {formError}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-[#E53935] py-3.5 font-condensed text-xs font-bold uppercase tracking-[0.22em] text-[#F2F0E9] transition-colors hover:bg-[#c62828] disabled:opacity-50"
            >
              {submitting ? 'Uploading & Submitting...' : 'Submit For Final Approval'}
            </button>
          </form>
        </div>
      )}

      {/* STATE 3-7: Player Profile exists */}
      {playerProfile && (
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Portrait card */}
          <div className="border border-[#2E3033] bg-[#17181A] lg:col-span-5">
            <div className="relative aspect-[4/5] bg-[#101112]">
              <img
                src={playerProfile.photo_url}
                alt={playerProfile.full_name}
                className="h-full w-full object-cover object-top"
              />
              <div className="absolute bottom-3 left-3">
                <RoleBadge role={playerProfile.playing_role} />
              </div>
            </div>
            <div className="border-t border-[#252628] p-5">
              <div className="flex items-center justify-between">
                <span className="font-condensed text-xs uppercase tracking-widest text-[#A3A096]">
                  Age
                </span>
                <span className="font-mono-tabular text-sm font-bold text-[#F2F0E9]">
                  {playerProfile.age} Years
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-[#252628] pt-3">
                <span className="font-condensed text-xs uppercase tracking-widest text-[#A3A096]">
                  Assigned Base Price
                </span>
                <span className="font-mono-tabular text-base font-bold text-[#C7A35A]">
                  {playerProfile.base_price > 0
                    ? formatINR(playerProfile.base_price)
                    : 'Pending Review'}
                </span>
              </div>
            </div>
          </div>

          {/* Right Status & Team Assignment */}
          <div className="space-y-6 lg:col-span-7">
            {effectiveStatus === 'pending_final_review' && (
              <div className="border border-[#C7A35A]/40 bg-[#17181A] p-7">
                <Clock className="h-6 w-6 text-[#C7A35A]" />
                <h2 className="mt-3 font-display text-3xl tracking-wider text-[#F2F0E9]">
                  PENDING FINAL APPROVAL
                </h2>
                <p className="mt-2 text-sm text-[#A3A096]">
                  Your photograph and cricket role have been submitted. The Owner is
                  currently grading your profile and setting your official auction base
                  price.
                </p>
              </div>
            )}

            {effectiveStatus === 'approved' && (
              <div className="border border-emerald-500/40 bg-[#17181A] p-7">
                <div className="flex items-center gap-3 text-emerald-400">
                  <CheckCircle2 className="h-6 w-6" />
                  <span className="font-condensed text-xs font-bold uppercase tracking-[0.2em]">
                    Registration Successful
                  </span>
                </div>
                <h2 className="mt-3 font-display text-4xl tracking-wider text-[#F2F0E9]">
                  CLEARED FOR THE GPL AUCTION
                </h2>
                <p className="mt-2 text-sm text-[#A3A096]">
                  You are officially approved for the Gibbars Premier League draft pool
                  at a base price of{' '}
                  <strong className="text-[#C7A35A]">
                    {formatINR(playerProfile.base_price)}
                  </strong>
                  .
                </p>
                {teamAssignment && (
                  <div className="mt-5 border border-[#C7A35A]/40 bg-[#101112] p-4">
                    <p className="font-condensed text-xs font-bold uppercase tracking-widest text-[#C7A35A]">
                      Captain Appointment
                    </p>
                    <p className="mt-1 text-sm text-[#F2F0E9]">
                      You are appointed Captain of{' '}
                      <strong>{teamAssignment.team.name || `Team 0${teamAssignment.team.slot_number}`}</strong>!
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2.5">
                      <Link
                        to="/captain"
                        className="inline-block bg-[#C7A35A] px-4 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#101112]"
                      >
                        Open Captain Desk
                      </Link>
                      <Link
                        to={`/teams/${teamAssignment.team.id}`}
                        className="inline-block border border-[#2E3033] px-4 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#F2F0E9]"
                      >
                        Team Profile
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            )}

            {effectiveStatus === 'sold' && teamAssignment && (
              <div className="border border-[#C7A35A] bg-[#17181A] p-7">
                <div className="flex items-center gap-3 text-[#C7A35A]">
                  <Trophy className="h-6 w-6" />
                  <span className="font-condensed text-xs font-bold uppercase tracking-[0.2em]">
                    Drafted Franchise Player • SOLD
                  </span>
                </div>
                <h2 className="mt-3 font-display text-4xl tracking-wider text-[#F2F0E9]">
                  SELECTED BY {(teamAssignment.team.name || `Team 0${teamAssignment.team.slot_number}`).toUpperCase()}
                </h2>
                <div className="mt-4 space-y-1.5 text-sm text-[#A3A096]">
                  <p>
                    Franchise Captain:{' '}
                    <strong className="text-[#F2F0E9]">
                      {teamAssignment.captainName ?? 'Appointed Captain'}
                    </strong>
                  </p>
                  <p className="font-mono-tabular text-lg font-bold text-[#C7A35A]">
                    Final Auction Price: {formatINR(teamAssignment.membership.purchase_price)}
                  </p>
                </div>
                <div className="mt-5 flex flex-wrap gap-3">
                  <Link
                    to={`/teams/${teamAssignment.team.id}`}
                    className="bg-[#C7A35A] px-5 py-2.5 font-condensed text-xs font-bold uppercase tracking-widest text-[#101112]"
                  >
                    View Team Profile
                  </Link>
                  <Link
                    to="/results"
                    className="border border-[#2E3033] px-5 py-2.5 font-condensed text-xs font-bold uppercase tracking-widest text-[#F2F0E9]"
                  >
                    Auction Results
                  </Link>
                </div>
              </div>
            )}

            {effectiveStatus === 'unsold' && (
              <div className="border border-[#2E3033] bg-[#17181A] p-7">
                <UserCheck className="h-6 w-6 text-[#A3A096]" />
                <h2 className="mt-3 font-display text-3xl tracking-wider text-[#F2F0E9]">
                  AUCTION STATUS: UNSOLD
                </h2>
                <p className="mt-2 font-mono-tabular text-sm font-bold text-[#C7A35A]">
                  Base Price: {formatINR(playerProfile.base_price)}
                </p>
                <p className="mt-2 text-sm text-[#A3A096]">
                  You were not purchased by either franchise during the auction. Check the
                  complete auction results for full tournament outcomes.
                </p>
                <Link
                  to="/results"
                  className="mt-4 inline-block border border-[#2E3033] px-4 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#F2F0E9]"
                >
                  View Auction Results
                </Link>
              </div>
            )}

            {effectiveStatus === 'rejected' && (
              <div className="border border-[#E53935]/50 bg-[#17181A] p-7">
                <ShieldAlert className="h-6 w-6 text-[#E53935]" />
                <h2 className="mt-3 font-display text-3xl tracking-wider text-[#F2F0E9]">
                  APPLICATION NOT APPROVED
                </h2>
                <p className="mt-2 text-sm text-[#A3A096]">
                  {playerProfile.rejection_reason ||
                    registration?.admin_notes ||
                    'Your application was not approved by the League Administrator.'}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Rejected at initial registration stage */}
      {!playerProfile && effectiveStatus === 'rejected' && (
        <div className="mt-8 border border-[#E53935]/50 bg-[#17181A] p-8">
          <ShieldAlert className="h-6 w-6 text-[#E53935]" />
          <h2 className="mt-3 font-display text-3xl tracking-wider text-[#F2F0E9]">
            INITIAL REGISTRATION REJECTED
          </h2>
          <p className="mt-2 text-sm text-[#A3A096]">
            {registration?.admin_notes ||
              'Your initial registration was declined by the League Administrator.'}
          </p>
        </div>
      )}
    </div>
  )
}
