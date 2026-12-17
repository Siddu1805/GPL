import { useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { Bell, LogOut, Menu, Radio, Shield, Trophy, User, Users, X } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { GplCrest } from '../brand/GplCrest'

export function Navbar() {
  const { user, profile, signOut } = useAuth()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)

  const handleSignOut = async () => {
    await signOut()
    setMobileOpen(false)
    navigate('/')
  }

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `font-condensed text-xs font-bold uppercase tracking-[0.16em] transition-colors ${
      isActive ? 'text-[#C7A35A]' : 'text-[#A3A096] hover:text-[#F2F0E9]'
    }`

  return (
    <header className="sticky top-0 z-40 border-b border-[#252628] bg-[#101112]/92 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link to="/" className="flex items-center gap-3">
          <GplCrest size={38} />
          <div className="leading-none">
            <span className="font-display text-2xl tracking-wider text-[#F2F0E9]">
              GPL
            </span>
            <span className="block font-condensed text-[10px] font-bold uppercase tracking-[0.26em] text-[#C7A35A]">
              Gibbars Premier League
            </span>
          </div>
        </Link>

        {/* Desktop navigation */}
        <nav className="hidden items-center gap-7 md:flex">
          <NavLink to="/" className={navLinkClass}>
            Tournament
          </NavLink>
          <NavLink to="/auction" className={navLinkClass}>
            <span className="inline-flex items-center gap-1.5">
              <Radio className="h-3.5 w-3.5 text-[#E53935]" />
              Live Auction
            </span>
          </NavLink>
          <NavLink to="/squads" className={navLinkClass}>
            <span className="inline-flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5" />
              Squads
            </span>
          </NavLink>
          <NavLink to="/compare" className={navLinkClass}>
            Compare
          </NavLink>
          <NavLink to="/results" className={navLinkClass}>
            Results
          </NavLink>

          {user && profile?.role === 'owner' && (
            <NavLink to="/admin" className={navLinkClass}>
              <span className="inline-flex items-center gap-1.5 text-[#C7A35A]">
                <Shield className="h-3.5 w-3.5" />
                Owner Desk
              </span>
            </NavLink>
          )}
          {user && profile?.role === 'captain' && (
            <NavLink to="/captain" className={navLinkClass}>
              <span className="inline-flex items-center gap-1.5 text-[#C7A35A]">
                <Trophy className="h-3.5 w-3.5" />
                Captain Desk
              </span>
            </NavLink>
          )}
          {user && (
            <NavLink to="/player" className={navLinkClass}>
              <span className="inline-flex items-center gap-1.5">
                <User className="h-3.5 w-3.5" />
                My Profile
              </span>
            </NavLink>
          )}
        </nav>

        {/* Right actions */}
        <div className="hidden items-center gap-3 md:flex">
          {user ? (
            <>
              <Link
                to="/notifications"
                className="flex h-9 w-9 items-center justify-center border border-[#252628] bg-[#17181A] text-[#A3A096] transition-colors hover:border-[#C7A35A] hover:text-[#F2F0E9]"
                title="Notifications"
              >
                <Bell className="h-4 w-4" />
              </Link>
              <div className="border border-[#252628] bg-[#17181A] px-3 py-1.5 text-right">
                <p className="font-condensed text-xs font-bold uppercase tracking-wider text-[#F2F0E9]">
                  {profile?.full_name ?? user.email}
                </p>
                <p className="font-mono text-[10px] uppercase text-[#C7A35A]">
                  {profile?.role ?? 'player'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="flex h-9 items-center gap-1.5 border border-[#252628] bg-[#17181A] px-3 font-condensed text-xs font-bold uppercase tracking-widest text-[#A3A096] transition-colors hover:border-[#E53935] hover:text-[#F2F0E9]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Exit
              </button>
            </>
          ) : (
            <Link
              to="/auth"
              className="border border-[#E53935] bg-[#E53935] px-5 py-2 font-condensed text-xs font-bold uppercase tracking-[0.18em] text-[#F2F0E9] transition-colors hover:bg-[#c62828]"
            >
              Enter GPL
            </Link>
          )}
        </div>

        {/* Mobile menu toggle */}
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          className="flex h-10 w-10 items-center justify-center border border-[#252628] bg-[#17181A] text-[#F2F0E9] md:hidden"
          aria-label="Toggle navigation"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="border-t border-[#252628] bg-[#101112] px-4 py-4 md:hidden">
          <div className="flex flex-col gap-3">
            <NavLink to="/" onClick={() => setMobileOpen(false)} className={navLinkClass}>
              Tournament
            </NavLink>
            <NavLink to="/auction" onClick={() => setMobileOpen(false)} className={navLinkClass}>
              Live Auction
            </NavLink>
            <NavLink to="/squads" onClick={() => setMobileOpen(false)} className={navLinkClass}>
              Squads
            </NavLink>
            <NavLink to="/compare" onClick={() => setMobileOpen(false)} className={navLinkClass}>
              Compare Teams
            </NavLink>
            <NavLink to="/results" onClick={() => setMobileOpen(false)} className={navLinkClass}>
              Auction Results
            </NavLink>
            {user && profile?.role === 'owner' && (
              <NavLink to="/admin" onClick={() => setMobileOpen(false)} className={navLinkClass}>
                Owner Desk
              </NavLink>
            )}
            {user && profile?.role === 'captain' && (
              <NavLink to="/captain" onClick={() => setMobileOpen(false)} className={navLinkClass}>
                Captain Desk
              </NavLink>
            )}
            {user && (
              <>
                <NavLink to="/player" onClick={() => setMobileOpen(false)} className={navLinkClass}>
                  My Profile
                </NavLink>
                <NavLink to="/notifications" onClick={() => setMobileOpen(false)} className={navLinkClass}>
                  Notifications
                </NavLink>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="mt-2 border border-[#E53935] px-4 py-2 text-left font-condensed text-xs font-bold uppercase tracking-widest text-[#E53935]"
                >
                  Sign Out
                </button>
              </>
            )}
            {!user && (
              <Link
                to="/auth"
                onClick={() => setMobileOpen(false)}
                className="mt-2 bg-[#E53935] px-4 py-2.5 text-center font-condensed text-xs font-bold uppercase tracking-widest text-[#F2F0E9]"
              >
                Enter GPL
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  )
}
