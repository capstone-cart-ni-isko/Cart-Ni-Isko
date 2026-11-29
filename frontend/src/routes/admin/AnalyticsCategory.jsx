import { useMemo } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import AdminLayout from '../../components/admin/AdminLayout.jsx'
import StatCard from '../../components/admin/StatCard.jsx'
import BackButton from '../../components/ui/BackButton.jsx'
import RangePicker from '../../components/admin/analytics/RangePicker.jsx'
import { CARD, TH, LINK_TEXT, peso, pctLabel, count, rowLinkProps, fromHere } from '../../components/admin/analytics/format.js'
import { ShareBar, Chevron, EmptyState } from '../../components/admin/analytics/shared.jsx'
import { useAnalyticsOrders } from '../../hooks/useAnalyticsOrders.js'
import { buildCategoryReport, buildProductReport } from '../../services/salesReport.js'
import { getImageUrl } from '../../utils/imageUtils.js'

function safeDecode(value) {
  try {
    return decodeURIComponent(value || '')
  } catch {
    return value || ''
  }
}

/** Analytics → one category: its products and how each one sold. */
export default function AnalyticsCategory() {
  const navigate = useNavigate()
  const location = useLocation()
  const category = safeDecode(useParams().category)
  const { rangeOrders, products, period } = useAnalyticsOrders()

  const categoryReport = useMemo(() => buildCategoryReport(rangeOrders), [rangeOrders])
  const summary = categoryReport.rows.find((r) => r.category === category) || null
  const refunds = categoryReport.refundsByCategory[category] || { count: 0, amount: 0 }
  const rows = useMemo(() => {
    const inCategory = buildProductReport(rangeOrders, products).filter((r) => r.category === category)
    const total = inCategory.reduce((sum, r) => sum + r.income, 0)
    return inCategory.map((r) => ({ ...r, categoryShare: total > 0 ? r.income / total : 0 }))
  }, [rangeOrders, products, category])
  const maxShare = Math.max(0, ...rows.map((r) => r.categoryShare))
  const backTo = `/admin/analytics/categories${period.query}`

  return (
    <AdminLayout>
      <div className="space-y-6 animate-fade-in pb-10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <BackButton to={backTo} />
            <div className="min-w-0">
              <p className="text-2xs font-extrabold uppercase tracking-wider text-gray-400">Sales by Category</p>
              <h1 className="page-title text-gray-900 dark:text-[var(--ink)] truncate">{category || 'Category'}</h1>
              <p className="text-xs lg:text-sm font-medium text-gray-500 mt-1">{period.label}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <RangePicker {...period} />
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            title="INCOME"
            value={peso(summary?.income)}
            subtitle={`${pctLabel(summary?.share)} of ${peso(categoryReport.totals.income, 0)} total`}
          />
          <StatCard title="UNITS SOLD" value={count(summary?.units)} subtitle={`${rows.filter((r) => r.units > 0).length} products sold`} />
          <StatCard title="ORDERS" value={count(summary?.orders)} subtitle="Paid orders with this category" />
          <StatCard
            title="RETURNS / REFUNDS"
            value={count(refunds.count)}
            subtitle={`${peso(refunds.amount)} not counted as sales`}
            iconBg="bg-rose-50"
          />
        </div>

        <div className={CARD}>
          <h2 className="text-base font-black text-gray-900 mb-4">Products in {category}</h2>
          {rows.length === 0 ? (
            <div className="text-center">
              <EmptyState>No products or sales for this category in this period.</EmptyState>
              <Link to={backTo} className="text-xs font-bold text-brand-orange hover:underline">
                Back to all categories
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[640px]">
                <thead>
                  <tr className="border-b border-gray-100 text-2xs font-extrabold uppercase tracking-wider text-gray-400">
                    <th className={TH}>Product</th>
                    <th className={`${TH} text-right`}>Units</th>
                    <th className={`${TH} text-right`}>Orders</th>
                    <th className={`${TH} text-right`}>Income</th>
                    <th className={`${TH} w-[24%]`}>Share of category</th>
                    <th className={`${TH} text-right`}>Stock</th>
                    <th className="pb-3 w-6" aria-label="Open" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-xs font-medium">
                  {rows.map((row) => (
                    <tr
                      key={row.key}
                      {...rowLinkProps(row.inCatalog ? () => navigate(`/admin/inventory/${row.prodId}`, { state: fromHere(location) }) : null)}
                    >
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={getImageUrl(row.image)}
                            alt=""
                            className="w-9 h-9 rounded-lg bg-gray-50 object-contain p-0.5 border border-gray-100 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="font-bold text-gray-900 truncate max-w-[16rem]">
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
                      <td className="py-2.5 pr-3 text-right tabular-nums">{count(row.units)}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{count(row.orders)}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums font-bold text-gray-900">{peso(row.income)}</td>
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2">
                          <ShareBar share={row.categoryShare} max={maxShare} />
                          <span className="w-11 shrink-0 text-right tabular-nums text-gray-500">{pctLabel(row.categoryShare)}</span>
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{row.stock == null ? '—' : count(row.stock)}</td>
                      <td className="py-2.5">{row.inCatalog && <Chevron />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AdminLayout>
  )
}
