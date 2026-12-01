/* eslint-disable react-refresh/only-export-components */

/**
 * Notification icon set: one library's geometry (Lucide, drawn inline like
 * the rest of the app's icons in Icons.jsx), outline only, round caps and
 * joins, one stroke weight.
 *
 * Optical sizing: every glyph renders in the same 20px box, but wide or dense
 * glyphs (truck, receipt, QR code, calendar) read heavier than a circle at
 * the same size, so each carries a scale. The stroke is divided by that scale,
 * so every icon keeps the same visible line weight.
 */
const NOTIF_STROKE = 1.85

const NOTIF_GLYPHS = {
  box: {
    scale: 0.96,
    body: (
      <>
        <path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z" />
        <path d="M12 22V12" />
        <path d="m3.3 7 7.703 4.734a2 2 0 0 0 1.994 0L20.7 7" />
        <path d="m7.5 4.27 9 5.15" />
      </>
    ),
  },
  'package-check': {
    scale: 0.96,
    body: (
      <>
        <path d="m16 16 2 2 4-4" />
        <path d="M21 10V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l2-1.14" />
        <path d="m7.5 4.27 9 5.15" />
        <polyline points="3.29 7 12 12 20.71 7" />
        <line x1="12" x2="12" y1="22" y2="12" />
      </>
    ),
  },
  'credit-card': {
    scale: 0.94,
    body: (
      <>
        <rect width="20" height="14" x="2" y="5" rx="2" />
        <line x1="2" x2="22" y1="10" y2="10" />
      </>
    ),
  },
  qr: {
    scale: 0.88,
    body: (
      <>
        <rect width="5" height="5" x="3" y="3" rx="1" />
        <rect width="5" height="5" x="16" y="3" rx="1" />
        <rect width="5" height="5" x="3" y="16" rx="1" />
        <path d="M21 16h-3a2 2 0 0 0-2 2v3" />
        <path d="M21 21v.01" />
        <path d="M12 7v3a2 2 0 0 1-2 2H7" />
        <path d="M3 12h.01" />
        <path d="M12 3h.01" />
        <path d="M12 16v.01" />
        <path d="M16 12h1" />
        <path d="M21 12v.01" />
        <path d="M12 21v-1" />
      </>
    ),
  },
  truck: {
    scale: 0.92,
    body: (
      <>
        <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" />
        <path d="M15 18H9" />
        <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14" />
        <circle cx="17" cy="18" r="2" />
        <circle cx="7" cy="18" r="2" />
      </>
    ),
  },
  calendar: {
    scale: 0.92,
    body: (
      <>
        <path d="M8 2v4" />
        <path d="M16 2v4" />
        <rect width="18" height="18" x="3" y="4" rx="2" />
        <path d="M3 10h18" />
      </>
    ),
  },
  'calendar-check': {
    scale: 0.92,
    body: (
      <>
        <path d="M8 2v4" />
        <path d="M16 2v4" />
        <rect width="18" height="18" x="3" y="4" rx="2" />
        <path d="M3 10h18" />
        <path d="m9 16 2 2 4-4" />
      </>
    ),
  },
  alert: {
    scale: 1,
    body: (
      <>
        <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
        <path d="M12 9v4" />
        <path d="M12 17h.01" />
      </>
    ),
  },
  megaphone: {
    scale: 0.96,
    body: (
      <>
        <path d="m3 11 18-5v12L3 14v-3z" />
        <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
      </>
    ),
  },
  bag: {
    scale: 0.92,
    body: (
      <>
        <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
        <path d="M3 6h18" />
        <path d="M16 10a4 4 0 0 1-8 0" />
      </>
    ),
  },
  'check-circle': {
    scale: 1,
    body: (
      <>
        <circle cx="12" cy="12" r="10" />
        <path d="m9 12 2 2 4-4" />
      </>
    ),
  },
  receipt: {
    scale: 0.9,
    body: (
      <>
        <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" />
        <path d="M14 8H8" />
        <path d="M16 12H8" />
        <path d="M13 16H8" />
      </>
    ),
  },
  'clock-alert': {
    scale: 1,
    body: (
      <>
        <path d="M12 6v6l4 2" />
        <path d="M16 21.16a10 10 0 1 1 5-13.516" />
        <path d="M20 11.5v6" />
        <path d="M20 21.5h.01" />
      </>
    ),
  },
  'x-circle': {
    scale: 1,
    body: (
      <>
        <circle cx="12" cy="12" r="10" />
        <path d="m15 9-6 6" />
        <path d="m9 9 6 6" />
      </>
    ),
  },
  star: {
    scale: 0.98,
    body: (
      <path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z" />
    ),
  },
  key: {
    scale: 0.96,
    body: (
      <>
        <path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4" />
        <path d="m21 2-9.6 9.6" />
        <circle cx="7.5" cy="15.5" r="5.5" />
      </>
    ),
  },
  bell: {
    scale: 0.96,
    body: (
      <>
        <path d="M10.268 21a2 2 0 0 0 3.464 0" />
        <path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" />
      </>
    ),
  },
}

