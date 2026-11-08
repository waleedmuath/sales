import { DatabaseSync, type StatementSync } from 'node:sqlite'

/*
  A stand-in for Cloudflare D1 over Node's built-in SQLite, so the real Worker code runs in tests
  against a real database with the real migration. It covers what the Backend uses: prepare / bind,
  first / all / run, and batch (one transaction).
*/

type Param = string | number | null | Uint8Array

const clean = (args: unknown[]): Param[] => args.map(a => (a === undefined ? null : typeof a === 'boolean' ? Number(a) : (a as Param)))

class Statement {
  private db: DatabaseSync
  readonly sql: string
  private args: Param[]

  constructor(db: DatabaseSync, sql: string, args: Param[] = []) {
    this.db = db
    this.sql = sql
    this.args = args
  }

  bind(...args: unknown[]) { return new Statement(this.db, this.sql, clean(args)) }

  private prepared(): StatementSync { return this.db.prepare(this.sql) }
  private returnsRows(s: StatementSync) { return s.columns().length > 0 }

  async first<T>(column?: string): Promise<T | null> {
    const row = this.prepared().get(...this.args) as Record<string, unknown> | undefined
    if (!row) return null
    return (column ? row[column] : { ...row }) as T
  }

  async all<T>() {
    const s = this.prepared()
    if (!this.returnsRows(s)) { s.run(...this.args); return { results: [] as T[], success: true, meta: {} } }
    const results = (s.all(...this.args) as Record<string, unknown>[]).map(r => ({ ...r }))
    return { results: results as T[], success: true, meta: {} }
  }

  async run() {
    const s = this.prepared()
    if (this.returnsRows(s)) { s.all(...this.args); return { results: [], success: true, meta: { changes: 0 } } }
    const r = s.run(...this.args)
    return { results: [], success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }
  }
}

export interface TestDb {
  d1: D1Database
  raw: DatabaseSync
}

export function createD1(migrationSql: string[]): TestDb {
  const raw = new DatabaseSync(':memory:')
  raw.exec('PRAGMA foreign_keys = ON')
  for (const sql of migrationSql) raw.exec(sql)
  const d1 = {
    prepare: (sql: string) => new Statement(raw, sql),
    async batch(list: Statement[]) {
      raw.exec('BEGIN')
      try {
        const out = []
        for (const s of list) out.push(await s.all())
        raw.exec('COMMIT')
        return out
      } catch (e) {
        raw.exec('ROLLBACK')
        throw e
      }
    }
  } as unknown as D1Database
  return { d1, raw }
}
