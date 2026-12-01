// Pure helpers for the Fee Voucher (no React, no database), so they can be tested on their own.

export interface MonthlyFeeRow {
  period?: unknown; // a monthly fee stores its month here, like "2026-12"
  due_date?: unknown; // used only when the period is missing
  amount?: unknown;
  paid_amount?: unknown;
}

export interface MonthlySummary {
  feeMonthKey: string; // "2026-12", or "" when nothing is pending
  feeMonth: string; // "Dec-26"
  feeMonthName: string; // "December"
  tuitionFee: number; // what is still pending of the latest month
  pendingMonths: number; // how many EARLIER months are still unpaid
  pendingMonthNames: string[]; // those months, oldest first: ["Jul-26", "Aug-26"]
  dueAmount: number; // pending amount of those earlier months
  total: number; // tuitionFee + dueAmount
}

const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTH_KEY = /^(\d{4})-(0[1-9]|1[0-2])$/;

const pendingOf = (r: MonthlyFeeRow) => Math.max(0, Number(r.amount || 0) - Number(r.paid_amount || 0));

// the month of a fee row as "YYYY-MM"; "" if it cannot be found
export function monthKeyOf(row: MonthlyFeeRow): string {
  const period = String(row.period ?? "").trim();
  if (MONTH_KEY.test(period)) return period;
  const due = String(row.due_date ?? "").slice(0, 7);
  return MONTH_KEY.test(due) ? due : "";
}

// "2026-12" -> "Dec-26"
export function monthShort(key: string): string {
  const m = MONTH_KEY.exec(key);
  return m ? SHORT[Number(m[2]) - 1] + "-" + m[1].slice(2) : "-";
}

// "2026-12" -> "December"
export function monthFull(key: string): string {
  const m = MONTH_KEY.exec(key);
  return m ? FULL[Number(m[2]) - 1] : "-";
}

// "2026-12-10" -> "10-Dec-2026"
export function voucherDate(iso: string): string {
  const m = /^(\d{4})-(0[1-9]|1[0-2])-(\d{2})/.exec(String(iso ?? ""));
  return m ? `${m[3]}-${SHORT[Number(m[2]) - 1]}-${m[1]}` : "-";
}

// "2026-2027" -> "2026-27"; anything else is shown as it is
export function shortSession(name: string): string {
  const m = /^(\d{4})\s*-\s*(\d{4})$/.exec(String(name ?? "").trim());
  return m ? `${m[1]}-${m[2].slice(2)}` : String(name ?? "").trim();
}

// From ALL monthly fee rows of one student: the latest unpaid month is the voucher month,
// every earlier unpaid month goes into "Pending Months" and "Payable (Due)".
export function summarizeMonthly(rows: MonthlyFeeRow[]): MonthlySummary {
  const byMonth = new Map<string, number>();
  for (const r of rows || []) {
    const p = pendingOf(r);
    if (p <= 0) continue;
    const k = monthKeyOf(r);
    byMonth.set(k, (byMonth.get(k) || 0) + p);
  }
  // pending money whose month is unknown is still owed, so it is counted as due (but not as a month)
  const unknown = byMonth.get("") || 0;
  const keys = Array.from(byMonth.keys()).filter(Boolean).sort();

  if (keys.length === 0) {
    return { feeMonthKey: "", feeMonth: "-", feeMonthName: "-", tuitionFee: 0, pendingMonths: 0, pendingMonthNames: [], dueAmount: unknown, total: unknown };
  }
  const current = keys[keys.length - 1];
  const tuitionFee = byMonth.get(current) || 0;
  const dueAmount = keys.slice(0, -1).reduce((t, k) => t + (byMonth.get(k) || 0), 0) + unknown;
  return {
    feeMonthKey: current,
    feeMonth: monthShort(current),
    feeMonthName: monthFull(current),
    tuitionFee,
    pendingMonths: keys.length - 1,
    pendingMonthNames: keys.slice(0, -1).map(monthShort),
    dueAmount,
    total: tuitionFee + dueAmount,
  };
}

// One unpaid fee of a student at the moment of a payment.
export interface PaymentLine {
  row: MonthlyFeeRow; // the fee record (only its period / due date is used)
  monthly: boolean; // true for a Monthly / Tuition fee
  pending: number; // what was pending before this payment
  pay: number; // what this payment gives to it
}

export interface PaymentSummary {
  feeMonthKey: string;
  feeMonth: string; // "Nov-26"
  feeMonthName: string; // "November"
  tuitionFee: number; // monthly fee money received in this payment
  pendingMonths: number; // monthly months that are still not fully paid AFTER this payment
  pendingMonthNames: string[]; // those months, oldest first
  dueAmount: number; // everything that is still pending after this payment (all fee types)
}

// The numbers of the voucher printed right after a fee is collected.
// fallbackKey ("YYYY-MM", normally the month of today) is used when no monthly fee was paid.
export function summarizePayment(lines: PaymentLine[], fallbackKey: string): PaymentSummary {
  let key = "";
  let tuitionFee = 0;
  let dueAmount = 0;
  const stillPending = new Set<string>();
  for (const l of lines || []) {
    const left = Math.max(0, Number(l.pending || 0) - Number(l.pay || 0));
    dueAmount += left;
    if (!l.monthly) continue;
    const k = monthKeyOf(l.row);
    if (Number(l.pay) > 0) {
      tuitionFee += Number(l.pay);
      if (k && k > key) key = k;
    }
    if (left > 0 && k) stillPending.add(k);
  }
  const use = key || (MONTH_KEY.test(fallbackKey) ? fallbackKey : "");
  return {
    feeMonthKey: use,
    feeMonth: use ? monthShort(use) : "-",
    feeMonthName: use ? monthFull(use) : "-",
    tuitionFee,
    pendingMonths: stillPending.size,
    pendingMonthNames: Array.from(stillPending).sort().map(monthShort),
    dueAmount,
  };
}

// The voucher number from the database counter: 123 -> "FC-000123"
export function formatChallanNo(n: number): string {
  return "FC-" + String(Math.max(0, Math.floor(Number(n) || 0))).padStart(6, "0");
}

// `count` voucher numbers in a row, starting at `first`
export function challanNumbers(first: number, count: number): string[] {
  return Array.from({ length: Math.max(0, Math.floor(Number(count) || 0)) }, (_, i) => formatChallanNo(first + i));
}