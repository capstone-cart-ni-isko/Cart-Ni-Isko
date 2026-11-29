/**
 * Sales rules for the Analytics pages, in one place so every view agrees.
 *
 * A "counted sale" is an order the store was paid for and kept the money:
 * orders still awaiting payment, cancelled orders, and returned or refunded
 * orders are left out. Returns and refunds are reported on their own.
 *
 * Income is the item line totals minus each item's share of the order's
 * discount (split in proportion to line totals). Delivery fees never count.
 *
 * This module has no API imports, so plain Node can test it
 * (scripts/check-sales-report.mjs).
 */

export const SALE_EXCLUDED_STATUSES = ['AWAITING PAYMENT', 'CANCELLED', 'RETURNED', 'REFUNDED']
const REFUND_STATUSES = ['RETURNED', 'REFUNDED']

const statusOf = (order) => String(order?.rawStatus || '').trim().toUpperCase()

// A cancellation can be requested before paying, so a cancel request only
// counts when money was actually received (PayMongo and POS set pay_received).
const hasPayment = (order) =>
  Number(order?.raw?.pay_received) > 0 || Number(order?.raw?.pay_given) > 0

export function isCountedSale(order) {
  const status = statusOf(order)
  if (SALE_EXCLUDED_STATUSES.includes(status)) return false
  if (status === 'CANCEL REQUESTED') return hasPayment(order)
  return true
}

export function isRefund(order) {
  return REFUND_STATUSES.includes(statusOf(order))
}

export function countedOrders(orders = []) {
  return orders.filter(isCountedSale)
}

export function refundSummary(orders = []) {
  const refunds = orders.filter(isRefund)
  return {
    count: refunds.length,
    amount: refunds.reduce((sum, order) => sum + saleLines(order).reduce((s, line) => s + line.income, 0), 0),
  }
}

/** The order's items with their income after the order discount. */
export function saleLines(order) {
  const items = order?.items || []
  const gross = items.reduce((sum, item) => sum + (Number(item.lineTotal) || 0), 0)
  const discount = Math.max(0, Number(order?.raw?.ord_discount) || 0)
  return items.map((item) => {
    const lineTotal = Number(item.lineTotal) || 0
    const share = gross > 0 ? discount * (lineTotal / gross) : 0
    return {
      key: item.prodId != null ? `id:${item.prodId}` : `name:${item.name}`,
      prodId: item.prodId ?? null,
      name: item.name,
      category: item.category,
      qty: Number(item.qty) || 0,
      income: Math.max(0, lineTotal - share),
      image: item.image || '',
      preorder: !!item.preorder,
    }
  })
}

/**
 * Counted orders with `total` replaced by their after-discount item income,
 * so the overview's existing charts and cards (which sum `total`) agree with
 * the category and product reports.
 */
export function netSalesOrders(orders = []) {
  return countedOrders(orders).map((order) => ({
    ...order,
    total: saleLines(order).reduce((sum, line) => sum + line.income, 0),
  }))
}

export function buildCategoryReport(orders = []) {
  const counted = countedOrders(orders)
  const byCategory = new Map()
  counted.forEach((order, index) => {
    saleLines(order).forEach((line) => {
      const entry = byCategory.get(line.category) || { category: line.category, orders: new Set(), units: 0, income: 0 }
      entry.orders.add(index)
      entry.units += line.qty
      entry.income += line.income
      byCategory.set(line.category, entry)
    })
  })
  const totalIncome = [...byCategory.values()].reduce((sum, e) => sum + e.income, 0)
  const rows = [...byCategory.values()]
    .map((e) => ({
      category: e.category,
      orders: e.orders.size,
      units: e.units,
      income: e.income,
      share: totalIncome > 0 ? e.income / totalIncome : 0,
    }))
    .sort((a, b) => b.income - a.income || b.units - a.units || a.category.localeCompare(b.category))
  return {
    rows,
    totals: {
      orders: counted.filter((order) => (order.items || []).length > 0).length,
      units: rows.reduce((sum, r) => sum + r.units, 0),
      income: totalIncome,
    },
    refunds: refundSummary(orders),
    refundsByCategory: refundsByCategory(orders),
  }
}

/** Returned/refunded orders per category: { [category]: { count, amount } }. */
function refundsByCategory(orders = []) {
  const out = {}
  orders.filter(isRefund).forEach((order) => {
    const seen = new Set()
    saleLines(order).forEach((line) => {
      const entry = (out[line.category] ||= { count: 0, amount: 0 })
      entry.amount += line.income
      if (!seen.has(line.category)) {
        entry.count += 1
        seen.add(line.category)
      }
    })
  })
  return out
}

/**
 * Every product with its sales in `orders`, including catalog products that
 * sold nothing and sold products no longer in the catalog.
 */
export function buildProductReport(orders = [], products = []) {
  const byKey = new Map()
  ;(products || []).forEach((p) => {
    if (p?.prodId == null) return
    byKey.set(`id:${p.prodId}`, {
      key: `id:${p.prodId}`,
      prodId: p.prodId,
      name: p.name,
      category: p.categoryName || p.category || '',
      image: p.image || '',
      units: 0,
      orders: 0,
      income: 0,
      stock: p.totalStock ?? null,
      lastSoldAt: null,
      preorder: !!p.preorder,
      inCatalog: true,
    })
  })

  const lastTime = new Map()
  countedOrders(orders).forEach((order) => {
    const seen = new Set()
    saleLines(order).forEach((line) => {
      const entry = byKey.get(line.key) || {
        key: line.key,
        prodId: line.prodId,
        name: line.name,
        category: line.category,
        image: line.image,
        units: 0,
        orders: 0,
        income: 0,
        stock: null,
        lastSoldAt: null,
        preorder: line.preorder,
        inCatalog: false,
      }
      entry.units += line.qty
      entry.income += line.income
      if (!entry.image) entry.image = line.image
      if (!seen.has(line.key)) {
        entry.orders += 1
        seen.add(line.key)
      }
      const time = Date.parse(String(order.createdAt || '').replace(' ', 'T'))
      if (order.createdAt && (!lastTime.has(line.key) || time > lastTime.get(line.key))) {
        lastTime.set(line.key, time)
        entry.lastSoldAt = order.createdAt
      }
      byKey.set(line.key, entry)
    })
  })

  const totalIncome = [...byKey.values()].reduce((sum, e) => sum + e.income, 0)
  return [...byKey.values()]
    .map((e) => ({ ...e, share: totalIncome > 0 ? e.income / totalIncome : 0 }))
    .sort((a, b) => b.income - a.income || b.units - a.units || String(a.name).localeCompare(String(b.name)))
    .map((e, i) => ({ rank: i + 1, ...e }))
}

export function categoryPath(category) {
  return `/admin/analytics/categories/${encodeURIComponent(category)}`
}

// --- time period in the URL ---------------------------------------------------

export const RANGE_VALUES = ['Today', 'Week', 'Month', 'Custom']
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

export function isoDay(offsetDays = 0) {
  return new Date(Date.now() + offsetDays * 86400000).toISOString().slice(0, 10)
}

/** `?range=&from=&to=` → a valid period; anything invalid falls back. */
export function parseRangeParams(searchParams) {
  const raw = searchParams?.get?.('range')
  const range = RANGE_VALUES.includes(raw) ? raw : 'Week'
  const from = searchParams?.get?.('from')
  const to = searchParams?.get?.('to')
  const customOk = range === 'Custom' && ISO_DAY.test(from || '') && ISO_DAY.test(to || '')
  return {
    range,
    from: customOk ? from : isoDay(-6),
    to: customOk ? to : isoDay(0),
  }
}
