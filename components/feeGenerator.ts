/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase } from "@/components/supabaseClient";

const pad = (n: number) => String(n).padStart(2, "0");

// The session starts in April. To change it, edit m >= 3 here.
export function currentPeriods(d = new Date()) {
  const y = d.getFullYear();
  const m = d.getMonth();
  const startYear = m >= 3 ? y : y - 1;
  return {
    today: `${y}-${pad(m + 1)}-${pad(d.getDate())}`,
    month: `${y}-${pad(m + 1)}`,
    session: `${startYear}-${startYear + 1}`,
    sessionStart: `${startYear}-04-01`,
  };
}

const ANNUAL_NAMES = ["annual charges", "examination fee"];

// Generates fees automatically based on the student's grade. Returns how many new rows were created.
export async function ensureFees(student: any): Promise<number> {
    if (!student?.id) return 0;
  // a Free student has no fees: nothing is ever created for him or her
  const { data: me } = await supabase.from("students").select("is_free").eq("id", student.id).maybeSingle();
  if (me?.is_free) return 0;
  const status = String(student.status ?? "").toLowerCase();
  if (status === "passed out" || status === "inactive") return 0;

  let grade = String(student.grade ?? "").trim();
  if (/^\d+$/.test(grade)) grade = "Grade " + grade;
  if (!grade) return 0;

  const { data: st } = await supabase.from("fee_structure").select("*").eq("grade", grade).maybeSingle();
  if (!st) return 0;

  const { data: existing } = await supabase.from("student_fees").select("fee_type,due_date,period").eq("student_id", student.id);
  const rows = existing || [];
    if (rows.length > 0) return 0;
  const p = currentPeriods();
  const type = (r: any) => String(r.fee_type ?? "").trim().toLowerCase();
  const day = (r: any) => String(r.due_date ?? "").slice(0, 10);

  const hasMonthly = rows.some((r) => type(r) === "monthly fee" && (r.period === p.month || day(r).slice(0, 7) === p.month));
  const hasInSession = (names: string[]) =>
    rows.some((r) => names.includes(type(r)) && (r.period === p.session || day(r) >= p.sessionStart));

  const base = {
    student_id: student.id,
    student_name: String(student.name ?? ""),
    grade,
    roll_no: String(student.roll_number ?? student.roll_no ?? ""),
    campus: student.campus,
    paid_amount: 0,
    status: "Pending",
    due_date: p.today,
  };

  const toAdd: any[] = [];
  
  if (Number(st.annual_charges) > 0 && !hasInSession(ANNUAL_NAMES))
    toAdd.push({ ...base, fee_type: "Annual Charges", amount: Number(st.annual_charges), period: p.session });
  if (Number(st.monthly_fee) > 0 && !hasMonthly)
    toAdd.push({ ...base, fee_type: "Monthly Fee", amount: Number(st.monthly_fee), period: p.month });

  if (toAdd.length === 0) return 0;
  const { error } = await supabase.from("student_fees").upsert(toAdd, { onConflict: "student_id,fee_type,period", ignoreDuplicates: true });
  if (error) {
    console.log(error);
    return 0;
  }
  return toAdd.length;
}
