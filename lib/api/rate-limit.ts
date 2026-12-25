import type { NextRequest } from "next/server";

interface Bucket {
  timestamps: number[];
}

const globalRateMap = globalThis as unknown as {
  __classdeskRateLimit?: Map<string, Bucket>;
};

function getMap(): Map<string, Bucket> {
  if (!globalRateMap.__classdeskRateLimit) {
    globalRateMap.__classdeskRateLimit = new Map<string, Bucket>();
  }
  return globalRateMap.__classdeskRateLimit;
}

export function getClientIp(request: NextRequest): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return "local";
}

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const map = getMap();
  const bucket = map.get(key) ?? { timestamps: [] };

  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

  if (bucket.timestamps.length >= maxRequests) {
    const oldest = bucket.timestamps[0];
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + windowMs - now) / 1000)
    );
    map.set(key, bucket);
    return { allowed: false, retryAfterSeconds };
  }

  bucket.timestamps.push(now);
  map.set(key, bucket);
  return { allowed: true, retryAfterSeconds: 0 };
}
