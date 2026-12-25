import dns from "node:dns/promises";
import pg from "pg";

const { Client } = pg;

export async function buildPgConfig(connectionString) {
  const u = new URL(connectionString);
  const hostname = u.hostname;
  const isLocal = hostname === "127.0.0.1" || hostname === "localhost";

  if (isLocal) {
    return { connectionString };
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

  return {
    host: resolvedHost,
    port: Number(u.port || 5432),
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: u.pathname.replace(/^\//, ""),
    ssl: {
      rejectUnauthorized: false,
      servername: hostname,
    },
  };
}

export async function connectPgClient(candidates) {
  let lastErr;
  for (const url of candidates) {
    if (!url) continue;
    try {
      const cfg = await buildPgConfig(url);
      const client = new Client(cfg);
      await client.connect();
      return client;
    } catch (err) {
      lastErr = err;
      if (err && (err.code === "ENOTFOUND" || err.code === "ENODATA")) {
        continue;
      }
      throw err;
    }
  }
  throw lastErr || new Error("No valid PostgreSQL connection string provided.");
}