export function NotifIcon({ icon, className = 'w-5 h-5' }) {
  const glyph = NOTIF_GLYPHS[icon] || NOTIF_GLYPHS.bell
  const { scale } = glyph
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={NOTIF_STROKE / scale}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <g transform={scale === 1 ? undefined : `translate(12 12) scale(${scale}) translate(-12 -12)`}>
        {glyph.body}
      </g>
    </svg>
  )
}

/**
 * Colour tokens for the icon tile, one scale for every kind: background 50,
 * border 200, stroke 600 - or the "strong" step (100 / 300 / 700) for the
 * shade that has to stand out. Theme orange and blue, plus green and red.
 */
export const NOTIF_TONES = {
  // Needs the customer to act.
  ready: 'bg-orange-100 border-orange-300 text-orange-700 dark:bg-orange-950/70 dark:border-orange-700/70 dark:text-orange-300',
  orange: 'bg-orange-50 border-orange-200 text-orange-600 dark:bg-orange-950/40 dark:border-orange-800/60 dark:text-orange-400',
  navy: 'bg-blue-100 border-blue-300 text-blue-700 dark:bg-blue-950/70 dark:border-blue-700/70 dark:text-blue-300',
  blue: 'bg-blue-50 border-blue-200 text-blue-600 dark:bg-blue-950/40 dark:border-blue-800/60 dark:text-blue-400',
  paleBlue: 'bg-sky-50 border-sky-200 text-sky-600 dark:bg-sky-950/40 dark:border-sky-800/60 dark:text-sky-400',
  emerald: 'bg-emerald-50 border-emerald-200 text-emerald-600 dark:bg-emerald-950/40 dark:border-emerald-800/60 dark:text-emerald-400',
  rose: 'bg-rose-50 border-rose-200 text-rose-600 dark:bg-rose-950/40 dark:border-rose-800/60 dark:text-rose-400',
}

/**
 * Parses message string into contextual notification attributes:
 * title, category, semantic icon, badges, and clean text.
 */
