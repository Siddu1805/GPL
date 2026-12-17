import { requireSupabase } from '../lib/supabase'
import type {
  PlayerProfile,
  PlayerRegistration,
  PlayingRole,
  SelectionRules,
} from '../types/gpl'
import { notificationService } from './notificationService'

export interface CreateAuctionRoomPayload {
  title: string
  edition: string
  teamBudget: number
  bidIncrements: number[]
  minSquadSize: number
  maxSquadSize: number
  orderingMode: 'manual' | 'random'
  timerDurationSeconds: number
  selectionRules: SelectionRules
  captain1ProfileId: string
  captain2ProfileId: string
  participantProfileIds: string[]
}

export const adminService = {
  async listAllRegistrations(): Promise<PlayerRegistration[]> {
    const sb = requireSupabase()
    const { data, error } = await sb
      .from('player_registrations')
      .select('*')
      .order('created_at', { ascending: false })

    if (error) throw new Error(error.message)
    return (data ?? []) as PlayerRegistration[]
  },

  async listAllPlayerProfiles(): Promise<PlayerProfile[]> {
    const sb = requireSupabase()
    const { data, error } = await sb
      .from('player_profiles')
      .select('*')
      .order('created_at', { ascending: false })

    if (error) throw new Error(error.message)
    return (data ?? []) as PlayerProfile[]
  },

  async reviewInitialRegistration(
    registrationId: string,
    approve: boolean,
    notes?: string,
  ): Promise<PlayerRegistration> {
    const sb = requireSupabase()
    const { data, error } = await sb.rpc('admin_review_registration', {
      p_registration_id: registrationId,
      p_approve: approve,
      p_notes: notes ?? null,
    })

    if (error) throw new Error(error.message)
    void notificationService.dispatchPendingEmails()
    return data as PlayerRegistration
  },

  async updatePlayerDetails(
    profileId: string,
    updates: {
      full_name?: string
      age?: number
      playing_role?: PlayingRole
      base_price?: number
    },
  ): Promise<PlayerProfile> {
    const sb = requireSupabase()
    const { data, error } = await sb
      .from('player_profiles')
      .update(updates)
      .eq('id', profileId)
      .select('*')
      .single()

    if (error) throw new Error(error.message)
    return data as PlayerProfile
  },

  async finalizePlayerProfile(
    profileId: string,
    approve: boolean,
    basePrice: number,
    rejectionReason?: string,
  ): Promise<PlayerProfile> {
    const sb = requireSupabase()
    const { data, error } = await sb.rpc('admin_finalize_player_profile', {
      p_profile_id: profileId,
      p_approve: approve,
      p_base_price: basePrice,
      p_rejection_reason: rejectionReason ?? null,
    })

    if (error) throw new Error(error.message)
    void notificationService.dispatchPendingEmails()
    return data as PlayerProfile
  },

  async createAuctionRoom(payload: CreateAuctionRoomPayload): Promise<string> {
    const sb = requireSupabase()
    const { data, error } = await sb.rpc('create_auction_room_with_setup', {
      p_title: payload.title,
      p_edition: payload.edition,
      p_team_budget: payload.teamBudget,
      p_bid_increments: payload.bidIncrements,
      p_min_squad_size: payload.minSquadSize,
      p_max_squad_size: payload.maxSquadSize,
      p_ordering_mode: payload.orderingMode,
      p_timer_duration_seconds: payload.timerDurationSeconds,
      p_selection_rules: payload.selectionRules,
      p_captain1_profile_id: payload.captain1ProfileId,
      p_captain2_profile_id: payload.captain2ProfileId,
      p_participant_profile_ids: payload.participantProfileIds,
    })

    if (error) throw new Error(error.message)
    void notificationService.dispatchPendingEmails()
    return data as string
  },

  async approveTeamIdentity(teamId: string, approved: boolean): Promise<void> {
    const sb = requireSupabase()
    const { error } = await sb.rpc('approve_team_identity', {
      p_team_id: teamId,
      p_approved: approved,
    })
    if (error) throw new Error(error.message)
    void notificationService.dispatchPendingEmails()
  },

  async sendProfileCompletionReminder(registrationId: string): Promise<void> {
    const sb = requireSupabase()
    const { error } = await sb.rpc('send_profile_completion_reminder', {
      p_registration_id: registrationId,
    })
    if (error) throw new Error(error.message)
    void notificationService.dispatchPendingEmails()
  },
}
