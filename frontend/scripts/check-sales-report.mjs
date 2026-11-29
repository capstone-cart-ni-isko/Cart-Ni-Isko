// Regression check for the Analytics sales rules (src/services/salesReport.js).
//
// Run with: npm test   (plain Node, no test framework needed)

import {
  isCountedSale,
  countedOrders,
  refundSummary,
  saleLines,
  buildCategoryReport,
  buildProductReport,
  categoryPath,
  netSalesOrders,
} from '../src/services/salesReport.js'
import { parseRangeParams } from '../src/services/salesReport.js'

let failures = 0
function check(name, ok, detail = '') {
  if (ok) console.log(`[PASS] ${name}`)
  else {
    failures += 1
    console.log(`[FAIL] ${name}${detail ? ` - ${detail}` : ''}`)
  }
}
const near = (a, b) => Math.abs(a - b) < 1e-9

const item = (prodId, name, category, qty, lineTotal) => ({ prodId, name, category, qty, lineTotal, image: '', preorder: false })
const order = (rawStatus, items, extra = {}) => ({
  rawStatus,
  items,
  total: items.reduce((s, i) => s + i.lineTotal, 0),
  createdAt: extra.createdAt || '2026-11-20 10:00:00',
  raw: { ord_discount: extra.discount ?? 0, pay_received: extra.paid ?? 0 },
})

// --- which orders count -----------------------------------------------------
for (const s of ['AWAITING PAYMENT', 'CANCELLED', 'RETURNED', 'REFUNDED']) {
  check(`${s} is not a sale`, isCountedSale(order(s, [])) === false)
}
for (const s of ['CLAIMED', 'UNCLAIMED', 'TO CLAIM']) {
  check(`${s} is a sale`, isCountedSale(order(s, [])) === true)
}
check('paid cancel request is still a sale', isCountedSale(order('CANCEL REQUESTED', [], { paid: 500 })) === true)
check('unpaid cancel request is not a sale', isCountedSale(order('CANCEL REQUESTED', [])) === false)
check(
  'countedOrders drops excluded orders',
  countedOrders([order('CLAIMED', []), order('CANCELLED', []), order('TO CLAIM', [])]).length === 2
)

// --- discount split -----------------------------------------------------------
{
  const lines = saleLines(order('CLAIMED', [item(1, 'Hoodie', 'Hoodies', 1, 300), item(2, 'Cap', 'Caps', 1, 100)], { discount: 40 }))
  check('discount split in proportion to line totals', near(lines[0].income, 270) && near(lines[1].income, 90), JSON.stringify(lines.map((l) => l.income)))
}
{
  const lines = saleLines(order('CLAIMED', [item(1, 'Free pin', 'Pins', 1, 0)], { discount: 10 }))
  check('zero-total order with discount', lines[0].income === 0 && !Number.isNaN(lines[0].income), String(lines[0].income))
}
{
  const lines = saleLines(order('CLAIMED', [item(1, 'Hoodie', 'Hoodies', 1, 50)], { discount: 80 }))
  check('income never below zero', lines[0].income === 0, String(lines[0].income))
}

// --- category report ----------------------------------------------------------
{
  const refunded = order('REFUNDED', [item(1, 'Hoodie', 'Hoodies', 1, 500)])
  const report = buildCategoryReport([
    order('CLAIMED', [item(1, 'Hoodie', 'Hoodies', 2, 600), item(2, 'Cap', 'Caps', 1, 200)]),
    order('TO CLAIM', [item(1, 'Hoodie', 'Hoodies', 1, 300)]),
    order('CANCELLED', [item(2, 'Cap', 'Caps', 5, 1000)]),
    refunded,
  ])
  const hoodies = report.rows.find((r) => r.category === 'Hoodies')
  const caps = report.rows.find((r) => r.category === 'Caps')
  check('category orders count each order once per category', hoodies?.orders === 2 && caps?.orders === 1, JSON.stringify(report.rows))
  check('category units and income', hoodies?.units === 3 && near(hoodies?.income, 900) && near(caps?.income, 200))
  check('totals.orders counts distinct orders', report.totals.orders === 2 && report.totals.units === 4 && near(report.totals.income, 1100))
  check('rows sorted by income', report.rows[0].category === 'Hoodies')
  check('shares sum to 1', near(report.rows.reduce((s, r) => s + r.share, 0), 1))
  check('refunds reported separately', report.refunds.count === 1 && near(report.refunds.amount, 500), JSON.stringify(report.refunds))
  check('empty report has zero shares', buildCategoryReport([]).rows.length === 0 && buildCategoryReport([]).totals.income === 0)
}
{
  const r = buildCategoryReport([
    order('REFUNDED', [item(1, 'Hoodie', 'Hoodies', 1, 300), item(2, 'Cap', 'Caps', 1, 100)], { discount: 40 }),
    order('RETURNED', [item(1, 'Hoodie', 'Hoodies', 1, 200)]),
  ])
  check('refund amount is after discount', near(r.refunds.amount, 560), String(r.refunds.amount))
  check('refunds per category', r.refundsByCategory.Hoodies?.count === 2 && near(r.refundsByCategory.Hoodies?.amount, 470) && r.refundsByCategory.Caps?.count === 1 && near(r.refundsByCategory.Caps?.amount, 90), JSON.stringify(r.refundsByCategory))
}
check('refundSummary counts returned and refunded', refundSummary([order('RETURNED', [item(1, 'a', 'Pins', 1, 30)]), order('CLAIMED', [])]).count === 1)

