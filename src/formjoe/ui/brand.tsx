/**
 * FormJoe brand marks. The speech-bubble "full stop that talks" is always azure; it is the only
 * coloured part of the logo. The bubble alone is Joe's avatar (on a jet tile) and the favicon.
 */

export function Bubble({ size = 10, color = 'var(--color-accent)', className = '' }: { size?: number; color?: string; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden className={className}>
      <circle cx="11" cy="8.5" r="7" fill={color} />
      <path d="M6 13 L3.5 19 L10.5 15 Z" fill={color} />
    </svg>
  )
}

/** form + italic joe + azure bubble. `size` is the font size in px. */
export function Wordmark({ size = 28, className = '' }: { size?: number; className?: string }) {
  return (
    <span className={`font-display inline-flex items-end leading-none ${className}`} style={{ fontSize: size }} aria-label="FormJoe">
      form<i>joe</i>
      <Bubble size={Math.round(size * 0.36)} className="ml-[0.06em] mb-[0.08em]" />
    </span>
  )
}

/** Joe's chat avatar: the azure bubble on a jet tile. A venue logo replaces it when set. */
export function JoeAvatar({ logo, color, size = 36 }: { logo?: string; color?: string; size?: number }) {
  return (
    <span aria-hidden className="shrink-0 grid place-items-center overflow-hidden rounded-[10px]" style={{ width: size, height: size, background: logo ? 'white' : 'var(--color-ink)', boxShadow: logo ? 'inset 0 0 0 1px var(--color-line)' : undefined }}>
      {logo ? <img src={logo} alt="" className="h-6 w-6 object-contain" /> : <Bubble size={Math.round(size * 0.5)} color={color ?? 'var(--color-accent)'} />}
    </span>
  )
}

/** "Powered by formjoe." for client-facing footers; the venue's brand leads the screen. */
export function PoweredBy({ className = '' }: { className?: string }) {
  return (
    <a href="https://formjoe.com" target="_blank" rel="noreferrer" className={`inline-flex items-end gap-1 text-[13px] text-soft hover:text-ink ${className}`}>
      Powered by <Wordmark size={15} />
    </a>
  )
}
