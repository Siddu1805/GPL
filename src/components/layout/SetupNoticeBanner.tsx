import { AlertCircle } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'

export function SetupNoticeBanner() {
  const { isConfigured } = useAuth()
  if (isConfigured) return null

  return (
    <div className="relative z-30 border-b border-[#C7A35A]/40 bg-[#C7A35A]/10 px-4 py-2.5">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 text-xs text-[#F2F0E9]">
        <div className="flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 text-[#C7A35A]" />
          <span>
            <strong className="font-condensed uppercase tracking-wider text-[#C7A35A]">
              Backend Not Connected:
            </strong>{' '}
            Add <code className="bg-[#101112] px-1.5 py-0.5 font-mono text-[11px]">VITE_SUPABASE_URL</code> and{' '}
            <code className="bg-[#101112] px-1.5 py-0.5 font-mono text-[11px]">VITE_SUPABASE_ANON_KEY</code> in{' '}
            <code className="bg-[#101112] px-1.5 py-0.5 font-mono text-[11px]">.env.local</code> and run migrations in{' '}
            <code className="bg-[#101112] px-1.5 py-0.5 font-mono text-[11px]">supabase/migrations/</code> to activate live auth, storage, and real-time bidding.
          </span>
        </div>
      </div>
    </div>
  )
}
