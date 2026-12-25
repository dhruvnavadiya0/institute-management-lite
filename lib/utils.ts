import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Format integer paise as Indian Rupees with Indian grouping (e.g. ₹15,000.00).
 * Never uses floating-point arithmetic for core balance calculations.
 */
export function formatINR(paise: number | bigint | null | undefined): string {
  const numPaise = typeof paise === "bigint" ? Number(paise) : (paise ?? 0);
  const rupees = numPaise / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

/**
 * Parse a rupee string (e.g. "15000" or "15000.50") to integer paise.
 * Returns null if invalid or negative.
 */
export function rupeesToPaise(value: string | number): number | null {
  const str = String(value).trim().replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(str)) return null;
  const [whole, frac = ""] = str.split(".");
  const paddedFrac = (frac + "00").slice(0, 2);
  return Number(whole) * 100 + Number(paddedFrac);
}

/**
 * Today's calendar date (YYYY-MM-DD) in Asia/Kolkata.
 */
export function getTodayIST(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/**
 * First day of the current month (YYYY-MM-DD) in Asia/Kolkata.
 */
export function getMonthStartIST(): string {
  const today = getTodayIST();
  return `${today.slice(0, 7)}-01`;
}

/**
 * Format an ISO date (YYYY-MM-DD) or timestamp for display in India locale.
 */
export function formatDateIN(value: string | null | undefined): string {
  if (!value) return "—";
  const date = value.length === 10 ? new Date(`${value}T00:00:00+05:30`) : new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}
