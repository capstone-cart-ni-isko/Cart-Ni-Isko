# Analytics: product performance views

Date: 2026-11-30 · Status: approved

## Why
The Analytics page shows one overview of sales. Admins need to drill into which
categories and products sell, without leaving Analytics. The "View full inventory
report" link only opens the Products page, which has no sales figures.

## Goals
- A category breakdown (orders, units, income, share), each category clickable.
- A per-category page listing its products' sales.
- A full product ranking inside Analytics, including products with no sales.
- One consistent definition of a "sale" across the whole Analytics area,
  including the existing overview cards.
- Navigation that works like Products → product detail: own URL, top-left back
  button, browser back and refresh work.

## Non-goals
- No backend or database changes. Everything is computed from the order list the
  page already loads (`AdminContext` orders + `mapOrderRows`).
- No changes to the Products page or the Dashboard.

## Anti-goals
- Numbers that disagree between the overview and the new views.
- A new visual style; reuse the existing cards, tables, colours and bars.

## Sales rules (decided with the user)
- Excluded: Awaiting Payment (`to pay`), Cancelled, Returned, Refunded.
- Counted: Unclaimed, Cancel Requested (until approved), paid pre-orders, and all
  other statuses.
- Returned + Refunded are reported as their own figure (count and amount).
- Income = item line totals minus each item's share of the order's
  `ord_discount` (split in proportion to line totals). Delivery fees excluded.
- Products grouped by product ID (`prodId`), not name.
- A sale is dated by order creation (`createdAt`), as today.
- Per-category "orders" counts an order once per category it contains, so the
  category order counts can exceed the real order count; the total row says so.

## Approaches considered
1. **Sub-pages under `/admin/analytics` (chosen).** Own URLs, back button like
   the product detail page, refresh/back/share work. Matches what the user asked.
2. Tabs inside the one page: no URLs per view, back button leaves Analytics.
3. Drawers/popups: cramped for a full ranking table, and inconsistent with the
   Products page navigation.

## Design
Routes (added beside the existing `/admin/analytics` route in `App.jsx`, same
role guard):
- `/admin/analytics` – existing overview. Category rows link to the category
  page; "View full inventory report" becomes "View full product report" →
  products page.
- `/admin/analytics/categories` – table: category, orders, units, income, share
  bar, chevron. Labelled total row.
- `/admin/analytics/categories/:category` – summary cards (income, units,
  orders, returns/refunds) + product table; a product row opens
  `/admin/inventory/:prodId`.
- `/admin/analytics/products` – every catalog product: rank, image, name,
  category, units, orders, income, share, stock left, last sold, pre-order tag.
  Sort by any column, search, category filter.

Time period: Today / Week / Month / Custom on every view, kept in the URL query
(`?range=Month`, plus `from`/`to` for Custom) so it survives navigation.

Charts: horizontal bars (user agreed: most readable for ~13 categories).

Pure calculation helpers live in `services/dashboard.js` (or a new
`services/salesReport.js`) so the rules are in one place and testable.

## Left to the builder
- Exact component split and file names.
- Empty / loading states (follow existing skeletons).
- Whether the existing `buildCategorySales` / `buildTopProducts` are replaced or
  wrapped.
