import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { parseRangeParams } from '../services/salesReport.js'

/** FLOW-ANALYTICS-06: the presets the date filter must offer. */
export const RANGE_PRESETS = [
  { value: 'Today', label: 'Today' },
  { value: 'Week', label: 'This Week' },
  { value: 'Month', label: 'This Month' },
  { value: 'Custom', label: 'Custom' },
]

/**
 * The Analytics time period, kept in the URL (`?range=&from=&to=`) so it
 * survives moving between the Analytics pages, the back button and a reload.
 * Other query params on the page (search, sort...) are left untouched.
 */
export function useAnalyticsRange() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { range, from, to } = parseRangeParams(searchParams)

  const write = useCallback(
    (next) => {
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev)
          params.set('range', next.range)
          if (next.range === 'Custom') {
            params.set('from', next.from)
            params.set('to', next.to)
          } else {
            params.delete('from')
            params.delete('to')
          }
          return params
        },
        { replace: true }
      )
    },
    [setSearchParams]
  )

  const setRange = useCallback((value) => write({ range: value, from, to }), [write, from, to])
  const setCustom = useCallback((nextFrom, nextTo) => write({ range: 'Custom', from: nextFrom, to: nextTo }), [write])

  // One window object every filter, chart and export reads, so a report
  // always describes the range on screen.
  const customWindow = useMemo(() => {
    if (range !== 'Custom' || !from || !to) return null
    const start = new Date(`${from}T00:00:00`).getTime()
    const end = new Date(`${to}T23:59:59`).getTime() + 1
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null
    return { from: start, to: end, duration: end - start }
  }, [range, from, to])

  const query = range === 'Custom' ? `?range=Custom&from=${from}&to=${to}` : `?range=${range}`
  const label =
    range === 'Custom' && customWindow
      ? `Custom: ${from} to ${to}`
      : RANGE_PRESETS.find((preset) => preset.value === range)?.label || range

  return { range, from, to, setRange, setCustom, customWindow, query, label }
}
