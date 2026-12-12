import type { AppDb } from '../db/client'
import { todayLocal } from '../core/financial-year'
import { raw } from './common'
import type { DashboardDto } from '@shared/api'

export function getDashboard(db: AppDb, today = todayLocal()): DashboardDto {
  const r = raw(db)
  const monthStart = today.slice(0, 8) + '01'
  const todaySales = r
    .prepare(`SELECT COALESCE(SUM(total_paise), 0) AS total, COUNT(*) AS n FROM sale WHERE status = 'final' AND bill_date = ?`)
    .get(today) as { total: number; n: number }
  const cashIn = r
    .prepare(`SELECT COALESCE(SUM(amount_paise), 0) AS t FROM payment WHERE direction = 'in' AND status = 'final' AND payment_date = ?`)
    .get(today) as { t: number }
  const month = r
    .prepare(
      `SELECT COALESCE(SUM(s.total_paise), 0) AS total FROM sale s WHERE s.status = 'final' AND s.bill_date BETWEEN ? AND ?`
    )
    .get(monthStart, today) as { total: number }
  const profit = r
    .prepare(
      `SELECT COALESCE(SUM(sl.net_paise - sl.cost_paise), 0) AS p
         FROM sale_line sl JOIN sale s ON s.id = sl.sale_id
        WHERE s.status = 'final' AND s.bill_date BETWEEN ? AND ?`
    )
    .get(monthStart, today) as { p: number }
  const receivable = r
    .prepare(
      `SELECT COALESCE(SUM(b), 0) AS t FROM (
         SELECT c.opening_balance_paise
           + COALESCE((SELECT SUM(total_paise) FROM sale s WHERE s.customer_id = c.id AND s.status = 'final'), 0)
           - COALESCE((SELECT SUM(amount_paise) FROM payment p WHERE p.party_type = 'customer' AND p.party_id = c.id AND p.direction = 'in' AND p.status = 'final'), 0) AS b
         FROM customer c) WHERE b > 0`
    )
    .get() as { t: number }
  const payable = r
    .prepare(
      `SELECT COALESCE(SUM(b), 0) AS t FROM (
         SELECT v.opening_balance_paise
           + COALESCE((SELECT SUM(total_paise) FROM purchase pu WHERE pu.vendor_id = v.id AND pu.status = 'final'), 0)
           - COALESCE((SELECT SUM(amount_paise) FROM payment p WHERE p.party_type = 'vendor' AND p.party_id = v.id AND p.direction = 'out' AND p.status = 'final'), 0) AS b
         FROM vendor v) WHERE b > 0`
    )
    .get() as { t: number }
  const stock = r
    .prepare(
      `SELECT COALESCE(SUM((avg_cost_paise * MAX(stock_milli, 0) + 500) / 1000), 0) AS v,
              SUM(CASE WHEN low_stock_milli > 0 AND stock_milli <= low_stock_milli THEN 1 ELSE 0 END) AS low
         FROM product WHERE is_active = 1`
    )
    .get() as { v: number; low: number | null }
  return {
    todaySalesPaise: todaySales.total,
    todayBills: todaySales.n,
    todayCashInPaise: cashIn.t,
    monthSalesPaise: month.total,
    monthProfitPaise: profit.p,
    receivablePaise: receivable.t,
    payablePaise: payable.t,
    stockValuePaise: stock.v,
    lowStockCount: stock.low ?? 0
  }
}
