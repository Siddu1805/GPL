import { compressImageForUpload } from '../lib/imageCompression'
import { requireSupabase } from '../lib/supabase'
import type { AuctionRoom, Team, TeamMember } from '../types/gpl'

export const captainService = {
  async getMyActiveTeam(userId: string): Promise<{
    team: Team
    room: AuctionRoom
    members: TeamMember[]
  } | null> {
    const sb = requireSupabase()
    const { data: team, error } = await sb
      .from('teams')
      .select('*')
      .eq('captain_user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (error) throw new Error(error.message)
    if (!team) return null

    const [{ data: room, error: roomErr }, { data: members, error: membersErr }] =
      await Promise.all([
        sb.from('auction_rooms').select('*').eq('id', team.auction_room_id).single(),
        sb
          .from('team_members')
          .select('*, player:player_profiles(*)')
          .eq('team_id', team.id)
          .order('acquired_at', { ascending: true }),
      ])

    if (roomErr) throw new Error(roomErr.message)
    if (membersErr) throw new Error(membersErr.message)

    return {
      team: team as Team,
      room: room as AuctionRoom,
      members: (members ?? []) as TeamMember[],
    }
  },

  async uploadTeamLogo(userId: string, file: File): Promise<{ url: string; path: string }> {
    const sb = requireSupabase()
    const optimized = await compressImageForUpload(file, {
      maxWidth: 800,
      maxHeight: 800,
      quality: 0.88,
    })
    const ext = optimized.name.split('.').pop()?.toLowerCase() || 'png'
    const filePath = `${userId}/logo-${Date.now()}.${ext}`

    const { error: uploadError } = await sb.storage
      .from('team-logos')
      .upload(filePath, optimized, { upsert: true, contentType: optimized.type })

    if (uploadError) throw new Error(uploadError.message)

    const { data } = sb.storage.from('team-logos').getPublicUrl(filePath)
    return { url: data.publicUrl, path: filePath }
  },

  async submitTeamSetup(input: {
    teamId: string
    name: string
    logoUrl?: string | null
    logoPath?: string | null
  }): Promise<Team> {
    const sb = requireSupabase()
    const { data, error } = await sb.rpc('submit_team_setup', {
      p_team_id: input.teamId,
      p_name: input.name,
      p_logo_url: input.logoUrl ?? null,
      p_logo_path: input.logoPath ?? null,
    })

    if (error) throw new Error(error.message)
    return data as Team
  },
}
