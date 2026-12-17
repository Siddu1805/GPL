import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { authService } from '../services/authService'
import type { UserProfile } from '../types/gpl'

interface AuthContextValue {
  isConfigured: boolean
  loading: boolean
  session: Session | null
  user: User | null
  profile: UserProfile | null
  refreshProfile: () => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(Boolean(supabase))
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<UserProfile | null>(null)

  const loadProfile = useCallback(async (userId: string | undefined) => {
    if (!userId || !isSupabaseConfigured) {
      setProfile(null)
      return
    }
    try {
      const p = await authService.fetchUserProfile(userId)
      setProfile(p)
    } catch {
      setProfile(null)
    }
  }, [])

  useEffect(() => {
    if (!supabase) return

    let mounted = true
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return
      setSession(data.session ?? null)
      loadProfile(data.session?.user?.id).finally(() => {
        if (mounted) setLoading(false)
      })
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      void loadProfile(nextSession?.user?.id)
    })

    return () => {
      mounted = false
      listener.subscription.unsubscribe()
    }
  }, [loadProfile])

  const refreshProfile = useCallback(async () => {
    await loadProfile(session?.user?.id)
  }, [loadProfile, session?.user?.id])

  // Keep user role synchronized in real time (e.g., when Owner promotes a player to Captain)
  const activeUserId = session?.user?.id
  useEffect(() => {
    if (!supabase || !activeUserId) return
    const sb = supabase
    const channel = sb
      .channel(`gpl-user-profile-${activeUserId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'user_profiles', filter: `id=eq.${activeUserId}` },
        () => {
          void loadProfile(activeUserId)
        },
      )
      .subscribe()

    return () => {
      void sb.removeChannel(channel)
    }
  }, [activeUserId, loadProfile])

  const signOut = useCallback(async () => {
    if (!supabase) return
    await authService.signOut()
    setSession(null)
    setProfile(null)
  }, [])

  return (
    <AuthContext.Provider
      value={{
        isConfigured: isSupabaseConfigured,
        loading,
        session,
        user: session?.user ?? null,
        profile,
        refreshProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
