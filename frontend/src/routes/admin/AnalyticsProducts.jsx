import { useMemo } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import AdminLayout from '../../components/admin/AdminLayout.jsx'
import StatCard from '../../components/admin/StatCard.jsx'
import BackButton from '../../components/ui/BackButton.jsx'
import RangePicker from '../../components/admin/analytics/RangePicker.jsx'
import { CARD, TH, LINK_TEXT, peso, pctLabel, count, rowLinkProps, fromHere } from '../../components/admin/analytics/format.js'
import { ShareBar, Chevron, EmptyState } from '../../components/admin/analytics/shared.jsx'
import { useAnalyticsOrders } from '../../hooks/useAnalyticsOrders.js'
import { buildProductReport } from '../../services/salesReport.js'
import { formatDateLabel } from '../../services/dashboard.js'
import { PRODUCT_CATEGORIES } from '../../data/productCategories.js'
import { getImageUrl } from '../../utils/imageUtils.js'

const PAGE_SIZE = 20

const SORTS = [
  { value: 'income', label: 'Income (high to low)', compare: (a, b) => b.income - a.income },
  { value: 'units', label: 'Units sold (high to low)', compare: (a, b) => b.units - a.units },
  { value: 'orders', label: 'Orders (high to low)', compare: (a, b) => b.orders - a.orders },
  {
    value: 'stock',
    label: 'Stock (low to high)',
    compare: (a, b) => (a.stock ?? Infinity) - (b.stock ?? Infinity),
  },
  {
    value: 'recent',
    label: 'Last sold (newest)',
    compare: (a, b) => String(b.lastSoldAt || '').localeCompare(String(a.lastSoldAt || '')),
  },
  { value: 'name', label: 'Name (A to Z)', compare: (a, b) => String(a.name).localeCompare(String(b.name)) },
]

const CONTROL =
  'h-8 px-2.5 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:border-slate-300 focus:outline-none focus:ring-0 focus:border-slate-300 cursor-pointer'
const PAGE_BTN =
  'w-8 h-8 rounded-md border border-gray-200 flex items-center justify-center text-gray-500 hover:bg-gray-100 disabled:opacity-40 disabled:hover:bg-transparent cursor-pointer disabled:cursor-default'

