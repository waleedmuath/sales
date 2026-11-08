import type { Env } from '../env.ts'

/* Small helpers over D1, so the routes read like what they do. */

export async function all<T = Record<string, unknown>>(env: Env, sql: string, ...args: unknown[]): Promise<T[]> {
  return (await env.DB.prepare(sql).bind(...args).all<T>()).results
}

export async function first<T = Record<string, unknown>>(env: Env, sql: string, ...args: unknown[]): Promise<T | null> {
  return env.DB.prepare(sql).bind(...args).first<T>()
}

export async function run(env: Env, sql: string, ...args: unknown[]): Promise<D1Result> {
  return env.DB.prepare(sql).bind(...args).run()
}

export const stmt = (env: Env, sql: string, ...args: unknown[]) => env.DB.prepare(sql).bind(...args)

/** Several statements in one transaction: all of them happen, or none. */
export const batch = (env: Env, list: D1PreparedStatement[]) => (list.length ? env.DB.batch(list) : Promise.resolve([]))

export function parse<T>(v: unknown, fallback: T): T {
  if (typeof v !== 'string' || !v) return fallback
  try { return JSON.parse(v) as T } catch { return fallback }
}

/** `?, ?, ?` for an IN list. */
export const marks = (n: number) => Array.from({ length: n }, () => '?').join(', ')
