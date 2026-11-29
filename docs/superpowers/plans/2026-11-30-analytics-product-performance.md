# Analytics Product Performance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add category and product sales views inside Analytics, with one shared definition of a counted sale used by the whole Analytics area.

**Architecture:** A new pure module `services/salesReport.js` (no API imports, so plain Node can test it) holds the sales rules and report builders. A `useAnalyticsRange` hook keeps the time period in the URL so it survives navigation. Three new route components reuse the existing Analytics look; the overview page switches to the shared rules and links into them.

**Tech Stack:** React 19, react-router-dom 7, Tailwind 4, Vite. Tests are plain Node scripts run by `npm test` (no framework).

**Spec:** `docs/superpowers/specs/2026-11-30-analytics-product-performance-design.md`

## Global Constraints

- No backend changes; data comes from `useAdmin()` (`orders`, `products`) mapped by `mapOrderRows` in `services/dashboard.js`.
- Excluded from sales: `rawStatus` in `AWAITING PAYMENT`, `CANCELLED`, `RETURNED`, `REFUNDED`. Everything else counts (incl. `UNCLAIMED`, `CANCEL REQUESTED`, pre-orders).
- Returned + Refunded are reported separately as `{ count, amount }`, amount = sum of `order.total`.
- Line income = `item.lineTotal - discount × (item.lineTotal / Σ lineTotal of the order)`, discount = `Number(order.raw?.ord_discount) || 0`, never below 0. Delivery fee is never included.
- Group products by `item.prodId` (fallback key `name:<name>` when null).
- Category of a line = `item.category` (already normalized by `mapItemRow`).
- New routes sit inside the same `RequireRole roles={['ADMIN','SUPER_ADMIN']}` group as `/admin/analytics` in `src/App.jsx:240-242`.
- Time period query params: `range` (`Today|Week|Month|Custom`, default `Week`), `from` / `to` (`YYYY-MM-DD`, Custom only).
- Look: reuse `AdminLayout`, `BackButton`, `StatCard`, the card class `bg-white rounded-2xl p-6 border border-gray-100/90 shadow-xs`, `page-title`, `CATEGORY_FILL` bar style, `peso`/`pctLabel` formatting as in `SalesOverview.jsx`. Bars, not a pie.
- `src/services/salesReport.js` must import only `src/data/productCategories.js` if anything (Node-testable).

## Review Focus

- An order whose items sum to 0 with a discount → no division by zero; incomes stay 0. (Task 1 test `zero-total order with discount`.)
- Category name with `&`, `/` or spaces in the URL → page decodes it and shows that category. (Task 4 test via `encodeURIComponent` round trip in `categoryPath`.)
- Unknown category in the URL / category with no sales in the period → empty state, not a crash. (Task 4 step.)
- Product in catalog with zero sales, or sold product since deleted from catalog → both appear in the ranking. (Task 1 test `includes unsold catalog products and sold deleted products`.)
- Reloading a sub-page with `?range=Custom&from=…&to=…` → same period restored. (Task 2 test `parseRangeParams`.)

---

### Task 1: Sales rules and report builders

**Files:**
- Create: `frontend/src/services/salesReport.js`
- Create: `frontend/scripts/check-sales-report.mjs`
- Modify: `frontend/package.json` (`test` script)

**Interfaces:**
- Produces:
  - `SALE_EXCLUDED_STATUSES: string[]`
  - `isCountedSale(order) -> boolean`
  - `isRefund(order) -> boolean` (RETURNED or REFUNDED)
  - `countedOrders(orders) -> order[]`
  - `refundSummary(orders) -> { count: number, amount: number }`
  - `saleLines(order) -> Array<{ key, prodId, name, category, qty, income, image, preorder }>`
  - `buildCategoryReport(orders) -> { rows: Array<{ category, orders, units, income, share }>, totals: { orders, units, income }, refunds: { count, amount } }` — rows sorted by income desc; `totals.orders` = distinct counted orders; `share` 0–1.
  - `buildProductReport(orders, products = []) -> Array<{ rank, key, prodId, name, category, image, units, orders, income, share, stock, lastSoldAt, preorder, inCatalog }>` — sorted income desc, then units desc, then name; `stock` = catalog `totalStock` or null; `lastSoldAt` = latest `createdAt` ISO string or null; `share` of total income.
  - `categoryPath(category) -> string` = `/admin/analytics/categories/${encodeURIComponent(category)}`

