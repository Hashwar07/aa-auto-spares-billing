import { and, eq } from 'drizzle-orm'
import type { AppDb } from '../db/client'
import { financialYear, numberSeries, type DocType } from '../db/schema'
import { financialYearOf, formatDocNumber } from '../core/financial-year'

type Tx = Parameters<Parameters<AppDb['transaction']>[0]>[0]

/** Find or create the financial year row that contains `date`. */
export function ensureFinancialYear(tx: Tx | AppDb, date: string): { id: number; label: string } {
  const info = financialYearOf(date)
  const found = tx
    .select({ id: financialYear.id, label: financialYear.label })
    .from(financialYear)
    .where(eq(financialYear.label, info.label))
    .get()
  if (found) return found
  const inserted = tx
    .insert(financialYear)
    .values({ label: info.label, startDate: info.startDate, endDate: info.endDate })
    .returning({ id: financialYear.id, label: financialYear.label })
    .get()
  return inserted
}

/**
 * Take the next number in a series. Call inside the same transaction that saves
 * the document, so a failed save never uses up a number.
 */
export function takeNextNumber(tx: Tx | AppDb, docType: DocType, date: string): string {
  const fy = ensureFinancialYear(tx, date)
  let row = tx
    .select()
    .from(numberSeries)
    .where(and(eq(numberSeries.docType, docType), eq(numberSeries.financialYearId, fy.id)))
    .get()
  if (!row) {
    row = tx
      .insert(numberSeries)
      .values({ docType, financialYearId: fy.id, prefix: docType, nextNumber: 1 })
      .returning()
      .get()
  }
  const number = formatDocNumber(row.prefix, fy.label, row.nextNumber)
  tx.update(numberSeries)
    .set({ nextNumber: row.nextNumber + 1 })
    .where(eq(numberSeries.id, row.id))
    .run()
  return number
}
