import pg from "pg";

// int8 and numeric come back as strings by default; ours always fit in a JS number.
pg.types.setTypeParser(20, Number);
pg.types.setTypeParser(1700, Number);

let pool: pg.Pool | undefined;

export function db(): pg.Pool {
  return (pool ??= new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 }));
}

export async function q<T extends pg.QueryResultRow = any>(sql: string, args: unknown[] = [], on: pg.Pool | pg.PoolClient = db()) {
  return (await on.query<T>(sql, args)).rows;
}

export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await db().connect();
  try {
    await c.query("begin");
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
