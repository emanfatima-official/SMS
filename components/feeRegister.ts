/* eslint-disable @typescript-eslint/no-explicit-any */

// Builds the "Fee Collection Register" data: one register per class and section.
// Each register has every student of that class and 12 month columns (March to February).
// A month box shows ALL the fees that were RECEIVED for that month (Monthly Fee, Registration Fee, Annual Charges and any other fee),
// added together: the amount on top and the date of the last payment below. Money that is still pending is not part of the register.
// It is a plain function with no React and no database code, so it can be tested on its own.

export type RegisterCell = { amount: number; date: string; dateText: string; na?: boolean }; // date = "YYYY-MM-DD" of the last payment, dateText = "12/10/26"
export type RegisterStudent = {
  id: string;
  serial: number;
  admissionNo: string;
  name: string;
  cells: RegisterCell[]; // 12 cells, March first
  collected: number; // all fees received in the chosen year
};
export type Register = {
  key: string;
  grade: string;
  section: string;
  title: string; // e.g. "Grade 10 - C"
  students: RegisterStudent[];
  monthTotals: number[]; // 12 totals, March first
  collected: number;
};
export type RegisterResult = { year: number; yearLabel: string; months: string[]; registers: Register[]; collected: number };
export type RegisterFilters = { campus?: string; grade?: string; section?: string };
export type RegisterDeps = {
  gradeOrder: readonly string[];
  normGrade: (g: unknown) => string;
  typeLabel: (feeType: unknown) => string; // not used by the register any more; kept so the callers that pass it still compile
};

// March first, February last
export const REGISTER_MONTHS = ["March", "April", "May", "June", "July", "August", "September", "October", "November", "December", "January", "February"];

const NO_CLASS = "No class";
const NO_SECTION = "No section";
const ADMISSION_KEYS = ["registration_number", "registration_no", "admission_no", "admission_number", "reg_no", "reg_number"];
const LEFT_STATUS = /inactive|passed\s*out|dropped/i;

const sameText = (a: unknown, b: unknown) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
const nameOf = (s: any) => String(s?.name ?? s?.full_name ?? s?.student_name ?? "Unnamed student");
const rollOf = (s: any) => String(s?.roll_number ?? s?.roll_no ?? "");
const amountOf = (r: any) => Number(r.amount || 0);
const paidOf = (r: any) => Number(r.paid_amount || 0);
const isPaid = (r: any) => String(r.status || "").toLowerCase() === "paid" || (amountOf(r) > 0 && paidOf(r) >= amountOf(r));
const owedOf = (r: any) => (isPaid(r) ? 0 : Math.max(0, amountOf(r) - paidOf(r)));
// money received on one fee row: what was paid, or the whole amount when it is marked Paid without a paid amount
const receivedOf = (r: any) => (paidOf(r) > 0 ? paidOf(r) : String(r.status || "").toLowerCase() === "paid" ? amountOf(r) : 0);

// The month a fee belongs to: its period (2026-10) when it has one, otherwise its due date.
function ymOf(r: any): { y: number; m: number } | null {
  const text = /^\d{4}-\d{2}$/.test(String(r.period ?? "")) ? String(r.period) : String(r.due_date || r.paid_date || r.created_at || "").slice(0, 7);
  const x = /^(\d{4})-(\d{2})$/.exec(text);
  if (!x) return null;
  const m = Number(x[2]);
  return m >= 1 && m <= 12 ? { y: Number(x[1]), m } : null;
}

// Register year starts in March: Oct 2026 -> 2026, Feb 2027 -> 2026, Mar 2027 -> 2027.
export function registerYearFor(d: Date): number {
  return d.getMonth() >= 2 ? d.getFullYear() : d.getFullYear() - 1;
}
export function registerYearLabel(year: number): string {
  return year + "-" + String((year + 1) % 100).padStart(2, "0");
}

