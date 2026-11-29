import { useMemo } from 'react'
import { useAdmin } from './useAdmin.js'
import { useAnalyticsRange } from './useAnalyticsRange.js'
import { mapOrderRows, filterOrdersByRange } from '../services/dashboard.js'

/**
 * Every order in the selected period (sales rules are applied by the report
 * builders, which also need the refunded orders), plus the catalog and the
 * period controls.
 */
export function useAnalyticsOrders() {
  const { orders: rawOrders = [], products = [], productsLoading } = useAdmin() || {}
  const period = useAnalyticsRange()
  const { range, customWindow } = period
  const allOrders = useMemo(() => mapOrderRows(rawOrders), [rawOrders])
  const rangeOrders = useMemo(
    () => filterOrdersByRange(allOrders, range, customWindow),
    [allOrders, range, customWindow]
  )
  return { rangeOrders, products, productsLoading, period }
}
