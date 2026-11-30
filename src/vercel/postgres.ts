import pg from 'pg'
import type { Binding, Database, QueryResult, Statement } from '../worker/database.js'

class PostgresStatement implements Statement {
  constructor(
    private readonly pool: pg.Pool,
    private readonly sql: string,
    private readonly values: Binding[] = [],
  ) {}

  bind(...values: Binding[]): PostgresStatement {
    return new PostgresStatement(this.pool, this.sql, values)
  }

  async all<Row = Record<string, unknown>>(connection: pg.Pool | pg.PoolClient = this.pool) {
    const { rows } = await connection.query(this.sql, this.values)
    return { results: rows as Row[] }
  }

  async first<Row = Record<string, unknown>>(): Promise<Row | null> {
    const { results } = await this.all<Row>()
    return results[0] ?? null
  }

  async run() {
    return this.all()
  }
}

export class PostgresDatabase implements Database {
  constructor(private readonly pool: pg.Pool) {}

  prepare(sql: string): PostgresStatement {
    let position = 0
    return new PostgresStatement(this.pool, sql.replaceAll('?', () => `$${++position}`))
  }

  async batch(statements: PostgresStatement[]): Promise<QueryResult[]> {
    return this.transaction(statements, false)
  }

  async initialize(statements: PostgresStatement[]): Promise<void> {
    await this.transaction(statements, true)
  }

  private async transaction(statements: PostgresStatement[], initialize: boolean) {
    const connection = await this.pool.connect()
    try {
      await connection.query('BEGIN')
      // Serialize schema creation across cold starts.
      if (initialize) await connection.query('SELECT pg_advisory_xact_lock(649823080)')
      const results: QueryResult[] = []
      for (const statement of statements) results.push(await statement.all(connection))
      await connection.query('COMMIT')
      return results
    } catch (error) {
      await connection.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      connection.release()
    }
  }
}
