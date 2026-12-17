import { requireSupabase } from '../lib/supabase'
import type { UserProfile } from '../types/gpl'
import { notificationService } from './notificationService'

export const authService = {
  async registerPlayer(input: {
    fullName: string
    email: string
    password: string
  }): Promise<{ needsEmailVerification: boolean }> {
    const sb = requireSupabase()
    const { data, error } = await sb.auth.signUp({
      email: input.email.trim(),
      password: input.password,
      options: {
        data: {
          full_name: input.fullName.trim(),
        },
        emailRedirectTo: `${window.location.origin}/auth`,
      },
    })

    if (error) throw new Error(error.message)

    // Attempt email dispatch in background (gracefully degrades if unconfigured)
    void notificationService.dispatchPendingEmails()

    return {
      needsEmailVerification: Boolean(data.user && !data.session),
    }
  },

  async signIn(email: string, password: string): Promise<void> {
    const sb = requireSupabase()
    const { error } = await sb.auth.signInWithPassword({
      email: email.trim(),
      password,
    })
    if (error) throw new Error(error.message)
  },

  async signOut(): Promise<void> {
    const sb = requireSupabase()
    const { error } = await sb.auth.signOut()
    if (error) throw new Error(error.message)
  },

  async fetchUserProfile(userId: string): Promise<UserProfile | null> {
    const sb = requireSupabase()
    const { data, error } = await sb
      .from('user_profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle()

    if (error) throw new Error(error.message)
    return (data as UserProfile | null) ?? null
  },
}