- [ ] **Step 1: Write the failing test script** `scripts/check-sales-report.mjs` in the same `[PASS]/[FAIL]` + exit-code style as `check-product-fallback.mjs`. Build orders with the mapped shape (`{ rawStatus, total, createdAt, raw: { ord_discount }, items: [{ prodId, name, category, qty, lineTotal, image, preorder }] }`). Assertions:
  - `isCountedSale` false for each of `AWAITING PAYMENT`, `CANCELLED`, `RETURNED`, `REFUNDED`; true for `CLAIMED`, `UNCLAIMED`, `CANCEL REQUESTED`, `TO CLAIM`.
  - discount split: order items 300 + 100 with `ord_discount: 40` → incomes 270 and 90.
  - zero-total order with discount: items lineTotal 0, discount 10 → incomes 0, no NaN.
  - `buildCategoryReport`: two counted orders, one containing Hoodies+Caps, one Hoodies → Hoodies `orders: 2`, Caps `orders: 1`, `totals.orders: 2`; a CANCELLED and a REFUNDED order add nothing to rows; `refunds` = `{ count: 1, amount: <that order's total> }`; shares sum to 1.
  - `buildProductReport` groups two lines with the same `prodId` but different names into one row; includes unsold catalog products (`units: 0`, `income: 0`, `stock` from `totalStock`) and sold deleted products (`inCatalog: false`); ranks start at 1.
  - `categoryPath('Bags & Totes')` → `/admin/analytics/categories/Bags%20%26%20Totes`.

- [ ] **Step 2: Run it to verify it fails**
  Run: `node scripts/check-sales-report.mjs` (in `frontend/`). Expected: fails, module not found.

- [ ] **Step 3: Implement `src/services/salesReport.js`** with the signatures above. Catalog rows come from `useAdmin().products` (`{ prodId, name, categoryName, image, totalStock, preorder }`).

- [ ] **Step 4: Run it to verify it passes**, then set `"test": "node scripts/check-product-fallback.mjs && node scripts/check-sales-report.mjs"` and run `npm test`. Expected: all `[PASS]`, exit 0.

- [ ] **Step 5: Commit** `feat(analytics): shared sales rules and report builders`.

### Task 2: Time period in the URL, shared range picker

**Files:**
- Create: `frontend/src/hooks/useAnalyticsRange.js`
- Create: `frontend/src/components/admin/analytics/RangePicker.jsx`
- Modify: `frontend/src/routes/admin/AdminAnalytics.jsx:62-90` (range state) and `:280-325` (picker markup)
- Modify: `frontend/scripts/check-sales-report.mjs` (add parse tests)

**Interfaces:**
- Produces:
  - `parseRangeParams(searchParams: URLSearchParams) -> { range, from, to }` (exported from `useAnalyticsRange.js`; pure; invalid/missing range → `Week`; `from`/`to` only kept when range is `Custom` and both are `YYYY-MM-DD`, else defaults: from = 6 days ago, to = today).
  - `useAnalyticsRange() -> { range, from, to, setRange(range), setCustom(from, to), customWindow, query }` — writes params with `setSearchParams(..., { replace: true })`; `customWindow` built exactly as `AdminAnalytics.jsx:84` builds it today (move that logic here); `query` = current `?range=…[&from&to]` string for links.
  - `<RangePicker />` — reads/writes through `useAnalyticsRange`; markup moved from the overview page unchanged.

- [ ] **Step 1: Add failing tests** for `parseRangeParams`: `?range=Month` → Month; `?range=bogus` → Week; `?range=Custom&from=2026-11-01&to=2026-11-15` → those dates; `?range=Custom&from=x` → default dates. Keep the hook file free of imports Node can't load (`react-router-dom` hook used only inside `useAnalyticsRange`, so export `parseRangeParams` from a section with no top-level side effects; if the import blocks Node, put `parseRangeParams` in `salesReport.js` instead and re-export it).
- [ ] **Step 2: Run `npm test`** — expected FAIL.
- [ ] **Step 3: Implement** the hook and `RangePicker`; switch `AdminAnalytics` to them (no visual change).
- [ ] **Step 4: Run `npm test`, `npm run lint`, `npm run build`** — expected all pass. Manually: change range on the overview, reload, period kept.
- [ ] **Step 5: Commit** `feat(analytics): keep the time period in the URL`.

### Task 3: Overview uses the sales rules and links into the new views

**Files:**
- Modify: `frontend/src/routes/admin/AdminAnalytics.jsx`
- Modify: `frontend/src/components/admin/SalesOverview.jsx:368-400`

**Interfaces:**
- Consumes: `countedOrders`, `buildCategoryReport`, `buildProductReport`, `refundSummary`, `categoryPath` (Task 1); `useAnalyticsRange().query` (Task 2).
- Produces: `SalesOverview` new optional prop `onCategoryClick(category: string)`.