export function inferNotificationDetails(rawMessage = '', explicitPriority = false) {
  const raw = String(rawMessage || '')
  const text = raw.toLowerCase()
  const priority = explicitPriority || /^\s*\[priority\]/i.test(raw) || text.includes('failed qr') || text.includes('low stock')
  // Delivery tags are for the system, not the reader: [PRIORITY], [FOLLOW-UP]
  // and the "(follow-up for notification #N)" trailer.
  const cleanMessage = raw
    .replace(/\[\s*(priority|follow-?up)\s*\]/gi, '')
    .replace(/\(\s*follow-?up for notification #\d+\s*\)/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()

  // Match order number (#123 or order 123)
  const orderMatch = raw.match(/order\s*(?:#|no\.?|id:?\s*)?(\d+)/i)
  const orderNumber = orderMatch ? `#${orderMatch[1]}` : null

  const tone = NOTIF_TONES


  let category = 'system'
  let title = priority ? 'Priority Notice' : 'System Notice'
  let icon = 'bell'
  let iconBg = tone.paleBlue
  let tag = 'General'
  let tagClass = tone.paleBlue

  const specific = [
    [/refund request was not approved/, 'orders', 'Refund Not Approved', 'x-circle', 'rose'],
    [/refund of .* was approved/, 'payment', 'Refund Approved', 'credit-card', 'emerald'],
    [/refund requested|refund request was received/, 'orders', 'Refund Requested', 'credit-card', 'orange'],
    [/not claimed|unclaimed|missed/, 'orders', 'Missed Pickup', 'clock-alert', 'rose'],
    [/not attended/, 'appointment', 'Missed Visit', 'clock-alert', 'rose'],
    [/appointment.*unavailable/, 'appointment', 'Appointment Unavailable', 'x-circle', 'rose'],
    [/appointment.*cancelled/, 'appointment', 'Appointment Cancelled', 'x-circle', 'rose'],
    [/status changed to cancelled|order .*cancelled/, 'orders', 'Order Cancelled', 'x-circle', 'rose'],
    [/items are ready.*delivery/, 'orders', 'Order Ready', 'package-check', 'ready'],
    [/items are ready|is ready! book your pickup slot|ready to claim|ready for pickup|changed to to claim/, 'orders', 'Ready to Claim', 'package-check', 'ready'],
    [/has been claimed/, 'orders', 'Order Claimed', 'check-circle', 'emerald'],
    [/received successfully/, 'orders', 'Order Received', 'check-circle', 'emerald'],
    [/your pickup for order .* is booked/, 'orders', 'Pickup Slot Booked', 'calendar-check', 'blue'],
    [/has been placed/, 'orders', 'Order Placed', 'receipt', 'orange'],
    [/out for delivery|courier|ready to ship/, 'orders', 'Delivery Update', 'truck', 'navy'],
    [/verification code/, 'security', 'Verification Code', 'key', 'paleBlue'],
    [/review .* approved/, 'system', 'Review Approved', 'star', 'orange'],
  ]
  const rule = specific.find(([pattern]) => pattern.test(text))

  if (rule) {
    const [, ruleCategory, ruleTitle, ruleIcon, ruleTone] = rule
    category = ruleCategory
    title = ruleTitle
    icon = ruleIcon
    iconBg = tone[ruleTone]
    tag = ruleTitle
    tagClass = tone[ruleTone]
  } else if (text.includes('failed qr') || text.includes('does not match') || text.includes('invalid qr')) {
    category = 'security'
    title = 'QR Scan Alert'
    icon = 'qr'
    iconBg = tone.rose
    tag = 'Scan Error'
    tagClass = tone.rose
  } else if (text.includes('claimed')) {
    category = 'orders'
    title = 'Order Claimed'
    icon = 'box'
    iconBg = tone.emerald
    tag = 'Claimed'
    tagClass = tone.emerald
  } else if (text.includes('payment') || text.includes('paid') || text.includes('refund')) {
    category = 'payment'
    title = text.includes('refund') ? 'Refund Processed' : 'Payment Received'
    icon = 'credit-card'
    iconBg = tone.emerald
    tag = 'Payment'
    tagClass = tone.emerald
  } else if (text.includes('low stock') || text.includes('out of stock')) {
    category = 'inventory'
    title = 'Low Stock Alert'
    icon = 'alert'
    iconBg = tone.ready
    tag = 'Inventory'
    tagClass = tone.ready
  } else if (text.includes('ready for pickup') || text.includes('ready to claim')) {
    category = 'orders'
    title = 'Ready for Pickup'
    icon = 'box'
    iconBg = tone.ready
    tag = 'Ready'
    tagClass = tone.ready
  } else if (text.includes('order') || text.includes('deliver') || text.includes('pickup') || text.includes('processing')) {
    category = 'orders'
    title = text.includes('placed') ? 'Order Placed' : 'Order Update'
    icon = text.includes('deliver') ? 'truck' : 'box'
    // Pale blue, so orange stays the signal for "Ready to Claim".
    iconBg = tone.paleBlue
    tag = 'Orders'
    tagClass = tone.paleBlue
  } else if (text.includes('appointment') || text.includes('schedule') || text.includes('slot') || text.includes('visit')) {
    category = 'appointment'
    title = 'Appointment Update'
    icon = 'calendar'
    iconBg = tone.blue
    tag = 'Appointment'
    tagClass = tone.blue
  } else if (text.includes('promo') || text.includes('voucher') || text.includes('sale') || text.includes('discount')) {
    category = 'promotions'
    title = 'Promotion'
    icon = 'bag'
    iconBg = tone.orange
    tag = 'Promo'
    tagClass = tone.orange
  } else if (text.includes('broadcast') || text.includes('announcement') || text.includes('notice')) {
    category = 'announcement'
    title = 'Store Announcement'
    icon = 'megaphone'
    iconBg = tone.navy
    tag = 'Broadcast'
    tagClass = tone.navy
  }

  return {
    cleanMessage,
    priority,
    orderNumber,
    category,
    title,
    icon,
    iconBg,
    tag,
    tagClass,
  }
}

/**
 * Standardized Notification Card Component
 * Shared across Customer and Admin portals for visual cohesion and readability.
 */
export default function NotificationCard({
  notification,
  onClick,
  actionLabel = 'View details →',
  showMeta = true,
  // false: just icon, title, time and message - the whole card is the link.
  showFooter = true,
  className = '',
}) {
  const isUnread = Boolean(notification.unread ?? !notification.read)
  const isPriority = Boolean(notification.priority)
  const handleKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onClick?.(notification)
    }
  }

  return (
    <article
      role="button"
      tabIndex={0}
      onClick={() => onClick?.(notification)}
      onKeyDown={handleKeyDown}
      aria-label={`${isUnread ? 'Unread: ' : ''}${notification.title}`}
      className={`group relative rounded-xl border bg-white border-slate-200 shadow-2xs transition-colors duration-150 cursor-pointer p-4 select-none hover:border-slate-300 hover:bg-slate-50/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange/40 dark:bg-[var(--surface-2)] dark:border-[var(--line)] ${className}`}
    >
      <div className="flex items-start gap-3.5 sm:gap-4">
        {/* Leading Category/Status Icon */}
        <div
          className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${notification.iconBg}`}
        >
          <NotifIcon icon={notification.icon} className="w-5 h-5" />
        </div>

        {/* Content Body */}
        <div className="flex-1 min-w-0">
          {/* Header row: Title + Unread indicator on left, Timestamp on right */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex items-center gap-2 flex-wrap">
              {isUnread && (
                <span aria-hidden="true" className="w-2 h-2 rounded-full bg-brand-orange shrink-0" />
              )}
              <h3
                className={`text-sm sm:text-base tracking-tight leading-snug truncate ${
                  isUnread
                    ? 'font-bold text-slate-900 dark:text-[var(--ink)]'
                    : 'font-semibold text-slate-700 dark:text-[var(--ink-2)]'
                }`}
              >
                {notification.title}
              </h3>
            </div>

            <span className="text-2xs sm:text-xs font-medium text-slate-400 dark:text-[var(--muted)] shrink-0 pt-0.5 whitespace-nowrap">
              {notification.time}
            </span>
          </div>

          {/* Description Text */}
          <p
            className={`text-xs sm:text-sm mt-1 leading-relaxed break-words line-clamp-3 ${
              isUnread ? 'text-slate-600 dark:text-[var(--ink)]/80' : 'text-slate-500 dark:text-[var(--muted)]'
            }`}
          >
            {notification.message}
          </p>

          {/* Footer Metadata Row */}
          {showFooter && (
          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-[var(--line)] flex items-center justify-between gap-3 flex-wrap">
            {/* Badges container */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {/* Priority badge - staff portal only */}
              {showMeta && isPriority && (
                <span className="inline-flex items-center gap-1 h-6 px-2 rounded-md text-2xs font-semibold bg-amber-50 text-amber-700 border border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                  Priority
                </span>
              )}

              {/* Order number tag - staff portal only */}
              {showMeta && notification.orderNumber && (
                <span className="inline-flex items-center h-6 px-2 rounded-md text-2xs font-semibold tabular-nums bg-orange-50 text-brand-orange border border-orange-200/60 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/60">
                  {notification.orderNumber}
                </span>
              )}

              {/* Semantic category tag */}
              {notification.tag && (
                <span
                  className={`inline-flex items-center h-6 px-2 rounded-md text-2xs font-semibold border ${notification.tagClass}`}
                >
                  {notification.tag}
                </span>
              )}

              {/* Read status removed as requested */}
            </div>

            {/* Actions */}
            <div className="flex items-center gap-1 text-xs font-semibold text-slate-500 group-hover:text-brand-orange transition-colors shrink-0">
              <span>{actionLabel}</span>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
              >
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </div>
          </div>
          )}
        </div>
      </div>
    </article>
  )
}
