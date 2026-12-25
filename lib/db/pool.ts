import dns from "node:dns/promises";
import { Pool, type PoolClient, type QueryResultRow } from "pg";

export class DbConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DbConfigError";
  }
}

const globalForPg = globalThis as unknown as {
  __classdeskPgPool?: Pool;
  __classdeskPgPoolPromise?: Promise<Pool>;
};

export function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new DbConfigError(
      "DATABASE_URL is not configured. Set your Neon PostgreSQL pooled connection string in .env.local or Vercel Environment Variables."
    );
  }
  return url;
}

async function createPoolAsync(): Promise<Pool> {
  const connectionString = getDatabaseUrl();
  const u = new URL(connectionString);
  const hostname = u.hostname;
  const isLocal = hostname === "127.0.0.1" || hostname === "localhost";

  if (isLocal) {
    return new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    });
  }

  let resolvedHost = hostname;
  try {
    await dns.lookup(hostname);
  } catch {
    const resolver = new dns.Resolver();
    resolver.setServers(["8.8.8.8", "1.1.1.1"]);
    const ips = await resolver.resolve4(hostname);
    if (ips.length > 0) {
      resolvedHost = ips[0];
    }
  }

  return new Pool({
    host: resolvedHost,
    port: Number(u.port || 5432),
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: u.pathname.replace(/^\//, ""),
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    ssl: {
      rejectUnauthorized: false,
      servername: hostname,
    },
  });
}

export async function getPool(): Promise<Pool> {
  if (globalForPg.__classdeskPgPool) {
    return globalForPg.__classdeskPgPool;
  }
  if (!globalForPg.__classdeskPgPoolPromise) {
    globalForPg.__classdeskPgPoolPromise = createPoolAsync().then((pool) => {
      globalForPg.__classdeskPgPool = pool;
      return pool;
    });
  }
  return globalForPg.__classdeskPgPoolPromise;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
) {
  const pool = await getPool();
  return pool.query<T>(text, params);
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const pool = await getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