- [ ] **Step 1:** Filter `rangeOrders` through `countedOrders` before every KPI, trend, mix, category and top-products calculation (customer trend and recent-orders list too). Replace `buildCategorySales` → `buildCategoryReport(...).rows` mapped to the `{ category, sales, units }` shape `SalesOverview` expects; replace `buildTopProducts` → first 4 of `buildProductReport(rangeOrders, products)` filtered to `units > 0`.
- [ ] **Step 2:** In `SalesOverview`, make each category `<li>` a button-like row (keyboard reachable, `cursor-pointer`, hover `bg-gray-50`) calling `onCategoryClick`; add a "View all categories ›" link in the section header. Overview passes `navigate(categoryPath(c) + query)` and links to `/admin/analytics/categories${query}`.
- [ ] **Step 3:** Top Products: rows open `/admin/inventory/${prodId}` when `prodId` exists; filter icon and footer link go to `/admin/analytics/products${query}`; footer text "View Full Product Report".
- [ ] **Step 4:** Run `npm test`, `npm run lint`, `npm run build` — pass. Manually compare: an Awaiting Payment / Cancelled order no longer changes gross sales.
- [ ] **Step 5: Commit** `feat(analytics): count only real sales and link to detail views`.

### Task 4: Categories page and single-category page

**Files:**
- Create: `frontend/src/routes/admin/AnalyticsCategories.jsx`
- Create: `frontend/src/routes/admin/AnalyticsCategory.jsx`
- Create: `frontend/src/components/admin/analytics/SalesBarRow.jsx` (bar row shared by both pages, same grid and `CATEGORY_FILL` as `SalesOverview`)
- Modify: `frontend/src/App.jsx:240-242` (routes `/admin/analytics/categories`, `/admin/analytics/categories/:category`, lazy-loaded like `AdminAnalytics`)

**Interfaces:**
- Consumes: Tasks 1–2.

- [ ] **Step 1: Categories page.** `BackButton to={'/admin/analytics' + query}` top-left, `page-title` "Sales by Category", `RangePicker`. Summary `StatCard`s: income, orders (distinct), units, returns/refunds (`count` · amount). Table card: Category · Orders · Units · Income · Share bar · chevron; each row navigates to `categoryPath(category) + query`; footer total row with note "An order with items from several categories is counted once in each." Empty state "No sales in this period."
- [ ] **Step 2: Category page.** `category = decodeURIComponent(useParams().category)`. Back to `/admin/analytics/categories` + query. Title = category. StatCards: income, units, orders, share of all sales. Product table from `buildProductReport(rangeOrders, products).filter(r => r.category === category)` incl. zero-sales products in that category: image, name, pre-order tag, units, orders, income, share-of-category bar, stock; row opens `/admin/inventory/${prodId}` (rows with `inCatalog: false` not clickable). Unknown category → empty state with link back.
- [ ] **Step 3:** Run `npm run lint`, `npm run build`. Manually: overview → category row → product row → browser back twice returns to the same period on each page; reload each sub-page keeps the period; a category with `&` in its name opens.
- [ ] **Step 4: Commit** `feat(analytics): category sales pages`.

### Task 5: Full product ranking page

**Files:**
- Create: `frontend/src/routes/admin/AnalyticsProducts.jsx`
- Modify: `frontend/src/App.jsx` (route `/admin/analytics/products`)

**Interfaces:**
- Consumes: Tasks 1–2.

- [ ] **Step 1:** Back to `/admin/analytics` + query, title "Product Performance", `RangePicker`. Toolbar: search (name), category select (`PRODUCT_CATEGORIES` + any extra categories present), sort select (Income, Units, Orders, Stock low→high, Last sold, Name). Table: Rank · image+name (+ Pre-order tag, "Removed" tag when `inCatalog` false) · Category · Units · Orders · Income · Share bar · Stock · Last sold (`formatDateLabel`). Rank stays the income rank regardless of sort/filter. Paginate 20 per page like the inventory list. Row click → `/admin/inventory/${prodId}` when in catalog. Search/category/sort/page also stored in URL params (`q`, `cat`, `sort`, `page`) so back from a product returns to the same view.
- [ ] **Step 2:** Run `npm run lint`, `npm run build`, `npm test`. Manually at 375px and 1366px: table scrolls sideways on phone inside its card, no page overflow.
- [ ] **Step 3: Commit** `feat(analytics): full product performance ranking`.

### Task 6: Whole-feature check

- [ ] **Step 1:** `npm run lint`, `npm run build`, `npm test` — all pass.
- [ ] **Step 2:** With the dev server, walk: overview → all categories → one category → product page → back ×3; overview → full report → sort/filter → product → back. Light and dark mode. Totals on overview and categories page agree for the same period.
- [ ] **Step 3:** Report results; do not push.