// --- product report -----------------------------------------------------------
{
  const products = [
    { prodId: 1, name: 'BU Hoodie', categoryName: 'Hoodies', image: 'h.png', totalStock: 12, preorder: false },
    { prodId: 3, name: 'Unsold Tote', categoryName: 'Totebags', image: '', totalStock: 4, preorder: false },
  ]
  const rows = buildProductReport(
    [
      order('CLAIMED', [item(1, 'BU Hoodie', 'Hoodies', 2, 600)], { createdAt: '2026-11-20 10:00:00' }),
      order('CLAIMED', [item(1, 'BU Hoodie (old name)', 'Hoodies', 1, 300)], { createdAt: '2026-11-25 09:00:00' }),
      order('CLAIMED', [item(9, 'Removed Pin', 'Pins', 3, 90)]),
      order('CANCELLED', [item(3, 'Unsold Tote', 'Totebags', 1, 150)]),
    ],
    products
  )
  const hoodie = rows.find((r) => r.prodId === 1)
  const tote = rows.find((r) => r.prodId === 3)
  const pin = rows.find((r) => r.prodId === 9)
  check('same prodId grouped into one row', rows.filter((r) => r.prodId === 1).length === 1 && hoodie.units === 3 && hoodie.orders === 2)
  check('catalog name wins for grouped rows', hoodie.name === 'BU Hoodie')
  check('lastSoldAt is the latest order', hoodie.lastSoldAt === '2026-11-25 09:00:00', String(hoodie.lastSoldAt))
  check('stock comes from the catalog', hoodie.stock === 12)
  check('includes unsold catalog products', tote && tote.units === 0 && tote.income === 0 && tote.stock === 4 && tote.inCatalog === true)
  check('includes sold deleted products', pin && pin.inCatalog === false && pin.stock === null)
  check('ranked by income from 1', rows[0].rank === 1 && rows[0].prodId === 1 && rows.at(-1).prodId === 3)
  check('shares of total income', near(hoodie.share, 900 / 990))
}

// --- net orders for the existing overview charts ------------------------------
{
  const net = netSalesOrders([
    order('CLAIMED', [item(1, 'Hoodie', 'Hoodies', 1, 300), item(2, 'Cap', 'Caps', 1, 100)], { discount: 40 }),
    order('AWAITING PAYMENT', [item(1, 'Hoodie', 'Hoodies', 1, 300)]),
  ])
  check('netSalesOrders keeps counted orders with the after-discount total', net.length === 1 && near(net[0].total, 360), JSON.stringify(net.map((o) => o.total)))
}

// --- links and URL ------------------------------------------------------------
check('categoryPath encodes the name', categoryPath('Bags & Totes') === '/admin/analytics/categories/Bags%20%26%20Totes')
{
  const p = (q) => parseRangeParams(new URLSearchParams(q))
  check('range from URL', p('range=Month').range === 'Month')
  check('unknown range falls back to Week', p('range=bogus').range === 'Week' && p('').range === 'Week')
  const c = p('range=Custom&from=2026-11-01&to=2026-11-15')
  check('custom dates restored', c.range === 'Custom' && c.from === '2026-11-01' && c.to === '2026-11-15')
  const bad = p('range=Custom&from=x')
  check('bad custom dates use defaults', /^\d{4}-\d{2}-\d{2}$/.test(bad.from) && /^\d{4}-\d{2}-\d{2}$/.test(bad.to))
}

if (failures) {
  console.log(`\n${failures} check(s) failed.`)
  process.exit(1)
}
console.log('\nAll sales report checks passed.')
