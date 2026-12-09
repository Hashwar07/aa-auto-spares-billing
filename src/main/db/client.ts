import Database from 'better-sqlite3'
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { eq } from 'drizzle-orm'
import * as schema from './schema'

export type AppDb = BetterSQLite3Database<typeof schema> & { $client: Database.Database }

export interface OpenDbOptions {
  /** File path, or ':memory:' for tests. */
  filename: string
  /** Folder holding the drizzle SQL migrations. */
  migrationsFolder: string
}

export function openDb({ filename, migrationsFolder }: OpenDbOptions): AppDb {
  const sqlite = new Database(filename)
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('foreign_keys = ON')
  sqlite.pragma('busy_timeout = 5000')
  sqlite.pragma('synchronous = FULL') // safest against power cuts
  const db = drizzle(sqlite, { schema }) as AppDb
  migrate(db, { migrationsFolder })
  seedDefaults(db)
  return db
}

/** Rows every new shop database needs. Safe to run on every start. */
export function seedDefaults(db: AppDb): void {
  db.transaction((tx) => {
    const existing = tx.select({ id: schema.settings.id }).from(schema.settings).where(eq(schema.settings.id, 1)).get()
    if (!existing) {
      tx.insert(schema.settings)
        .values({
          id: 1,
          shopName: 'AA Auto Spares',
          gstin: '33AAAAA0000A1Z5', // dummy until the owner gives the real GSTIN
          stateName: 'Tamil Nadu',
          stateCode: '33',
          gstScheme: 'composition'
        })
        .run()

      const units: { name: string; decimalsAllowed: boolean }[] = [
        { name: 'Nos', decimalsAllowed: false },
        { name: 'Set', decimalsAllowed: false },
        { name: 'Pair', decimalsAllowed: false },
        { name: 'Box', decimalsAllowed: false },
        { name: 'Kg', decimalsAllowed: true },
        { name: 'Mtr', decimalsAllowed: true },
        { name: 'Ltr', decimalsAllowed: true }
      ]
      tx.insert(schema.unit).values(units).run()

      tx.insert(schema.customer).values({ name: 'Cash customer', isWalkIn: true }).run()

      const expenseTypes = ['Rent', 'Electricity', 'Transport', 'Salary', 'Tea and snacks', 'Other']
      tx.insert(schema.expenseType)
        .values(expenseTypes.map((name) => ({ name })))
        .run()
    }
  })
}
