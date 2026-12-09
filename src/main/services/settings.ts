import { eq } from 'drizzle-orm'
import { z } from 'zod'
import type { AppDb } from '../db/client'
import { auditLog, settings } from '../db/schema'
import type { SettingsDto } from '@shared/api'

const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/

export const settingsSchema = z.object({
  shopName: z.string().trim().min(1, 'Enter the shop name').max(80),
  addressLine1: z.string().trim().max(120),
  addressLine2: z.string().trim().max(120),
  city: z.string().trim().max(60),
  pincode: z
    .string()
    .trim()
    .regex(/^(\d{6})?$/, 'Pincode must be 6 digits'),
  phone: z.string().trim().max(40),
  email: z.string().trim().max(80),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => v === '' || GSTIN_RE.test(v), 'GSTIN format looks wrong (15 characters, e.g. 33ABCDE1234F1Z5)'),
  stateName: z.string().trim().min(1),
  stateCode: z
    .string()
    .trim()
    .regex(/^\d{2}$/, 'State code is 2 digits'),
  gstScheme: z.enum(['composition', 'regular']),
  compositionRateBp: z.number().int().min(0).max(10000),
  roundOffToRupee: z.boolean(),
  billFooter: z.string().trim().max(200),
  billTerms: z.string().trim().max(500),
  externalBackupFolder: z.string().trim().nullable(),
  idleLockMinutes: z.number().int().min(0).max(240)
})

export function getSettings(db: AppDb): SettingsDto {
  const row = db.select().from(settings).where(eq(settings.id, 1)).get()
  if (!row) throw new Error('Settings missing')
  return {
    shopName: row.shopName,
    addressLine1: row.addressLine1,
    addressLine2: row.addressLine2,
    city: row.city,
    pincode: row.pincode,
    phone: row.phone,
    email: row.email,
    gstin: row.gstin,
    stateName: row.stateName,
    stateCode: row.stateCode,
    gstScheme: row.gstScheme,
    compositionRateBp: row.compositionRateBp,
    roundOffToRupee: row.roundOffToRupee,
    billFooter: row.billFooter,
    billTerms: row.billTerms,
    externalBackupFolder: row.externalBackupFolder,
    idleLockMinutes: row.idleLockMinutes
  }
}

export function updateSettings(db: AppDb, input: SettingsDto): SettingsDto {
  const parsed = settingsSchema.parse(input)
  const before = getSettings(db)
  db.transaction((tx) => {
    tx.update(settings)
      .set({ ...parsed, updatedAt: new Date().toISOString() })
      .where(eq(settings.id, 1))
      .run()
    tx.insert(auditLog)
      .values({ action: 'settings_update', details: { before, after: parsed } })
      .run()
  })
  return getSettings(db)
}
