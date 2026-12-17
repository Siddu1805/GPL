import { useCallback, useEffect, useState } from 'react'
import { Bell, CheckCheck, Mail, RefreshCw } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { notificationService } from '../services/notificationService'
import type { EmailNotification } from '../types/gpl'
import { EmptyState } from '../components/ui/EmptyState'
import { CardSkeleton } from '../components/ui/Skeleton'
import { useToast } from '../components/ui/ToastProvider'

export function NotificationsPage() {
  const { user, profile } = useAuth()
  const { toast } = useToast()
  const [loading, setLoading] = useState(true)
  const [items, setItems] = useState<EmailNotification[]>([])
  const [dispatching, setDispatching] = useState(false)

  const load = useCallback(async () => {
    if (!user) return
    setLoading(true)
    try {
      const data =
        profile?.role === 'owner'
          ? await notificationService.listAllNotifications()
          : await notificationService.listMyNotifications(user.id)
      setItems(data)
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Unable to load notifications',
        description: err instanceof Error ? err.message : undefined,
      })
    } finally {
      setLoading(false)
    }
  }, [user, profile, toast])

  useEffect(() => {
    void load()
  }, [load])

  const handleDispatch = async () => {
    setDispatching(true)
    const res = await notificationService.dispatchPendingEmails()
    setDispatching(false)
    toast({
      variant: 'info',
      title: res.emailConfigured ? 'Queued Emails Dispatched' : 'In-App Mode Active',
      description: res.emailConfigured
        ? 'Pending notifications were processed via the Edge Function.'
        : 'Email provider secret (RESEND_API_KEY) is not configured; notifications remain accessible in-app.',
    })
    await load()
  }

  const handleRead = async (id: string) => {
    try {
      await notificationService.markAsRead(id)
      setItems((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read_at: new Date().toISOString() } : n)),
      )
    } catch {
      // ignore
    }
  }

  return (
    <div className="relative z-10 mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#252628] pb-6">
        <div>
          <p className="font-condensed text-xs font-bold uppercase tracking-[0.24em] text-[#C7A35A]">
            Alert &amp; Email Dispatch Center
          </p>
          <h1 className="mt-1 font-display text-4xl tracking-wider text-[#F2F0E9]">
            GPL NOTIFICATIONS
          </h1>
        </div>
        {profile?.role === 'owner' && (
          <button
            type="button"
            disabled={dispatching}
            onClick={() => void handleDispatch()}
            className="inline-flex items-center gap-2 border border-[#C7A35A] bg-[#C7A35A]/10 px-4 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#C7A35A] hover:bg-[#C7A35A]/20"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${dispatching ? 'animate-spin' : ''}`} />
            Sync Email Queue
          </button>
        )}
      </div>

      <div className="mt-8 space-y-3">
        {loading ? (
          <>
            <CardSkeleton />
            <CardSkeleton />
          </>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Bell className="h-5 w-5" />}
            title="NO NOTIFICATIONS YET"
            description="Registration confirmations, approvals, captain appointments, and auction sale notices will appear here."
          />
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              className={`border p-5 ${
                item.read_at
                  ? 'border-[#252628] bg-[#17181A]/70'
                  : 'border-[#C7A35A]/50 bg-[#17181A]'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Mail className="h-4 w-4 text-[#C7A35A]" />
                  <h2 className="font-condensed text-base font-bold uppercase tracking-wider text-[#F2F0E9]">
                    {item.subject}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <span className="border border-[#2E3033] bg-[#101112] px-2 py-0.5 font-mono text-[10px] uppercase text-[#A3A096]">
                    {item.status.replace(/_/g, ' ')}
                  </span>
                  {!item.read_at && (
                    <button
                      type="button"
                      onClick={() => void handleRead(item.id)}
                      className="inline-flex items-center gap-1 border border-[#2E3033] px-2.5 py-0.5 font-condensed text-[10px] font-bold uppercase tracking-widest text-[#C7A35A]"
                    >
                      <CheckCheck className="h-3 w-3" />
                      Mark Read
                    </button>
                  )}
                </div>
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-[#A3A096]">
                {item.body_text}
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#252628] pt-2.5 font-mono text-[11px] text-[#A3A096]/70">
                <span>To: {item.recipient_email}</span>
                <span>{new Date(item.created_at).toLocaleString()}</span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
