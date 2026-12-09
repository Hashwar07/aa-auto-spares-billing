import { randomBytes } from 'crypto'
import bcrypt from 'bcryptjs'
import { eq } from 'drizzle-orm'
import type { AppDb } from '../db/client'
import { appUser, auditLog, settings } from '../db/schema'
import type { AuthStatus, ResetPasswordInput, SetupInput, SetupResult } from '@shared/api'

const BCRYPT_ROUNDS = 10
const MIN_PASSWORD = 6

export class AuthError extends Error {}

/** In-memory login state for this app window. Cleared on logout or restart. */
export interface Session {
  username: string | null
}

export function createSession(): Session {
  return { username: null }
}

function owner(db: AppDb) {
  return db.select().from(appUser).limit(1).get()
}

export function authStatus(db: AppDb, session: Session): AuthStatus {
  const o = owner(db)
  return { hasOwner: !!o, loggedIn: !!o && session.username === o.username, username: session.username }
}

/** Readable recovery key, e.g. K7QM-2XPA-9RTD-H4WN (no 0/O/1/I to avoid mistakes). */
export function generateRecoveryKey(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = randomBytes(16)
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length])
  return [0, 4, 8, 12].map((i) => chars.slice(i, i + 4).join('')).join('-')
}

function normaliseKey(key: string): string {
  return key.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function setupOwner(db: AppDb, session: Session, input: SetupInput): SetupResult {
  const username = input.username.trim()
  if (!username) throw new AuthError('Enter a username')
  if (input.password.length < MIN_PASSWORD) throw new AuthError(`Password must be at least ${MIN_PASSWORD} characters`)
  if (owner(db)) throw new AuthError('The owner account is already set up')

  const recoveryKey = generateRecoveryKey()
  db.transaction((tx) => {
    tx.insert(appUser)
      .values({
        username,
        passwordHash: bcrypt.hashSync(input.password, BCRYPT_ROUNDS),
        recoveryKeyHash: bcrypt.hashSync(normaliseKey(recoveryKey), BCRYPT_ROUNDS)
      })
      .run()
    if (input.shopName.trim()) {
      tx.update(settings).set({ shopName: input.shopName.trim() }).where(eq(settings.id, 1)).run()
    }
    tx.insert(auditLog).values({ action: 'owner_setup', details: { username } }).run()
  })
  session.username = username
  return { recoveryKey }
}

export function login(db: AppDb, session: Session, username: string, password: string): AuthStatus {
  const o = owner(db)
  if (!o) throw new AuthError('No owner account yet')
  const ok = o.username.toLowerCase() === username.trim().toLowerCase() && bcrypt.compareSync(password, o.passwordHash)
  if (!ok) throw new AuthError('Wrong username or password')
  db.update(appUser)
    .set({ lastLoginAt: new Date().toISOString() })
    .where(eq(appUser.id, o.id))
    .run()
  session.username = o.username
  return authStatus(db, session)
}

export function logout(db: AppDb, session: Session): AuthStatus {
  session.username = null
  return authStatus(db, session)
}

export function resetPassword(db: AppDb, input: ResetPasswordInput): true {
  const o = owner(db)
  if (!o) throw new AuthError('No owner account yet')
  if (input.newPassword.length < MIN_PASSWORD) throw new AuthError(`Password must be at least ${MIN_PASSWORD} characters`)
  if (!bcrypt.compareSync(normaliseKey(input.recoveryKey), o.recoveryKeyHash)) {
    throw new AuthError('Recovery key does not match')
  }
  db.transaction((tx) => {
    tx.update(appUser)
      .set({ passwordHash: bcrypt.hashSync(input.newPassword, BCRYPT_ROUNDS) })
      .where(eq(appUser.id, o.id))
      .run()
    tx.insert(auditLog).values({ action: 'password_reset' }).run()
  })
  return true
}
