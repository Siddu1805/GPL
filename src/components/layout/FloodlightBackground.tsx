export function FloodlightBackground() {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      aria-hidden="true"
    >
      {/* Stadium floodlight beams from upper corners */}
      <div
        className="absolute -left-40 -top-40 h-[520px] w-[520px] rounded-full opacity-25 blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(242,240,233,0.18) 0%, rgba(199,163,90,0.06) 40%, transparent 72%)',
        }}
      />
      <div
        className="absolute -right-40 -top-40 h-[520px] w-[520px] rounded-full opacity-25 blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(242,240,233,0.16) 0%, rgba(229,57,53,0.07) 42%, transparent 72%)',
        }}
      />

      {/* Subtle architectural pitch-line grid */}
      <div className="gpl-pitch-lines absolute inset-0 opacity-60" />

      {/* Oversized subtle watermark edition typography */}
      <div className="absolute -bottom-16 left-1/2 -translate-x-1/2 select-none whitespace-nowrap font-display text-[22vw] leading-none tracking-widest text-[#F2F0E9]/[0.018]">
        GPL 01
      </div>

      {/* Subtle film grain texture */}
      <div className="gpl-grain absolute inset-0" />
    </div>
  )
}
