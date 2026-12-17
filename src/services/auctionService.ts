import { requireSupabase, supabase } from '../lib/supabase'
import type {
  AuctionBid,
  AuctionEvent,
  AuctionParticipant,
  AuctionRoom,
  PlayerProfile,
  Team,
  TeamMember,
} from '../types/gpl'
import { notificationService } from './notificationService'

export interface FullAuctionState {
  room: AuctionRoom
  teams: Team[]
  participants: AuctionParticipant[]
  bids: AuctionBid[]
  events: AuctionEvent[]
  teamMembers: TeamMember[]
}

export const auctionService = {
  async getLatestRoom(): Promise<AuctionRoom | null> {
    if (!supabase) return null
    const { data, error } = await supabase
      .from('auction_rooms')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (error) throw new Error(error.message)
    return (data as AuctionRoom | null) ?? null
  },

  async listRooms(): Promise<AuctionRoom[]> {
    const sb = requireSupabase()
    const { data, error } = await sb
      .from('auction_rooms')
      .select('*')
      .order('created_at', { ascending: false })

    if (error) throw new Error(error.message)
    return (data ?? []) as AuctionRoom[]
  },

  async getFullAuctionState(roomId: string): Promise<FullAuctionState> {
    const sb = requireSupabase()

    const [
      { data: room, error: roomErr },
      { data: teams, error: teamsErr },
      { data: participants, error: partErr },
      { data: bids, error: bidsErr },
      { data: events, error: eventsErr },
      { data: members, error: membersErr },
    ] = await Promise.all([
      sb.from('auction_rooms').select('*').eq('id', roomId).single(),
      sb.from('teams').select('*').eq('auction_room_id', roomId).order('slot_number', { ascending: true }),
      sb
        .from('auction_participants')
        .select('*, player:player_profiles(*)')
        .eq('auction_room_id', roomId)
        .order('auction_order', { ascending: true }),
      sb
        .from('auction_bids')
        .select('*')
        .eq('auction_room_id', roomId)
        .order('created_at', { ascending: false })
        .limit(100),
      sb
        .from('auction_events')
        .select('*')
        .eq('auction_room_id', roomId)
        .order('created_at', { ascending: false })
        .limit(100),
      sb
        .from('team_members')
        .select('*, player:player_profiles(*)')
        .eq('auction_room_id', roomId)
        .order('acquired_at', { ascending: true }),
    ])

    if (roomErr) throw new Error(roomErr.message)
    if (teamsErr) throw new Error(teamsErr.message)
    if (partErr) throw new Error(partErr.message)
    if (bidsErr) throw new Error(bidsErr.message)
    if (eventsErr) throw new Error(eventsErr.message)
    if (membersErr) throw new Error(membersErr.message)

    // Attach captain player profiles to teams cleanly
    const typedMembers = (members ?? []) as TeamMember[]
    const typedTeams = ((teams ?? []) as Team[]).map((t) => {
      const captainMembership = typedMembers.find(
        (m) => m.team_id === t.id && m.is_captain,
      )
      return {
        ...t,
        captain_profile: (captainMembership?.player as PlayerProfile | undefined) ?? null,
      }
    })

    return {
      room: room as AuctionRoom,
      teams: typedTeams,
      participants: (participants ?? []) as AuctionParticipant[],
      bids: (bids ?? []) as AuctionBid[],
      events: (events ?? []) as AuctionEvent[],
      teamMembers: typedMembers,
    }
  },

  subscribeToRoom(
    roomId: string,
    onChange: () => void,
    onStatusChange?: (status: 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'TIMED_OUT' | 'CLOSED') => void,
  ): () => void {
    if (!supabase) return () => {}

    // Coalesce burst DB events from a single transaction (e.g. bid + room update + event)
    let timerId: ReturnType<typeof setTimeout> | null = null
    const scheduleRefresh = () => {
      if (timerId) clearTimeout(timerId)
      timerId = setTimeout(() => {
        timerId = null
        onChange()
      }, 110)
    }

    const channel = supabase
      .channel(`gpl-auction-room-${roomId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'auction_rooms', filter: `id=eq.${roomId}` },
        scheduleRefresh,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'teams', filter: `auction_room_id=eq.${roomId}` },
        scheduleRefresh,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'auction_participants', filter: `auction_room_id=eq.${roomId}` },
        scheduleRefresh,
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'auction_bids', filter: `auction_room_id=eq.${roomId}` },
        scheduleRefresh,
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'auction_events', filter: `auction_room_id=eq.${roomId}` },
        scheduleRefresh,
      )
      .subscribe((status) => {
        if (
          status === 'SUBSCRIBED' ||
          status === 'CHANNEL_ERROR' ||
          status === 'TIMED_OUT' ||
          status === 'CLOSED'
        ) {
          onStatusChange?.(status)
        }
      })

    return () => {
      if (timerId) clearTimeout(timerId)
      void supabase?.removeChannel(channel)
    }
  },

  async startOrResume(roomId: string): Promise<AuctionRoom> {
    const sb = requireSupabase()
    const { data, error } = await sb.rpc('start_or_resume_auction', { p_room_id: roomId })
    if (error) throw new Error(error.message)
    return data as AuctionRoom
  },

  async pause(roomId: string): Promise<AuctionRoom> {
    const sb = requireSupabase()
    const { data, error } = await sb.rpc('pause_auction', { p_room_id: roomId })
    if (error) throw new Error(error.message)
    return data as AuctionRoom
  },

  async resetTimer(roomId: string, seconds?: number): Promise<AuctionRoom> {
    const sb = requireSupabase()
    const { data, error } = await sb.rpc('reset_auction_timer', {
      p_room_id: roomId,
      p_seconds: seconds ?? null,
    })
    if (error) throw new Error(error.message)
    return data as AuctionRoom
  },

  async placeBid(roomId: string, amount: number): Promise<AuctionBid> {
    const sb = requireSupabase()
    const { data, error } = await sb.rpc('place_bid', {
      p_room_id: roomId,
      p_bid_amount: amount,
    })
    if (error) throw new Error(error.message)
    return data as AuctionBid
  },

  async finalizeCurrentPlayer(
    roomId: string,
    forceUnsold = false,
  ): Promise<{
    resolved?: boolean
    outcome: 'sold' | 'unsold'
    player_name: string
    team_name: string | null
    base_price: number
    final_bid: number
  }> {
    const sb = requireSupabase()
    const { data, error } = await sb.rpc('finalize_current_player', {
      p_room_id: roomId,
      p_force_unsold: forceUnsold,
    })
    if (error) throw new Error(error.message)
    void notificationService.dispatchPendingEmails()
    return data as {
      resolved?: boolean
      outcome: 'sold' | 'unsold'
      player_name: string
      team_name: string | null
      base_price: number
      final_bid: number
    }
  },

  async resolveExpiredLot(roomId: string): Promise<{
    resolved: boolean
    outcome?: 'sold' | 'unsold'
    player_name?: string
    team_name?: string | null
    base_price?: number
    final_bid?: number
  }> {
    const sb = requireSupabase()
    const { data, error } = await sb.rpc('resolve_expired_lot', {
      p_room_id: roomId,
    })
    if (error) throw new Error(error.message)
    const typed = data as {
      resolved: boolean
      outcome?: 'sold' | 'unsold'
      player_name?: string
      team_name?: string | null
      base_price?: number
      final_bid?: number
    }
    if (typed.resolved) {
      void notificationService.dispatchPendingEmails()
    }
    return typed
  },

  async advanceToNextPlayer(roomId: string): Promise<AuctionRoom> {
    const sb = requireSupabase()
    const { data, error } = await sb.rpc('advance_to_next_player', {
      p_room_id: roomId,
    })
    if (error) throw new Error(error.message)
    return data as AuctionRoom
  },

  async endAuction(roomId: string): Promise<AuctionRoom> {
    const sb = requireSupabase()
    const { data, error } = await sb.rpc('end_auction', { p_room_id: roomId })
    if (error) throw new Error(error.message)
    return data as AuctionRoom
  },
}
