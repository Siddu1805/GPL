import { requireSupabase, supabase } from '../lib/supabase'
import type { EmailNotification } from '../types/gpl'

export const notificationService = {
  /**
   * Triggers the Edge Function to process queued email notifications.
   * Gracefully falls back if Edge Function is not deployed or RESEND_API_KEY is unset.
   */
  async dispatchPendingEmails(notificationId?: string): Promise<{
    emailConfigured: boolean
    error?: string
  }> {
    if (!supabase) return { emailConfigured: false }
    try {
      const { data, error } = await supabase.functions.invoke('send-email', {
        body: notificationId ? { notificationId } : {},
      })
      if (error) {
        return { emailConfigured: false, error: error.message }
      }
      return { emailConfigured: Boolean(data?.email_configured) }
    } catch (err) {
      return {
        emailConfigured: false,
        error: err instanceof Error ? err.message : 'Email Edge Function unavailable',
      }
    }
  },

  async listMyNotifications(userId: string): Promise<EmailNotification[]> {
    const sb = requireSupabase()
    const { data, error } = await sb
      .from('email_notifications')
      .select('*')
      .eq('recipient_user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50)

    if (error) throw new Error(error.message)
    return (data ?? []) as EmailNotification[]
  },

  async listAllNotifications(): Promise<EmailNotification[]> {
    const sb = requireSupabase()
    const { data, error } = await sb
      .from('email_notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100)

    if (error) throw new Error(error.message)
    return (data ?? []) as EmailNotification[]
  },

  async markAsRead(notificationId: string): Promise<void> {
    const sb = requireSupabase()
    const { error } = await sb
      .from('email_notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('id', notificationId)

    if (error) throw new Error(error.message)
  },
}
