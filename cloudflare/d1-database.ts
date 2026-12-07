/**
 * Small, dependency-free adapter for Cloudflare D1.
 *
 * This is the first runtime migration seam only. It deliberately does not
 * pretend to replace better-sqlite3 or adapt the existing 453 synchronous
 * call sites. Callers must await every operation and provide parameterized SQL.
 */

export interface D1Result<T = unknown> {
  results?: T[];
  success: boolean;
  meta?: {
    changes?: number;
    last_row_id?: number;
    duration?: number;
  };
  error?: string;
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(columnName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

export interface SqlStatement {
  sql: string;
  params?: unknown[];
}

export class D1DatabaseAdapter {
  constructor(private readonly database: D1DatabaseLike) {}

  async first<T>(sql: string, params: unknown[] = []): Promise<T | null> {
    return this.database.prepare(sql).bind(...params).first<T>();
  }

  async all<T>(sql: string, params: unknown[] = []): Promise<T[]> {
    const result = await this.database.prepare(sql).bind(...params).all<T>();
    if (!result.success) {
      throw new Error(result.error ?? "D1 query failed");
    }
    return result.results ?? [];
  }

  async run(sql: string, params: unknown[] = []): Promise<D1Result> {
    const result = await this.database.prepare(sql).bind(...params).run();
    if (!result.success) {
      throw new Error(result.error ?? "D1 statement failed");
    }
    return result;
  }

  /**
   * Executes an ordered D1 batch. D1 batches are atomic at the database level;
   * this method is not a synchronous transaction callback like better-sqlite3.
   */
  async batch(statements: SqlStatement[]): Promise<D1Result[]> {
    if (statements.length === 0) return [];

    const prepared = statements.map(({ sql, params = [] }) =>
      this.database.prepare(sql).bind(...params),
    );
    const results = await this.database.batch(prepared);
    const failed = results.find((result) => !result.success);
    if (failed) {
      throw new Error(failed.error ?? "D1 batch failed");
    }
    return results;
  }
}
