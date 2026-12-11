import type { Profile } from "@/components/profileContext";

// Fallback only: the admin now chooses the campus where the fee is received (see "collectedCampus" below).
export const ADMIN_COLLECTED_AT = "Admin Office";

interface CollectionInput {
  receiptNo: string;
  student: { id?: unknown; name?: unknown; grade?: unknown; campus?: unknown };
  profile: Profile;
  heads: { name: string; amount: number }[];
  total: number;
  method: string;
  paidDate: string;
  transactionId?: string;
  // the campus where the admin is receiving the fee (chosen on the Collect Fee screen). Ignored for campus users.
  collectedCampus?: string;
}

const textOrNull = (v: unknown) => {
  const s = String(v ?? "").trim();
  return s ? s : null;
};

// A JazzCash or EasyPaisa payment must carry the transaction id of that payment.
export const needsTransactionId = (method: string) => /jazz\s*cash|easy\s*paisa/i.test(String(method ?? ""));

// The message to show when the transaction id is missing for a method that needs it, otherwise "".
export function transactionIdError(method: string, transactionId: string): string {
  return needsTransactionId(method) && !String(transactionId ?? "").trim() ? "Enter the " + String(method).trim() + " transaction ID." : "";
}

// The row saved in "fee_collections" when a fee is collected.
// student_campus = the campus the student belongs to.
// collected_campus = the campus where the fee was received:
//   a campus user: the campus of the logged-in user.
//   the admin: the campus the admin chose on the Collect Fee screen ("Admin Office" only if none was chosen).
export function buildCollectionRecord(i: CollectionInput) {
  const isAdmin = i.profile.role === "admin";
  // only a JazzCash or EasyPaisa payment keeps a transaction id; without one the key is left out
  const transactionId = needsTransactionId(i.method) ? textOrNull(i.transactionId) : null;
  return {
    receipt_no: i.receiptNo,
    student_id: textOrNull(i.student.id),
    student_name: textOrNull(i.student.name),
    grade: textOrNull(i.student.grade),
    student_campus: textOrNull(i.student.campus),
    collected_campus: isAdmin ? textOrNull(i.collectedCampus) || ADMIN_COLLECTED_AT : i.profile.campus,
    collected_by_id: i.profile.id,
    collected_by_name: i.profile.fullName || (isAdmin ? "Admin" : "Staff"),
    fee_heads: i.heads.map((h) => h.name).join(", "),
    amount: i.total,
    method: i.method,
    paid_date: i.paidDate,
    ...(transactionId ? { transaction_id: transactionId } : {}),
  };
}

// ---------- the read-only Fee Collections list ----------
export interface CollectionRow {
  id: string;
  receipt_no: string | null;
  student_name: string | null;
  grade: string | null;
  student_campus: string | null;
  collected_campus: string | null;
  collected_by_name: string | null;
  fee_heads: string | null;
  amount: number | string | null;
  method: string | null;
  transaction_id: string | null;
  paid_date: string | null;
  created_at: string | null;
}

export interface CollectionFilter {
  search: string;
  studentCampus: string;
  collectedCampus: string;
  from: string; // YYYY-MM-DD, or "" for no start
  to: string; // YYYY-MM-DD, or "" for no end
}

function sameText(a: unknown, b: unknown) {
  return String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
}

export function filterCollections(rows: CollectionRow[], f: CollectionFilter): CollectionRow[] {
  const q = f.search.trim().toLowerCase();
  return rows.filter((r) => {
    if (q && ![r.receipt_no, r.student_name, r.collected_by_name].some((v) => String(v ?? "").toLowerCase().includes(q))) return false;
    if (f.studentCampus && !sameText(r.student_campus, f.studentCampus)) return false;
    if (f.collectedCampus && !sameText(r.collected_campus, f.collectedCampus)) return false;
    const day = String(r.paid_date ?? "").slice(0, 10);
    if (f.from && day < f.from) return false;
    if (f.to && day > f.to) return false;
    return true;
  });
}

export function totalAmount(rows: CollectionRow[]): number {
  return rows.reduce((t, r) => t + (Number(r.amount) || 0), 0);
}