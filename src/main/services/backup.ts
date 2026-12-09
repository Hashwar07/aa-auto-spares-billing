import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'fs'
import { basename, join } from 'path'
import { desc } from 'drizzle-orm'
import type { AppDb } from '../db/client'
import { backupLog } from '../db/schema'
import type { BackupInfo } from '@shared/api'

type Kind = BackupInfo['kind']

const KEEP: Record<Kind, number> = { auto: 30, manual: 30, pre_update: 10, pre_restore: 10 }
const PREFIX = 'aa-auto-spares'

function stamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

/** Keep only the newest `keep` backups of one kind in a folder. */
export function pruneBackups(folder: string, kind: Kind, keep = KEEP[kind]): void {
  if (!existsSync(folder)) return
  const files = readdirSync(folder)
    .filter((f) => f.startsWith(`${PREFIX}_${kind}_`) && f.endsWith('.db'))
    .sort()
    .reverse()
  for (const f of files.slice(keep)) unlinkSync(join(folder, f))
}

/**
 * Copy the live database into each folder using SQLite's online backup,
 * which is safe while the app is running. Returns one entry per copy made.
 */
export async function backupNow(db: AppDb, folders: string[], kind: Kind, when = new Date()): Promise<BackupInfo[]> {
  const results: BackupInfo[] = []
  const errors: string[] = []
  for (const folder of folders) {
    try {
      mkdirSync(folder, { recursive: true })
      const filePath = join(folder, `${PREFIX}_${kind}_${stamp(when)}.db`)
      await db.$client.backup(filePath)
      const sizeBytes = statSync(filePath).size
      if (sizeBytes === 0) throw new Error('Backup file is empty')
      db.insert(backupLog).values({ filePath, sizeBytes, kind }).run()
      pruneBackups(folder, kind)
      results.push({ filePath, sizeBytes, kind, at: when.toISOString() })
    } catch (e) {
      errors.push(`${folder}: ${(e as Error).message}`)
    }
  }
  if (results.length === 0 && errors.length) throw new Error(`Backup failed. ${errors.join('; ')}`)
  return results
}

export function listBackups(db: AppDb, limit = 50): BackupInfo[] {
  return db
    .select()
    .from(backupLog)
    .orderBy(desc(backupLog.id))
    .limit(limit)
    .all()
    .map((r) => ({ filePath: r.filePath, sizeBytes: r.sizeBytes, kind: r.kind, at: r.at }))
}

export function backupFileName(path: string): string {
  return basename(path)
}
