import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AdminLayout from '../../components/admin/AdminLayout.jsx'
import StatCard from '../../components/admin/StatCard.jsx'
import BackButton from '../../components/ui/BackButton.jsx'
import RangePicker from '../../components/admin/analytics/RangePicker.jsx'
import { CARD, TH, LINK_TEXT, peso, pctLabel, count, rowLinkProps } from '../../components/admin/analytics/format.js'
import { ShareBar, Chevron, EmptyState } from '../../components/admin/analytics/shared.jsx'
import { useAnalyticsOrders } from '../../hooks/useAnalyticsOrders.js'
import { buildCategoryReport, categoryPath } from '../../services/salesReport.js'

/** Analytics → Sales by Category: every category, each opening its products. */
export default function AnalyticsCategories() {
  const navigate = useNavigate()
  const { rangeOrders, period } = useAnalyticsOrders()
  const report = useMemo(() => buildCategoryReport(rangeOrders), [rangeOrders])
  const maxShare = Math.max(0, ...report.rows.map((r) => r.share))

  return (
    <AdminLayout>
      <div className="space-y-6 animate-fade-in pb-10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <BackButton to={`/admin/analytics${period.query}`} />
            <div className="min-w-0">
              <h1 className="page-title text-gray-900 dark:text-[var(--ink)]">Sales by Category</h1>
              <p className="text-xs lg:text-sm font-medium text-gray-500 mt-1">
                {period.label} · paid orders only, after discounts
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <RangePicker {...period} />
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard title="INCOME" value={peso(report.totals.income)} subtitle="Item sales, excl. delivery fees" />
          <StatCard title="ORDERS" value={count(report.totals.orders)} subtitle="Paid orders in this period" />
          <StatCard title="UNITS SOLD" value={count(report.totals.units)} subtitle="Across all categories" />
          <StatCard
            title="RETURNS / REFUNDS"
            value={count(report.refunds.count)}
            subtitle={`${peso(report.refunds.amount)} not counted as sales`}
            iconBg="bg-rose-50"
          />
        </div>

        <div className={CARD}>
          <h2 className="text-base font-black text-gray-900 mb-4">Categories</h2>
          {report.rows.length === 0 ? (
            <EmptyState>No sales in this period.</EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[560px]">
                <thead>
                  <tr className="border-b border-gray-100 text-2xs font-extrabold uppercase tracking-wider text-gray-400">
                    <th className={TH}>Category</th>
                    <th className={`${TH} text-right`}>Orders</th>
                    <th className={`${TH} text-right`}>Units</th>
                    <th className={`${TH} text-right`}>Income</th>
                    <th className={`${TH} w-[30%]`}>Share</th>
                    <th className="pb-3 w-6" aria-label="Open" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-xs font-medium">
                  {report.rows.map((row) => (
                    <tr
                      key={row.category}
                      {...rowLinkProps(() => navigate(categoryPath(row.category) + period.query))}
                    >
                      <td className="py-3 pr-3 font-bold text-gray-900">
                        <Link to={categoryPath(row.category) + period.query} className={LINK_TEXT}>
                          {row.category}
                        </Link>
                      </td>
                      <td className="py-3 pr-3 text-right tabular-nums">{count(row.orders)}</td>
                      <td className="py-3 pr-3 text-right tabular-nums">{count(row.units)}</td>
                      <td className="py-3 pr-3 text-right tabular-nums font-bold text-gray-900">{peso(row.income)}</td>
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-2">
                          <ShareBar share={row.share} max={maxShare} />
                          <span className="w-11 shrink-0 text-right tabular-nums text-gray-500">{pctLabel(row.share)}</span>
                        </div>
                      </td>
                      <td className="py-3"><Chevron /></td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-gray-200 text-xs font-black text-gray-900">
                    <td className="pt-3 pr-3">Total</td>
                    <td className="pt-3 pr-3 text-right tabular-nums">{count(report.totals.orders)}*</td>
                    <td className="pt-3 pr-3 text-right tabular-nums">{count(report.totals.units)}</td>
                    <td className="pt-3 pr-3 text-right tabular-nums">{peso(report.totals.income)}</td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
              <p className="mt-3 text-2xs text-gray-400 font-medium">
                * An order with items from several categories is counted once in each, so the category
                order counts can add up to more than the total.
              </p>
            </div>
          )}
        </div>
      </div>
    </AdminLayout>
  )
}
