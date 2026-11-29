import { BAR_FILL } from './format.js'

/* Shared pieces of the Analytics drill-down pages, matching SalesOverview. */

/** A share bar, same look as "Sales by category" on the overview. */
export function ShareBar({ share, max = 1 }) {
  const width = max > 0 ? Math.max(share > 0 ? 1 : 0, (share / max) * 100) : 0
  return (
    <div className="h-2.5 w-full min-w-[4rem] rounded-full bg-gray-100 overflow-hidden" aria-hidden="true">
      <div className={`h-full rounded-r-[4px] ${BAR_FILL}`} style={{ width: `${width}%` }} />
    </div>
  )
}

export function Chevron() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-4 h-4 text-gray-300" aria-hidden="true">
      <polyline points="9 18 15 12 9 6" />
    </svg>
  )
}

export function EmptyState({ children }) {
  return <p className="text-xs text-gray-400 py-8 text-center font-semibold">{children}</p>
}
