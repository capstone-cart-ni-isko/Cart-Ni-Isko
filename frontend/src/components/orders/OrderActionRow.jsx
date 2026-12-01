/**
 * One follow-up action on an order (Rate & Review, Returns & Refunds): a round
 * orange icon, a short title and description, and the action on the right.
 * On phones the action drops under the text, lined up with it.
 * Shared by the order details popup and the full order page.
 */
export default function OrderActionRow({ icon, title, description, action, className = '' }) {
  return (
    <div
      className={`flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 p-4 rounded-2xl border border-slate-200 bg-white shadow-2xs dark:bg-[var(--surface)] dark:border-[var(--line)] ${className}`}
    >
      <div className="flex items-center gap-3.5 flex-1 min-w-0">
        <span className="w-11 h-11 rounded-full bg-orange-50 text-brand-orange flex items-center justify-center shrink-0 dark:bg-orange-950/40 dark:text-orange-400">
          {icon}
        </span>
        <div className="min-w-0">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-[var(--ink)]">{title}</h3>
          <p className="text-xs text-slate-500 dark:text-[var(--muted)] mt-1 leading-relaxed">{description}</p>
        </div>
      </div>
      <div className="pl-[3.625rem] sm:pl-0 sm:shrink-0">{action}</div>
    </div>
  )
}

/** Outlined orange action used inside the row (a button or a link). */
export const ORDER_ACTION_BUTTON =
  'inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-xl border border-brand-orange/50 bg-orange-50/60 text-brand-orange text-xs font-semibold hover:bg-orange-100 transition-colors cursor-pointer whitespace-nowrap dark:bg-orange-950/30 dark:hover:bg-orange-950/50'

const ICON = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.85,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
}

export function StarOutlineIcon({ className = 'w-5 h-5' }) {
  return (
    <svg {...ICON} className={className}>
      <path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z" />
    </svg>
  )
}

export function StarSolidIcon({ className = 'w-3.5 h-3.5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z" />
    </svg>
  )
}

export function ReturnIcon({ className = 'w-5 h-5' }) {
  return (
    <svg {...ICON} className={className}>
      <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
      <path d="M8 16H3v5" />
    </svg>
  )
}

export function MailIcon({ className = 'w-3.5 h-3.5' }) {
  return (
    <svg {...ICON} className={className}>
      <rect width="20" height="16" x="2" y="4" rx="2" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    </svg>
  )
}
