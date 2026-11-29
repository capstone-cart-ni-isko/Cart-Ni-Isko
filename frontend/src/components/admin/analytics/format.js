/* Formatting and row helpers shared by the Analytics drill-down pages. */

export const BAR_FILL = 'bg-[#2a78d6] dark:bg-[#3987e5]'
export const CARD = 'bg-white rounded-2xl p-6 border border-gray-100/90 shadow-xs'
export const TH = 'pb-3 pr-3'

export const peso = (value, digits = 2) =>
  `₱${(Number(value) || 0).toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`

export const pctLabel = (share) => {
  const value = (Number(share) || 0) * 100
  return `${value.toFixed(value > 0 && value < 10 ? 1 : 0)}%`
}

export const count = (n) => (Number(n) || 0).toLocaleString('en-US')

/**
 * A row the mouse can click anywhere on. Keyboard and screen-reader users use
 * the real <Link> in the row's name cell, which also allows Ctrl-click to
 * open a new tab; clicks on that link are left to it.
 */
export function rowLinkProps(onOpen) {
  if (!onOpen) return {}
  return {
    onClick: (e) => {
      if (e.target.closest('a, button, input, select')) return
      onOpen()
    },
    className: 'cursor-pointer hover:bg-gray-50 transition-colors',
  }
}

export const LINK_TEXT = 'hover:text-brand-orange hover:underline focus:outline-none focus-visible:underline focus-visible:text-brand-orange'

/** Router state that lets the product page's back button return here. */
export const fromHere = (location) => ({ from: location.pathname + location.search })
