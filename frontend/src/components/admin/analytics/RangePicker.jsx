import { RANGE_PRESETS } from '../../../hooks/useAnalyticsRange.js'

/**
 * Today / This Week / This Month / Custom picker shared by every Analytics
 * page. The caller passes the value from `useAnalyticsRange()`.
 */
export default function RangePicker({ range, from, to, setRange, setCustom }) {
  return (
    <>
      <div className="flex bg-white p-1 rounded-xl border border-gray-200/80 shadow-2xs">
        {RANGE_PRESETS.map((preset) => (
          <button
            key={preset.value}
            type="button"
            onClick={() => setRange(preset.value)}
            aria-pressed={range === preset.value}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
              range === preset.value
                ? 'bg-brand-orange text-white shadow-xs'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            {preset.label}
          </button>
        ))}
      </div>

      {range === 'Custom' && (
        <div className="flex items-center gap-1.5 bg-white px-2 py-1 rounded-xl border border-gray-200/80 shadow-2xs">
          <input
            type="date"
            value={from}
            max={to}
            onChange={(e) => e.target.value && setCustom(e.target.value, to)}
            aria-label="Custom range start"
            className="text-xs font-bold text-gray-700 focus:outline-none"
          />
          <span className="text-xs text-gray-400">to</span>
          <input
            type="date"
            value={to}
            min={from}
            onChange={(e) => e.target.value && setCustom(from, e.target.value)}
            aria-label="Custom range end"
            className="text-xs font-bold text-gray-700 focus:outline-none"
          />
        </div>
      )}
    </>
  )
}
