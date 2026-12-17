import { Link } from 'react-router-dom'
import { GplCrest } from '../brand/GplCrest'

export function Footer() {
  return (
    <footer className="relative z-10 border-t border-[#252628] bg-[#101112] py-12">
      <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-8 px-4 sm:px-6 md:flex-row md:items-center lg:px-8">
        <div className="flex items-center gap-4">
          <GplCrest size={44} />
          <div>
            <p className="font-display text-2xl tracking-wider text-[#F2F0E9]">
              GIBBARS PREMIER LEAGUE
            </p>
            <p className="font-condensed text-xs uppercase tracking-[0.22em] text-[#A3A096]">
              Two Teams. One Trophy. Every Bid Counts.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 font-condensed text-xs font-bold uppercase tracking-[0.18em] text-[#A3A096]">
          <Link to="/" className="hover:text-[#F2F0E9]">
            Home
          </Link>
          <Link to="/auction" className="hover:text-[#F2F0E9]">
            Auction Room
          </Link>
          <Link to="/squads" className="hover:text-[#F2F0E9]">
            Team Squads
          </Link>
          <Link to="/compare" className="hover:text-[#F2F0E9]">
            Compare Teams
          </Link>
          <Link to="/results" className="hover:text-[#F2F0E9]">
            Auction Results
          </Link>
          <Link to="/auth" className="text-[#C7A35A] hover:text-[#F2F0E9]">
            Player Registration
          </Link>
        </div>
      </div>

      <div className="mx-auto mt-8 max-w-7xl border-t border-[#252628] px-4 pt-6 sm:px-6 lg:px-8">
        <p className="font-mono text-[11px] uppercase tracking-widest text-[#A3A096]/70">
          GPL Official Tournament &amp; Live Player Draft Platform • Edition 01
        </p>
      </div>
    </footer>
  )
}
