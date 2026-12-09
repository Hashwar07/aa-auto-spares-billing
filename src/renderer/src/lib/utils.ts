import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import type { Result } from '@shared/api'

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}

/** Turn a core Result into a value, or throw its friendly error message. */
export async function unwrap<T>(p: Promise<Result<T>>): Promise<T> {
  const r = await p
  if (!r.ok) throw new Error(r.error)
  return r.data
}
