import { compressImageForUpload } from '../lib/imageCompression'
import { requireSupabase } from '../lib/supabase'
import type {
  PlayerProfile,
  PlayerRegistration,
  PlayingRole,
  Team,
  TeamMember,
} from '../types/gpl'
import { notificationService } from './notificationService'

export const playerService = {
  async getMyRegistration(userId: string): Promise<PlayerRegistration | null> {
    const sb = requireSupabase()
    const { data, error } = await sb
      .from('player_registrations')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle()

    if (error) throw new Error(error.message)
    return (data as PlayerRegistration | null) ?? null
  },

  async getMyProfile(userId: string): Promise<PlayerProfile | null> {
    const sb = requireSupabase()
    const { data, error } = await sb
      .from('player_profiles')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle()

    if (error) throw new Error(error.message)
    return (data as PlayerProfile | null) ?? null
  },

  async uploadPlayerPhoto(userId: string, file: File): Promise<{ url: string; path: string }> {
    const sb = requireSupabase()
    const optimized = await compressImageForUpload(file, {
      maxWidth: 1200,
      maxHeight: 1500,
      quality: 0.85,
    })
    const ext = optimized.name.split('.').pop()?.toLowerCase() || 'jpg'
    const filePath = `${userId}/avatar-${Date.now()}.${ext}`

    const { error: uploadError } = await sb.storage
      .from('player-photos')
      .upload(filePath, optimized, { upsert: true, contentType: optimized.type })

    if (uploadError) throw new Error(uploadError.message)

    const { data } = sb.storage.from('player-photos').getPublicUrl(filePath)
    return { url: data.publicUrl, path: filePath }
  },

  async submitCompletedProfile(input: {
    userId: string
    registrationId: string
    fullName: string
    age: number
    playingRole: PlayingRole
    photoUrl: string
    photoPath: string
  }): Promise<PlayerProfile> {
    const sb = requireSupabase()

    const { data, error } = await sb
      .from('player_profiles')
      .insert({
        user_id: input.userId,
        registration_id: input.registrationId,
        full_name: input.fullName.trim(),
        age: input.age,
        playing_role: input.playingRole,
        photo_url: input.photoUrl,
        photo_path: input.photoPath,
        base_price: 0,
        status: 'pending_final_review',
      })
      .select('*')
      .single()

    if (error) throw new Error(error.message)

    // Note: player_registrations status stays 'profile_completion_required' until admin updates,
    // or we display pending_final_review from player_profiles. Admin finalization syncs both.
    void notificationService.dispatchPendingEmails()
    return data as PlayerProfile
  },

  async getMyTeamAssignment(playerProfileId: string): Promise<{
    membership: TeamMember
    team: Team
    captainName: string | null
  } | null> {
    const sb = requireSupabase()
    const { data: membership, error } = await sb
      .from('team_members')
      .select('*')
      .eq('player_profile_id', playerProfileId)
      .order('acquired_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (error) throw new Error(error.message)
    if (!membership) return null

    const [{ data: team, error: teamError }, { data: captainRow }] = await Promise.all([
      sb.from('teams').select('*').eq('id', membership.team_id).single(),
      sb
        .from('team_members')
        .select('player:player_profiles(full_name)')
        .eq('team_id', membership.team_id)
        .eq('is_captain', true)
        .maybeSingle(),
    ])

    if (teamError) throw new Error(teamError.message)
    const captainRel = captainRow?.player as { full_name?: string } | Array<{ full_name?: string }> | null | undefined
    const captainName = Array.isArray(captainRel)
      ? captainRel[0]?.full_name ?? null
      : captainRel?.full_name ?? null

    return {
      membership: membership as TeamMember,
      team: team as Team,
      captainName,
    }
  },

  async getPublicApprovedPlayers(): Promise<PlayerProfile[]> {
    const sb = requireSupabase()
    const { data, error } = await sb
      .from('player_profiles')
      .select('*')
      .in('status', ['approved', 'sold', 'unsold'])
      .order('base_price', { ascending: false })

    if (error) throw new Error(error.message)
    return (data ?? []) as PlayerProfile[]
  },
}
