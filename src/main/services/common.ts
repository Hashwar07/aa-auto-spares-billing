import type Database from 'better-sqlite3'
import type { AppDb } from '../db/client'
import { auditLog } from '../db/schema'

/** A Drizzle transaction, or the database itself (for code that runs in either). */
export type Tx = Parameters<Parameters<AppDb['transaction']>[0]>[0]
export type DbOrTx = AppDb | Tx

/** Errors with a message meant for the shop owner. */
export class UserError extends Error {}

export function nowIso(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

export function audit(tx: DbOrTx, action: string, docType: string | null, docId: number | null, details?: unknown): void {
  tx.insert(auditLog)
    .values({ action, docType, docId, details: details ?? null })
    .run()
}

/** Add whole months to a YYYY-MM-DD date, keeping the day within the month (31 Jan + 1 → 28/29 Feb). */
export function addMonths(date: string, months: number): string {
  const y = Number(date.slice(0, 4))
  const m = Number(date.slice(5, 7)) - 1 + months
  const d = Number(date.slice(8, 10))
  const year = y + Math.floor(m / 12)
  const month = ((m % 12) + 12) % 12
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const day = Math.min(d, lastDay)
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** The raw better-sqlite3 handle, for read queries that are clearer in plain SQL. */
export function raw(db: AppDb): Database.Database {
  return db.$client
}
