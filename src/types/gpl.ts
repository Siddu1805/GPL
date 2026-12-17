export type UserRole = 'owner' | 'captain' | 'player'

export type PlayerRegistrationStatus =
  | 'pending_initial_review'
  | 'profile_completion_required'
  | 'pending_final_review'
  | 'approved'
  | 'rejected'
  | 'sold'
  | 'unsold'

export type PlayerProfileStatus =
  | 'pending_final_review'
  | 'approved'
  | 'rejected'
  | 'sold'
  | 'unsold'

export type PlayingRole =
  | 'Batsman'
  | 'Bowler'
  | 'Wicket-Keeper'
  | 'All-Rounder'

export type AuctionRoomStatus =
  | 'draft'
  | 'setup_pending'
  | 'ready'
  | 'live'
  | 'paused'
  | 'completed'

export type ParticipantStatus = 'queued' | 'on_block' | 'sold' | 'unsold'

export type NotificationStatus = 'queued' | 'sent' | 'in_app_only' | 'failed'

export interface UserProfile {
  id: string
  email: string
  full_name: string
  role: UserRole
  created_at: string
  updated_at: string
}

export interface PlayerRegistration {
  id: string
  user_id: string
  full_name: string
  email: string
  status: PlayerRegistrationStatus
  admin_notes: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  created_at: string
  updated_at: string
}

export interface PlayerProfile {
  id: string
  user_id: string
  registration_id: string
  full_name: string
  age: number
  playing_role: PlayingRole
  photo_url: string
  photo_path: string | null
  base_price: number
  status: PlayerProfileStatus
  approved_by: string | null
  approved_at: string | null
  rejection_reason: string | null
  created_at: string
  updated_at: string
}

export interface SelectionRules {
  min_batsmen?: number
  min_bowlers?: number
  min_wicket_keepers?: number
  min_all_rounders?: number
  notes?: string
}

export interface AuctionRoom {
  id: string
  title: string
  edition: string
  created_by: string
  status: AuctionRoomStatus
  team_budget: number
  bid_increments: number[]
  min_squad_size: number
  max_squad_size: number
  selection_rules: SelectionRules
  ordering_mode: 'manual' | 'random'
  timer_duration_seconds: number
  timer_ends_at: string | null
  timer_paused_remaining_seconds: number | null
  current_participant_id: string | null
  current_highest_bid: number
  current_leading_team_id: string | null
  started_at: string | null
  ended_at: string | null
  created_at: string
  updated_at: string
}

export interface Team {
  id: string
  auction_room_id: string
  captain_user_id: string
  slot_number: 1 | 2
  name: string | null
  logo_url: string | null
  logo_path: string | null
  setup_completed: boolean
  approved_by_owner: boolean
  total_budget: number
  remaining_budget: number
  players_count: number
  created_at: string
  updated_at: string
  captain_profile?: PlayerProfile | null
}

export interface AuctionParticipant {
  id: string
  auction_room_id: string
  player_profile_id: string
  auction_order: number
  status: ParticipantStatus
  base_price: number
  sold_price: number | null
  sold_to_team_id: string | null
  sold_at: string | null
  created_at: string
  updated_at: string
  player?: PlayerProfile
}

export interface TeamMember {
  id: string
  team_id: string
  auction_room_id: string
  player_profile_id: string
  purchase_price: number
  is_captain: boolean
  acquired_at: string
  player?: PlayerProfile
}

export interface AuctionBid {
  id: string
  auction_room_id: string
  participant_id: string
  team_id: string
  captain_user_id: string
  amount: number
  created_at: string
}

export interface AuctionEvent {
  id: string
  auction_room_id: string
  participant_id: string | null
  team_id: string | null
  actor_user_id: string | null
  event_type: string
  summary: string
  metadata: Record<string, unknown>
  created_at: string
}

export interface EmailNotification {
  id: string
  recipient_user_id: string | null
  recipient_email: string
  event_type: string
  subject: string
  body_text: string
  status: NotificationStatus
  error_message: string | null
  read_at: string | null
  metadata: Record<string, unknown>
  created_at: string
}
