import { describe, expect, it } from "vitest";
import {
  calculateAttendanceRate,
  deriveFeeStatus,
} from "@/lib/domain/metrics";
import { formatINR, rupeesToPaise } from "@/lib/utils";
import { aiIntentSchema } from "@/lib/ai/intent-schema";
import {
  contactPhoneSchema,
  optionalContactPhoneSchema,
} from "@/lib/validation/schemas";
import { checkRateLimit } from "@/lib/api/rate-limit";

describe("domain metrics", () => {
  it("computes attendance rate excluding leave and returns null when denominator is 0", () => {
    expect(
      calculateAttendanceRate({ present: 7, late: 1, absent: 2, leave: 3 })
    ).toBe(80);
    expect(
      calculateAttendanceRate({ present: 0, late: 0, absent: 0, leave: 4 })
    ).toBeNull();
  });

  it("derives fee status accurately in integer paise", () => {
    expect(deriveFeeStatus(1500000, 0)).toEqual({
      outstandingPaise: 1500000,
      status: "unpaid",
    });
    expect(deriveFeeStatus(1500000, 1000000)).toEqual({
      outstandingPaise: 500000,
      status: "partial",
    });
    expect(deriveFeeStatus(1500000, 1500000)).toEqual({
      outstandingPaise: 0,
      status: "paid",
    });
  });
});

describe("INR money helpers", () => {
  it("parses rupee strings to integer paise and rejects invalid values", () => {
    expect(rupeesToPaise("15000")).toBe(1500000);
    expect(rupeesToPaise("10,000.50")).toBe(1000050);
    expect(rupeesToPaise("-500")).toBeNull();
    expect(rupeesToPaise("abc")).toBeNull();
  });

  it("formats paise in Indian rupee grouping", () => {
    expect(formatINR(1500000)).toContain("15,000.00");
  });
});

describe("AI intent schema", () => {
  it("accepts valid read-only intent", () => {
    const parsed = aiIntentSchema.parse({
      intent: "list_overdue_fees",
      filters: { batchName: "Mathematics Batch A" },
    });
    expect(parsed.intent).toBe("list_overdue_fees");
    expect(parsed.filters.batchName).toBe("Mathematics Batch A");
  });

  it("rejects arbitrary SQL or unknown intents", () => {
    expect(() =>
      aiIntentSchema.parse({
        intent: "drop_table_students",
        filters: {},
      })
    ).toThrow();
  });
});

describe("contact validation & rate limit", () => {
  it("validates 10-15 digit student and guardian contact numbers", () => {
    expect(contactPhoneSchema.parse("9000000101")).toBe("9000000101");
    expect(contactPhoneSchema.parse("+91 98765-43210")).toBe("+91 98765-43210");
    expect(() => contactPhoneSchema.parse("12345")).toThrow();
    expect(() => contactPhoneSchema.parse("not-a-phone")).toThrow();
    expect(optionalContactPhoneSchema.parse("")).toBe("");
    expect(optionalContactPhoneSchema.parse(null)).toBeNull();
    expect(() => optionalContactPhoneSchema.parse("999")).toThrow();
  });

  it("enforces sliding-window rate limits", () => {
    const key = `test-rl-${Date.now()}`;
    expect(checkRateLimit(key, 2, 60000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60000).allowed).toBe(true);
    const blocked = checkRateLimit(key, 2, 60000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });
});