/** Analytics → Product Performance: every product ranked by income. */
export default function AnalyticsProducts() {
  const navigate = useNavigate()
  const location = useLocation()
  const { rangeOrders, products, period } = useAnalyticsOrders()
  const [searchParams, setSearchParams] = useSearchParams()

  // Search, category, sort and page live in the URL beside the period, so
  // returning from a product page lands on the same view.
  const q = searchParams.get('q') || ''
  const cat = searchParams.get('cat') || 'All'
  const sort = SORTS.some((s) => s.value === searchParams.get('sort')) ? searchParams.get('sort') : 'income'
  const page = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1)
  const setParam = (key, value, keepPage = false) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value === '' || value == null || (key === 'cat' && value === 'All') || (key === 'sort' && value === 'income')) {
          next.delete(key)
        } else {
          next.set(key, String(value))
        }
        if (!keepPage) next.delete('page')
        return next
      },
      { replace: true }
    )

  const report = useMemo(() => buildProductReport(rangeOrders, products), [rangeOrders, products])
  const categories = useMemo(
    () => [...new Set([...PRODUCT_CATEGORIES, ...report.map((r) => r.category).filter(Boolean)])],
    [report]
  )
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const compare = SORTS.find((s) => s.value === sort).compare
    return report
      .filter((r) => (cat === 'All' || r.category === cat) && (!needle || String(r.name).toLowerCase().includes(needle)))
      .sort((a, b) => compare(a, b) || a.rank - b.rank)
  }, [report, q, cat, sort])

  const pageCount = Math.max(1, Math.ceil(shown.length / PAGE_SIZE))
  const safePage = Math.min(page, pageCount)
  const pageRows = shown.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
  const firstPage = Math.max(1, Math.min(safePage - 2, pageCount - 4))
  const pageNumbers = Array.from({ length: Math.min(5, pageCount) }, (_, i) => firstPage + i)
  const maxShare = Math.max(0, ...report.map((r) => r.share))

  const sold = report.filter((r) => r.units > 0)
  const totalIncome = report.reduce((sum, r) => sum + r.income, 0)
  const unsold = report.filter((r) => r.inCatalog && r.units === 0).length

  return (
    <AdminLayout>
      <div className="space-y-6 animate-fade-in pb-10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <BackButton to={`/admin/analytics${period.query}`} />
            <div className="min-w-0">
              <h1 className="page-title text-gray-900 dark:text-[var(--ink)]">Product Performance</h1>
              <p className="text-xs lg:text-sm font-medium text-gray-500 mt-1">
                {period.label} · ranked by income from paid orders
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <RangePicker {...period} />
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard title="INCOME" value={peso(totalIncome)} subtitle="After discounts" />
          <StatCard title="PRODUCTS SOLD" value={count(sold.length)} subtitle={`of ${count(report.length)} products`} />
          <StatCard title="UNITS SOLD" value={count(sold.reduce((sum, r) => sum + r.units, 0))} subtitle="In this period" />
          <StatCard title="NOT SELLING" value={count(unsold)} subtitle="Listed products with no sales" iconBg="bg-amber-50" />
        </div>

        <div className={`${CARD} !p-0 overflow-hidden`}>
          <div className="p-4 border-b border-gray-100 flex flex-col md:flex-row md:items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="search"
                placeholder="Search products..."
                aria-label="Search products"
                value={q}
                onChange={(e) => setParam('q', e.target.value)}
                className="w-full h-8 pl-8 pr-3 rounded-md bg-white border border-slate-200 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-0 focus:border-slate-300"
              />
            </div>
            <select value={cat} onChange={(e) => setParam('cat', e.target.value)} aria-label="Category" className={CONTROL}>
              <option value="All">All categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select value={sort} onChange={(e) => setParam('sort', e.target.value)} aria-label="Sort by" className={CONTROL}>
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>Sort: {s.label}</option>
              ))}
            </select>
          </div>

          {pageRows.length === 0 ? (
            <EmptyState>{report.length === 0 ? 'No products yet.' : 'No products match these filters.'}</EmptyState>
          ) : (
            <div className="overflow-x-auto px-4">
              <table className="w-full text-left border-collapse min-w-[820px]">
                <thead>
                  <tr className="border-b border-gray-100 text-2xs font-extrabold uppercase tracking-wider text-gray-400">
                    <th className={`${TH} pt-3 w-10`}>Rank</th>
                    <th className={`${TH} pt-3`}>Product</th>
                    <th className={`${TH} pt-3`}>Category</th>
                    <th className={`${TH} pt-3 text-right`}>Units</th>
                    <th className={`${TH} pt-3 text-right`}>Orders</th>
                    <th className={`${TH} pt-3 text-right`}>Income</th>
                    <th className={`${TH} pt-3 w-[16%]`}>Share</th>
                    <th className={`${TH} pt-3 text-right`}>Stock</th>
                    <th className={`${TH} pt-3 text-right`}>Last sold</th>
                    <th className="pb-3 pt-3 w-6" aria-label="Open" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-xs font-medium">
                  {pageRows.map((row) => (
                    <tr
                      key={row.key}
                      {...rowLinkProps(row.inCatalog ? () => navigate(`/admin/inventory/${row.prodId}`, { state: fromHere(location) }) : null)}
                    >
                      <td className="py-2.5 pr-3 font-black text-gray-400 tabular-nums">#{row.rank}</td>
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={getImageUrl(row.image)}
                            alt=""
                            className="w-9 h-9 rounded-lg bg-gray-50 object-contain p-0.5 border border-gray-100 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="font-bold text-gray-900 truncate max-w-[14rem]">
                              {row.inCatalog ? (
                                <Link to={`/admin/inventory/${row.prodId}`} state={fromHere(location)} className={LINK_TEXT}>
                                  {row.name}
                                </Link>
                              ) : (
                                row.name
                              )}
                            </p>
                            <div className="flex gap-1 mt-0.5">
                              {row.preorder && (
                                <span className="text-2xs font-bold px-1.5 rounded bg-orange-50 text-brand-orange">Pre-order</span>
                              )}
                              {!row.inCatalog && (
                                <span className="text-2xs font-bold px-1.5 rounded bg-gray-100 text-gray-500">Removed</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-gray-500">{row.category || '—'}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{count(row.units)}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{count(row.orders)}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums font-bold text-gray-900">{peso(row.income)}</td>
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2">
                          <ShareBar share={row.share} max={maxShare} />
                          <span className="w-11 shrink-0 text-right tabular-nums text-gray-500">{pctLabel(row.share)}</span>
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{row.stock == null ? '—' : count(row.stock)}</td>
                      <td className="py-2.5 pr-3 text-right text-gray-500 whitespace-nowrap">
                        {row.lastSoldAt ? formatDateLabel(row.lastSoldAt) : 'No sales'}
                      </td>
                      <td className="py-2.5">{row.inCatalog && <Chevron />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="p-4 border-t border-gray-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <span className="text-gray-500 font-medium">
              {shown.length === 0
                ? 'No products to show'
                : `Showing ${(safePage - 1) * PAGE_SIZE + 1}–${Math.min(safePage * PAGE_SIZE, shown.length)} of ${shown.length} products`}
            </span>
            {pageCount > 1 && (
              <div className="flex items-center gap-1">
                <button type="button" disabled={safePage <= 1} onClick={() => setParam('page', safePage - 1, true)} className={PAGE_BTN} aria-label="Previous page">
                  ‹
                </button>
                {pageNumbers.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setParam('page', n, true)}
                    aria-current={n === safePage ? 'page' : undefined}
                    className={`w-8 h-8 rounded-md flex items-center justify-center cursor-pointer ${
                      n === safePage
                        ? 'bg-brand-orange text-white font-bold shadow-2xs'
                        : 'border border-gray-200 text-gray-700 hover:bg-gray-100 font-semibold'
                    }`}
                  >
                    {n}
                  </button>
                ))}
                <button type="button" disabled={safePage >= pageCount} onClick={() => setParam('page', safePage + 1, true)} className={PAGE_BTN} aria-label="Next page">
                  ›
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </AdminLayout>
  )
}