// Column (0 = March ... 11 = February) of a fee in the chosen year, or -1 when it falls outside that year.
function columnOf(r: any, year: number): number {
  const p = ymOf(r);
  if (!p) return -1;
  if (p.m >= 3) return p.y === year ? p.m - 3 : -1;
  return p.y === year + 1 ? p.m + 9 : -1;
}

// "2026-10-12" (or a full timestamp) -> "12/10/26"; anything else -> ""
export function shortDate(v: unknown): string {
  const x = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ""));
  return x ? `${x[3]}/${x[2]}/${x[1].slice(2)}` : "";
}

export function admissionNoOf(s: any): string {
  for (const k of ADMISSION_KEYS) {
    const v = String(s?.[k] ?? "").trim();
    if (v) return v;
  }
  return "-";
}

// fee rows by student id; rows that have no student id are matched later by name and roll no
function indexFees(fees: any[]) {
  const byId = new Map<string, any[]>();
  const byName = new Map<string, any[]>();
  for (const r of fees) {
    if (r.student_id) {
      const k = String(r.student_id);
      byId.set(k, [...(byId.get(k) || []), r]);
    } else {
      const k = String(r.student_name ?? "").trim().toLowerCase();
      byName.set(k, [...(byName.get(k) || []), r]);
    }
  }
  return { byId, byName };
}
function feeRowsOf(s: any, idx: ReturnType<typeof indexFees>): any[] {
  const own = idx.byId.get(String(s.id)) || [];
  const loose = (idx.byName.get(nameOf(s).trim().toLowerCase()) || []).filter((r) => !r.roll_no || sameText(r.roll_no, rollOf(s)));
  return [...own, ...loose];
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Which months a student still owes, e.g. "Oct 2026, Nov 2026". Oldest first. (Used by the Pending Students download.)
// A fee that is not the monthly fee gets its name in brackets, e.g. "Oct 2026 (Registration Fee)". A fee without a date says "No date".
// Part paid fees count; fully paid ones do not.
export function pendingMonthsText(rows: any[], typeLabel: (t: unknown) => string): string {
  const seen = new Map<string, { order: number; text: string }>();
  for (const r of rows) {
    if (owedOf(r) <= 0) continue;
    const p = ymOf(r);
    const type = typeLabel(r.fee_type);
    const month = p ? SHORT_MONTHS[p.m - 1] + " " + p.y : "No date";
    const text = month + (/^monthly/i.test(type) ? "" : " (" + type + ")");
    if (!seen.has(text)) seen.set(text, { order: p ? p.y * 12 + p.m : Number.MAX_SAFE_INTEGER, text });
  }
  return Array.from(seen.values()).sort((a, b) => a.order - b.order || a.text.localeCompare(b.text)).map((x) => x.text).join(", ");
}

// Only the month names of the Monthly Fee that is still pending, e.g. "Oct, Nov". Oldest first, each month once, "-" when nothing is pending.
// Other fees (Registration, Annual) and fees without a month are not part of it. Part paid fees count; fully paid ones do not.
export function pendingMonthNames(rows: any[]): string {
  const found = new Map<string, number>();
  for (const r of rows) {
    if (!/monthly|tuition/i.test(String(r.fee_type ?? "")) || owedOf(r) <= 0) continue;
    const p = ymOf(r);
    if (!p) continue;
    const name = SHORT_MONTHS[p.m - 1];
    const order = p.y * 12 + p.m;
    if (!found.has(name) || order < (found.get(name) as number)) found.set(name, order);
  }
  return found.size ? Array.from(found.entries()).sort((a, b) => a[1] - b[1]).map(([n]) => n).join(", ") : "-";
}

// Student id -> pending months text, for every student who owes something (the caller picks which students it wants).
export function pendingMonthsById(students: any[], fees: any[], typeLabel: (t: unknown) => string): Map<string, string> {
  const idx = indexFees(fees);
  const out = new Map<string, string>();
  for (const s of students) {
    const text = pendingMonthsText(feeRowsOf(s, idx), typeLabel);
    if (text) out.set(String(s.id), text);
  }
  return out;
}

export function buildFeeRegister(students: any[], fees: any[], filters: RegisterFilters, year: number, deps: RegisterDeps): RegisterResult {
  const { gradeOrder, normGrade } = deps;
  const idx = indexFees(fees);

  type Draft = Omit<RegisterStudent, "serial">;
  const groups = new Map<string, { grade: string; section: string; list: Draft[] }>();

  for (const s of students) {
    if (filters.campus && !sameText(s.campus, filters.campus)) continue;
    if (filters.grade && normGrade(s.grade) !== filters.grade) continue;
    if (filters.section && !sameText(s.section, filters.section)) continue;

    const cells: RegisterCell[] = REGISTER_MONTHS.map(() => ({ amount: 0, date: "", dateText: "" }));
    let collected = 0;
    for (const r of feeRowsOf(s, idx)) {
      const got = receivedOf(r);
      if (got <= 0) continue;
      const c = columnOf(r, year);
      if (c < 0) continue;
      cells[c].amount += got;
      collected += got;
      const d = String(r.paid_date || "").slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d > cells[c].date) cells[c].date = d; // the last payment date of that month
    }
    for (const c of cells) c.dateText = shortDate(c.date);

    // Months before the student's first fee month are not applicable: mark them N/A (the first fee month = the oldest fee record of the student, of any status)
    let first = Number.MAX_SAFE_INTEGER;
    for (const r of feeRowsOf(s, idx)) {
      const p = ymOf(r);
      if (p) first = Math.min(first, p.y * 12 + p.m);
    }
    // a Fee Start Month saved on the student record decides the first month
    const fsm = /^(\d{4})-(\d{2})/.exec(String(s.fee_start_month ?? ""));
    if (fsm) first = Number(fsm[1]) * 12 + Number(fsm[2]);
    if (first !== Number.MAX_SAFE_INTEGER) {
      const start = year * 12 + 3; // March of the register year
      const naCount = Math.max(0, Math.min(12, first - start)); // months of this register year that come before the first fee month
      for (let i = 0; i < naCount; i++) if (cells[i].amount <= 0) cells[i].na = true;
    }

    // students who left (Inactive, Passed Out, Dropped) are listed only when they paid something in this year
    if (LEFT_STATUS.test(String(s.status ?? "")) && collected <= 0) continue;

    const grade = normGrade(s.grade) || NO_CLASS;
    const section = String(s.section ?? "").trim();
    const key = grade + "|" + section.toLowerCase();
    const g = groups.get(key) || { grade, section, list: [] };
    g.list.push({ id: String(s.id), admissionNo: admissionNoOf(s), name: nameOf(s), cells, collected });
    groups.set(key, g);
  }

  const rank = (g: string) => {
    if (g === NO_CLASS) return gradeOrder.length + 1;
    const i = gradeOrder.indexOf(g);
    return i === -1 ? gradeOrder.length : i;
  };

  const registers: Register[] = Array.from(groups.entries())
    .sort(([, a], [, b]) => rank(a.grade) - rank(b.grade) || a.grade.localeCompare(b.grade) || Number(!a.section) - Number(!b.section) || a.section.localeCompare(b.section))
    .map(([key, g]) => {
      const sorted = [...g.list].sort(
        (a, b) => a.admissionNo.localeCompare(b.admissionNo, undefined, { numeric: true }) || a.name.localeCompare(b.name)
      );
      const list: RegisterStudent[] = sorted.map((s, i) => ({ ...s, serial: i + 1 }));
      return {
        key,
        grade: g.grade,
        section: g.section,
        title: g.grade + " - " + (g.section || NO_SECTION),
        students: list,
        monthTotals: REGISTER_MONTHS.map((_, c) => list.reduce((t, s) => t + s.cells[c].amount, 0)),
        collected: list.reduce((t, s) => t + s.collected, 0),
      };
    });

  return { year, yearLabel: registerYearLabel(year), months: REGISTER_MONTHS, registers, collected: registers.reduce((t, r) => t + r.collected, 0) };
}