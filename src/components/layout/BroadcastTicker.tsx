const TICKER_ITEMS = [
  'GPL AUCTION',
  'PLAYER DRAFT',
  'GIBBARS PREMIER LEAGUE',
  'TWO TEAMS • ONE TROPHY',
  'EVERY BID COUNTS',
  'OFFICIAL TOURNAMENT PLATFORM',
]

export function BroadcastTicker() {
  const repeated = [...TICKER_ITEMS, ...TICKER_ITEMS, ...TICKER_ITEMS, ...TICKER_ITEMS]

  return (
    <div className="relative z-20 overflow-hidden border-b border-[#252628] bg-[#17181A] py-2">
      <div className="animate-gpl-ticker flex items-center gap-8 whitespace-nowrap">
        {repeated.map((text, idx) => (
          <div key={`${text}-${idx}`} className="flex items-center gap-8">
            <span className="font-condensed text-xs font-bold uppercase tracking-[0.22em] text-[#A3A096]">
              {text}
            </span>
            <span className="h-1.5 w-1.5 rotate-45 bg-[#E53935]" />
          </div>
        ))}
      </div>
    </div>
  )
}
