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

/** Clickable table row: mouse, Enter and Space all open it. */
export function rowLinkProps(onOpen) {
  if (!onOpen) return {}
  return {
    role: 'link',
    tabIndex: 0,
    onClick: onOpen,
    onKeyDown: (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        onOpen()
      }
    },
    className:
      'cursor-pointer hover:bg-gray-50 transition-colors focus:outline-none focus-visible:bg-orange-50/60',
  }
}
