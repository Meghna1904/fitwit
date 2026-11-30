export type Binding = string | number | null

export type QueryResult<Row = unknown> = { results: Row[] }

export interface Statement {
  bind(...values: Binding[]): Statement
  first<Row = Record<string, unknown>>(): Promise<Row | null>
  all<Row = Record<string, unknown>>(): Promise<QueryResult<Row>>
  run(): Promise<unknown>
}

export interface Database {
  prepare(sql: string): Statement
  batch(statements: Statement[]): Promise<QueryResult[]>
  initialize?(statements: Statement[]): Promise<void>
}
