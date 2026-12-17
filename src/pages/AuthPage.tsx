import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, CheckCircle2, Lock, Mail, ShieldCheck, User } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { validateRegistrationInput } from '../lib/validators'
import { authService } from '../services/authService'
import { useToast } from '../components/ui/ToastProvider'
import { GplCrest, StatusPill } from '../components/brand/GplCrest'

export function AuthPage() {
  const { user, profile, isConfigured, refreshProfile } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()

  const [mode, setMode] = useState<'signin' | 'register'>('signin')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [registeredPendingScreen, setRegisteredPendingScreen] = useState(false)
  const [needsEmailConfirm, setNeedsEmailConfirm] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    if (user && profile && !registeredPendingScreen) {
      if (profile.role === 'owner') navigate('/admin', { replace: true })
      else if (profile.role === 'captain') navigate('/captain', { replace: true })
      else navigate('/player', { replace: true })
    }
  }, [user, profile, registeredPendingScreen, navigate])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)

    if (!isConfigured) {
      setErrorMsg(
        'Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local.',
      )
      return
    }

    if (mode === 'register') {
      const validationError = validateRegistrationInput({ fullName, email, password })
      if (validationError) {
        setErrorMsg(validationError)
        return
      }
      setSubmitting(true)
      setRegisteredPendingScreen(true)
      try {
        const res = await authService.registerPlayer({ fullName, email, password })
        setNeedsEmailConfirm(res.needsEmailVerification)
        await refreshProfile()
        toast({
          variant: 'success',
          title: 'Registration Received',
          description: 'Your application has entered administrator review.',
        })
      } catch (err) {
        setRegisteredPendingScreen(false)
        setErrorMsg(err instanceof Error ? err.message : 'Registration failed.')
      } finally {
        setSubmitting(false)
      }
    } else {
      setSubmitting(true)
      try {
        await authService.signIn(email, password)
        await refreshProfile()
        toast({
          variant: 'success',
          title: 'Signed In to GPL',
        })
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Invalid credentials.')
      } finally {
        setSubmitting(false)
      }
    }
  }

  if (registeredPendingScreen) {
    return (
      <div className="relative z-10 mx-auto max-w-2xl px-4 py-16 sm:px-6">
        <div className="border border-[#C7A35A]/50 bg-[#17181A] p-8 sm:p-10">
          <div className="flex items-center justify-between gap-4 border-b border-[#252628] pb-6">
            <div className="flex items-center gap-3">
              <GplCrest size={42} />
              <span className="font-condensed text-xs font-bold uppercase tracking-[0.22em] text-[#C7A35A]">
                Gibbars Premier League // Player Entry
              </span>
            </div>
            <StatusPill status="pending_initial_review" />
          </div>

          <h1 className="mt-8 font-display text-4xl tracking-wider text-[#F2F0E9] sm:text-5xl">
            YOUR GPL JOURNEY STARTS HERE.
          </h1>

          <div className="mt-6 border-l-2 border-[#C7A35A] bg-[#101112] p-5">
            <p className="font-condensed text-xs font-bold uppercase tracking-[0.2em] text-[#A3A096]">
              Current Status
            </p>
            <p className="mt-1 font-display text-2xl tracking-wider text-[#C7A35A]">
              REGISTRATION UNDER REVIEW
            </p>
          </div>

          <p className="mt-6 text-sm leading-relaxed text-[#A3A096]">
            Your initial player registration has been logged. The GPL Central
            Administrator must verify and approve your registration before you can
            complete your player profile and enter the auction pool.
          </p>

          {needsEmailConfirm && (
            <div className="mt-4 flex items-start gap-2.5 border border-[#2E3033] bg-[#101112] p-4 text-xs text-[#F2F0E9]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#C7A35A]" />
              <span>
                Please check your inbox (<strong className="text-[#C7A35A]">{email}</strong>)
                to verify your email address if email confirmation is enabled on this
                project.
              </span>
            </div>
          )}

          <div className="mt-8 flex flex-wrap gap-4">
            <button
              type="button"
              onClick={() => navigate('/player')}
              className="inline-flex items-center gap-2 bg-[#E53935] px-6 py-3 font-condensed text-xs font-bold uppercase tracking-[0.2em] text-[#F2F0E9] hover:bg-[#c62828]"
            >
              View Status Desk
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="border border-[#2E3033] bg-[#101112] px-6 py-3 font-condensed text-xs font-bold uppercase tracking-[0.2em] text-[#A3A096] hover:text-[#F2F0E9]"
            >
              Return Home
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="relative z-10 mx-auto grid max-w-5xl grid-cols-1 gap-8 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:py-20">
      {/* Left Editorial Brief */}
      <div className="flex flex-col justify-between border border-[#252628] bg-[#17181A] p-8 lg:col-span-5">
        <div>
          <div className="flex items-center gap-3">
            <GplCrest size={40} />
            <span className="font-condensed text-xs font-bold uppercase tracking-[0.22em] text-[#C7A35A]">
              Edition 01 Access
            </span>
          </div>
          <h1 className="mt-6 font-display text-4xl tracking-wider text-[#F2F0E9] sm:text-5xl">
            ENTER THE GPL ARENA
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-[#A3A096]">
            Register as a cricket player to enter the official review pipeline, or sign
            in with your Owner, Captain, or Player credentials.
          </p>
        </div>

        <div className="mt-8 space-y-3 border-t border-[#252628] pt-6 text-xs text-[#A3A096]">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 text-[#C7A35A]" />
            <span>Role-based access enforced server-side via PostgreSQL RLS</span>
          </div>
          <div className="flex items-center gap-2.5">
            <User className="h-4 w-4 text-[#E53935]" />
            <span>Captains are appointed by the Owner from approved players</span>
          </div>
        </div>
      </div>

      {/* Right Auth Form */}
      <div className="border border-[#2E3033] bg-[#17181A] p-8 lg:col-span-7">
        <div className="grid grid-cols-2 border border-[#252628] bg-[#101112] p-1">
          <button
            type="button"
            onClick={() => {
              setMode('signin')
              setErrorMsg(null)
            }}
            className={`py-2.5 font-condensed text-xs font-bold uppercase tracking-[0.2em] transition-colors ${
              mode === 'signin'
                ? 'bg-[#E53935] text-[#F2F0E9]'
                : 'text-[#A3A096] hover:text-[#F2F0E9]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register')
              setErrorMsg(null)
            }}
            className={`py-2.5 font-condensed text-xs font-bold uppercase tracking-[0.2em] transition-colors ${
              mode === 'register'
                ? 'bg-[#E53935] text-[#F2F0E9]'
                : 'text-[#A3A096] hover:text-[#F2F0E9]'
            }`}
          >
            Player Registration
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-7 space-y-5">
          {mode === 'register' && (
            <div>
              <label className="block font-condensed text-xs font-bold uppercase tracking-[0.18em] text-[#A3A096]">
                Full Name
              </label>
              <div className="relative mt-2">
                <User className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#A3A096]" />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Aarav Sharma"
                  className="w-full border border-[#2E3033] bg-[#101112] py-3 pr-4 pl-10 text-sm text-[#F2F0E9] placeholder-[#A3A096]/50 focus:border-[#C7A35A] focus:outline-none"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block font-condensed text-xs font-bold uppercase tracking-[0.18em] text-[#A3A096]">
              Email Address
            </label>
            <div className="relative mt-2">
              <Mail className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#A3A096]" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="player@example.com"
                className="w-full border border-[#2E3033] bg-[#101112] py-3 pr-4 pl-10 text-sm text-[#F2F0E9] placeholder-[#A3A096]/50 focus:border-[#C7A35A] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block font-condensed text-xs font-bold uppercase tracking-[0.18em] text-[#A3A096]">
              Password
            </label>
            <div className="relative mt-2">
              <Lock className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#A3A096]" />
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter password'}
                className="w-full border border-[#2E3033] bg-[#101112] py-3 pr-4 pl-10 text-sm text-[#F2F0E9] placeholder-[#A3A096]/50 focus:border-[#C7A35A] focus:outline-none"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="border border-[#E53935]/50 bg-[#E53935]/10 px-4 py-3 text-xs text-[#F2F0E9]">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 bg-[#E53935] px-6 py-3.5 font-condensed text-xs font-bold uppercase tracking-[0.22em] text-[#F2F0E9] transition-colors hover:bg-[#c62828] disabled:opacity-50"
          >
            {submitting
              ? 'Authenticating...'
              : mode === 'register'
                ? 'Submit Player Registration'
                : 'Sign In to GPL'}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  )
}
