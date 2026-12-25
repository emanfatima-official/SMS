"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect, ReactNode } from "react";
import { Bell, Search, Wallet, Calendar, Upload, Plus, Eye, MoreVertical, ChevronLeft, ChevronRight, X, ArrowLeft, Lock} from "lucide-react";
import Link from "next/link";
import { campuses } from "@/components/campusData";
import { supabase } from "@/components/supabaseClient";
import { useProfile } from "@/components/profileContext";

const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500";
const campusList = campuses.filter((c) => c.name !== "All Campuses");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const STATUSES = ["Paid", "Pending"];
const thisYear = new Date().getFullYear();
const YEARS = [thisYear - 2, thisYear - 1, thisYear, thisYear + 1];
// Is tareekh se pehle ke unmarked din absent nahi ginte (purane records mehfooz rahein)
const ABSENT_RULE_FROM = "2026-10-01";

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();
const num = (v: unknown) => Number(v) || 0;
const money = (n: unknown) => num(n).toLocaleString();
const nameOf = (t: any) => String(t.name ?? t.full_name ?? t.teacher_name ?? "");
const empOf = (t: any) => String(t.employee_id ?? t.emp_id ?? t.teacher_id ?? "");

const salaryOf = (t: any) => num(t.salary ?? t.monthly_salary);

const pad2 = (n: number) => String(n).padStart(2, "0");
const isoOf = (d: Date) => d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
const isSunday = (iso: string) => new Date(iso + "T00:00:00").getDay() === 0;

// Us mahine ke working din (Sunday ke bagair)
function workingDates(monthIdx: number, year: number): string[] {
  const last = new Date(year, monthIdx + 1, 0).getDate();
  const out: string[] = [];
  for (let d = 1; d <= last; d++) {
    const iso = `${year}-${pad2(monthIdx + 1)}-${pad2(d)}`;
    if (!isSunday(iso)) out.push(iso);
  }
  return out;
}

// Ek din ki salary = basic / 30 (har mahine ke liye, Sunday bhi shamil)
const MONTH_DAYS = 30;
const perDayRate = (basic: number, _monthIdx: number, _year: number) => basic / MONTH_DAYS;

// Is mahine ki sab teachers ki attendance: key (naam|employee id) -> { tareekh -> status }
async function getAttendanceMap(monthIdx: number, year: number): Promise<Map<string, Map<string, string>>> {
  const mm = pad2(monthIdx + 1);
  const from = `${year}-${mm}-01`;
  const to = `${year}-${mm}-${pad2(new Date(year, monthIdx + 1, 0).getDate())}`;
  const all: any[] = [];
  for (let i = 0; i < 20; i++) {
    const { data, error } = await supabase
      .from("attendance")
      .select("date, person_name, roll_no, status")
      .eq("person_type", "teacher")
      .gte("date", from)
      .lte("date", to)
      .order("id", { ascending: true })
      .range(i * 1000, i * 1000 + 999);
    if (error) throw new Error(error.message);
    all.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  const out = new Map<string, Map<string, string>>();
  all.forEach((r) => {
    const k = norm(r.person_name) + "|" + norm(r.roll_no);
    if (!out.has(k)) out.set(k, new Map());
    out.get(k)!.set(String(r.date), String(r.status));
  });
  return out;
}

// Absent din: mark kiye hue Absent + wo working din jin par attendance lagi hi nahi (aaj se pehle ke)
function absentDaysFrom(marks: Map<string, string> | undefined, monthIdx: number, year: number): number {
  const todayIso = isoOf(new Date());
  let n = 0;
  for (const iso of workingDates(monthIdx, year)) {
    const st = marks?.get(iso);
    if (st) {
      if (norm(st) === "absent") n++;
    } else if (iso < todayIso && iso >= ABSENT_RULE_FROM) {
      n++;
    }
  }
  return n;
}
// Present din: us mahine ke working din jin par Present ya Late mark hua
function presentDaysFrom(marks: Map<string, string> | undefined, monthIdx: number, year: number): number {
  let n = 0;
  for (const iso of workingDates(monthIdx, year)) {
    const st = norm(marks?.get(iso) ?? "");
    if (st === "present" || st === "late") n++;
  }
  return n;
}

// Advance ki agli kat'ti: monthly kat'ti, lekin baaki balance aur doosre Pending records ke hisse se zyada nahi
function advanceDueFor(tid: number, recs: any[], advs: any[]) {
  const active = advs.filter((a) => Number(a.teacher_id) === tid && a.status === "Active");
  const balance = active.reduce((s, a) => s + num(a.amount) - num(a.amount_recovered), 0);
  const monthly = active.reduce((s, a) => s + Math.min(num(a.monthly_deduction), num(a.amount) - num(a.amount_recovered)), 0);
  const committed = recs
    .filter((r) => Number(r.teacher_id_ref) === tid && r.status === "Pending")
    .reduce((s, r) => s + num(r.advance_deduction), 0);
  return Math.max(0, Math.min(monthly, balance - committed));
}

// 1) Is mahine ke missing records banao  2) Sab Pending records ka absent dobara hisaab
async function autoGenerateAndSync(recs: any[], teachers: any[], advs: any[], own: (c: string) => boolean) {
  let changed = false;
  let skipped = 0;
  const now = new Date();
  const curMonth = MONTHS[now.getMonth()];
  const curYear = now.getFullYear();

  const have = new Set(
    recs.filter((r) => r.month === curMonth && Number(r.year) === curYear).map((r) => String(r.teacher_id_ref))
  );
  const toCreate: any[] = [];
  for (const t of teachers) {
        if (!own(t.campus)) continue;
    if (have.has(String(t.id))) continue;
    const basic = salaryOf(t);
    if (!basic) { skipped++; continue; }
    const adv = advanceDueFor(Number(t.id), recs, advs);
    toCreate.push({
      teacher_id_ref: String(t.id),
      teacher_name: nameOf(t),
      employee_id: empOf(t),
      designation: t.designation ?? "",
      subject: t.subject ?? t.subjects ?? "",
      campus: t.campus ?? "",
      month: curMonth,
      year: curYear,
      basic_salary: basic,
      allowances: 0,
      deductions: 0,
      advance_deduction: adv,
      absent_days: 0,
      absent_deduction: 0,
      net_salary: basic - adv,
      status: "Pending",
    });
  }
  if (toCreate.length) {
    const { error } = await supabase
      .from("salary_records")
      .upsert(toCreate, { onConflict: "teacher_id_ref,month,year", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
    changed = true;
  }

  let list = recs.filter((r) => r.status === "Pending" && own(r.campus));
  if (toCreate.length) {
    const { data } = await supabase.from("salary_records").select("*").eq("status", "Pending");
    list = (data || list).filter((r: any) => own(r.campus));
  }

  const groups = new Map<string, any[]>();
  list.forEach((r) => {
    const k = r.month + "|" + r.year;
    groups.set(k, [...(groups.get(k) || []), r]);
  });
  for (const [k, items] of groups) {
    const [m, y] = k.split("|");
    const mi = MONTHS.indexOf(m);
    if (mi < 0) continue;
    const attMap = await getAttendanceMap(mi, Number(y));
   await Promise.all(
      items.map(async (r) => {
        const days = absentDaysFrom(attMap.get(norm(r.teacher_name) + "|" + norm(r.employee_id)), mi, Number(y));
        const basic = num(r.basic_salary);
        const ded = Math.min(basic, Math.round(days * perDayRate(basic, mi, Number(y))));

        // advance deduction dobara hisaab (apne ilawa doosre Pending records ka hissa nikal kar)
        const tid = Number(r.teacher_id_ref);
        const active = advs.filter((a) => Number(a.teacher_id) === tid && a.status === "Active");
        const balance = active.reduce((s, a) => s + num(a.amount) - num(a.amount_recovered), 0);
        const monthly = active.reduce((s, a) => s + Math.min(num(a.monthly_deduction), num(a.amount) - num(a.amount_recovered)), 0);
        const others = list
          .filter((x) => x.id !== r.id && Number(x.teacher_id_ref) === tid)
          .reduce((s, x) => s + num(x.advance_deduction), 0);
        const adv = Math.max(0, Math.min(monthly, balance - others));
        const oldAdv = num(r.advance_deduction);
        r.advance_deduction = adv;

        if (days === num(r.absent_days) && ded === num(r.absent_deduction) && adv === oldAdv) return;
        const netSalary = basic + num(r.allowances) - num(r.deductions) - adv - ded;
        const { error } = await supabase
          .from("salary_records")
          .update({ absent_days: days, absent_deduction: ded, advance_deduction: adv, net_salary: netSalary })
          .eq("id", r.id);
        if (error) throw new Error(error.message);
        changed = true;
      })
    );
  }
  return { changed, skipped };
}

// Is teacher ke us mahine ke Absent din (unique dates)
// Is teacher ke us mahine ke Absent din (mark kiye hue + unmarked)
async function getAbsentDays(t: any, monthIdx: number, year: number): Promise<number> {
  const map = await getAttendanceMap(monthIdx, year);
  return absentDaysFrom(map.get(norm(nameOf(t)) + "|" + norm(empOf(t))), monthIdx, year);
}

/* ---------------- Advance helper functions (isi file mein) ---------------- */

// Naya advance dena: monthly kat'ti khud nikalti hai
async function giveAdvance(input: { teacherId: number; amount: number; recoveryMonths: number; reason?: string }) {
  const monthly = Math.ceil(input.amount / input.recoveryMonths);
  const { error } = await supabase.from("teacher_advances").insert({
    teacher_id: input.teacherId,
    amount: input.amount,
    recovery_months: input.recoveryMonths,
    monthly_deduction: monthly,
    reason: input.reason || null,
  });
  if (error) throw new Error(error.message);
}

// Is teacher ki agli salary se kitna katna hai
async function getAdvanceDeduction(teacherId: number): Promise<number> {
  const { data, error } = await supabase
    .from("teacher_advances")
    .select("amount, amount_recovered, monthly_deduction")
    .eq("teacher_id", teacherId)
    .eq("status", "Active");
  if (error) throw new Error(error.message);
  return (data ?? []).reduce(
    (sum: number, a: any) => sum + Math.min(num(a.monthly_deduction), num(a.amount) - num(a.amount_recovered)),
    0
  );
}

// Salary Paid hone par: kat'ti advances mein jodo (purani pehle)
async function applyRecovery(teacherId: number, total: number) {
  if (total <= 0) return;
  const { data, error } = await supabase
    .from("teacher_advances")
    .select("id, amount, amount_recovered")
    .eq("teacher_id", teacherId)
    .eq("status", "Active")
    .order("advance_date", { ascending: true });
  if (error) throw new Error(error.message);

  let left = total;
  for (const a of data ?? []) {
    if (left <= 0) break;
    const take = Math.min(left, num(a.amount) - num(a.amount_recovered));
    const recovered = num(a.amount_recovered) + take;
    await supabase
      .from("teacher_advances")
      .update({ amount_recovered: recovered, status: recovered >= num(a.amount) ? "Cleared" : "Active" })
      .eq("id", a.id);
    left -= take;
  }
}

// Salary wapas Pending / delete hone par: kat'ti ulat do (nayi advance se pehle)
async function reverseRecovery(teacherId: number, total: number) {
  if (total <= 0) return;
  const { data, error } = await supabase
    .from("teacher_advances")
    .select("id, amount_recovered")
    .eq("teacher_id", teacherId)
    .gt("amount_recovered", 0)
    .order("advance_date", { ascending: false });
  if (error) throw new Error(error.message);

  let left = total;
  for (const a of data ?? []) {
    if (left <= 0) break;
    const give = Math.min(left, num(a.amount_recovered));
    await supabase
      .from("teacher_advances")
      .update({ amount_recovered: num(a.amount_recovered) - give, status: "Active" })
      .eq("id", a.id);
    left -= give;
  }
}

/* -------------------------------------------------------------------------- */
const SALARY_CATEGORY = "Teacher Salary";

// Salary Paid hone par ledger mein Expense entry banao (dobara chale to update hoti hai, duplicate nahi banti)
async function postSalaryToLedger(p: { recordId: string | number; name: string; empId: string; campus: string; month: string; year: number | string; amount: number; by: string }) {
  if (p.amount <= 0) return;
  // category ledger_categories mein na ho to bana do
  const cat = await supabase.from("ledger_categories").select("id").eq("name", SALARY_CATEGORY).eq("type", "Expense").limit(1);
  if (!cat.error && (cat.data || []).length === 0) {
    await supabase.from("ledger_categories").insert({ name: SALARY_CATEGORY, type: "Expense" });
  }
  const { error } = await supabase.from("ledger_entries").upsert(
    {
      entry_date: isoOf(new Date()),
      campus: p.campus,
      description: `Teacher salary: ${p.name}${p.empId ? " (" + p.empId + ")" : ""} - ${p.month} ${p.year}`,
      type: "Expense",
      category: SALARY_CATEGORY,
      amount: p.amount,
      created_by: p.by,
      source_ref: "salary:" + p.recordId,
    },
    { onConflict: "source_ref" }
  );
  if (error) throw new Error(error.message);
}

// Salary wapas Pending / delete ho to ledger entry bhi hata do
async function removeSalaryFromLedger(recordId: string | number) {
  const { error } = await supabase.from("ledger_entries").delete().eq("source_ref", "salary:" + recordId);
  if (error) throw new Error(error.message);
}

/* ---------------- Salary slip ---------------- */
// Salary Paid hone par slip ka record save karo (dobara chale to update hota hai, duplicate nahi banta)
async function saveSlip(p: { recordId: string | number; name: string; empId: string; designation: string; subject: string; campus: string; month: string; year: number | string; basic: number; allowances: number; deductions: number; advance: number; absentDays: number; absentDed: number; net: number; by: string }) {
  const mi = MONTHS.indexOf(p.month);
  let present = 0;
  try {
    const att = await getAttendanceMap(mi, Number(p.year));
    present = presentDaysFrom(att.get(norm(p.name) + "|" + norm(p.empId)), mi, Number(p.year));
  } catch {}
  const { error } = await supabase.from("salary_slips").upsert(
    {
      slip_no: `SLP-${p.year}${pad2(mi + 1)}-${p.empId || p.recordId}`,
      salary_record_id: String(p.recordId),
      teacher_name: p.name,
      employee_id: p.empId,
      designation: p.designation,
      subject: p.subject,
      campus: p.campus,
      month: p.month,
      year: Number(p.year),
      basic_salary: p.basic,
      allowances: p.allowances,
      deductions: p.deductions,
      advance_deduction: p.advance,
      absent_days: p.absentDays,
      absent_deduction: p.absentDed,
      present_days: present,
      net_salary: p.net,
      paid_date: isoOf(new Date()),
      generated_by: p.by,
    },
    { onConflict: "salary_record_id" }
  );
  if (error) throw new Error(error.message);
}

// Salary wapas Pending / delete ho to slip bhi hata do
async function removeSlip(recordId: string | number) {
  const { error } = await supabase.from("salary_slips").delete().eq("salary_record_id", String(recordId));
  if (error) throw new Error(error.message);
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
      <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
        <div className="mb-4 flex items-center">
          <h3 className="mr-auto text-lg font-bold text-navy">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close"><X className="size-5 text-muted" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

const emptyForm = { teacherId: "", month: MONTHS[new Date().getMonth()], year: String(thisYear), basic: "", allowances: "", deductions: "", status: "Pending" };
const emptyAdv = { teacherId: "", amount: "", months: "1", reason: "" };

export default function TeacherSalaryRecord() {
        const { profile, ownsCampus, isAdmin, campus: myCampus } = useProfile();
  const [records, setRecords] = useState<any[]>([]);
  const [teachers, setTeachers] = useState<any[]>([]);
  const [advances, setAdvances] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // filter bar: draft values, "Get Record" dabane par apply hoti hain
  const [dTeacher, setDTeacher] = useState("");
  const [dMonth, setDMonth] = useState("");
  const [dYear, setDYear] = useState(String(thisYear));
  const [dCampus, setDCampus] = useState("");
  const [applied, setApplied] = useState({ teacher: "", month: "", year: String(thisYear), campus: "" });
  // login wala campus: list mein sab se pehle aur shuru mein chuna hua
  const ownCampus = campusList.find((c) => norm(c.name) === norm(myCampus));
  useEffect(() => {
    if (!ownCampus) return;
    setDCampus(ownCampus.name);
    setApplied((a) => ({ ...a, campus: ownCampus.name }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownCampus?.name]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [perPageInput, setPerPageInput] = useState("10");
  const perPage = Math.max(1, Math.min(1000, parseInt(perPageInput, 10) || 10));
  const [menuId, setMenuId] = useState<string | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  
  const [viewing, setViewing] = useState<any | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);

  // advance states
  const [advDed, setAdvDed] = useState(0); // Add Salary form mein auto-filled advance kat'ti
  const [absentDays, setAbsentDays] = useState(0);
const [absentDed, setAbsentDed] = useState(0);
  const [showAdvance, setShowAdvance] = useState(false); // Give Advance modal
  const [advForm, setAdvForm] = useState(emptyAdv);
  const [advBusy, setAdvBusy] = useState(false);
  const [advError, setAdvError] = useState("");
  const [advTeacher, setAdvTeacher] = useState<any | null>(null); // Advance details modal

  const [genSkipped, setGenSkipped] = useState(0);
    const [presentMap, setPresentMap] = useState<Record<string, number>>({});
const [editing, setEditing] = useState<any | null>(null);
const [slip, setSlip] = useState<any | null>(null);
const [editForm, setEditForm] = useState({ allowances: "", deductions: "", advance: "" });

 async function loadData() {
  setLoading(true);
  const [r, t, a] = await Promise.all([
    supabase.from("salary_records").select("*").order("created_at", { ascending: false }),
    supabase.from("teachers").select("*"),
    supabase.from("teacher_advances").select("*").order("advance_date", { ascending: false }),
  ]);
  if (r.error) console.log(r.error);
  if (t.error) console.log(t.error);
  if (a.error) console.log(a.error);
  let recs: any[] = r.data || [];
  const tch: any[] = t.data || [];
  const advs: any[] = a.data || [];
  try {
    const res = await autoGenerateAndSync(recs, tch, advs, ownsCampus);
    setGenSkipped(res.skipped);
    if (res.changed) {
      const again = await supabase.from("salary_records").select("*").order("created_at", { ascending: false });
      if (again.data) recs = again.data;
    }
  } catch (e) {
    console.log(e);
  }
  setRecords(recs);
  setTeachers(tch);
  setAdvances(advs);
    try {
    const monthKeys = Array.from(new Set(recs.map((r) => r.month + "|" + r.year)));
    const pm: Record<string, number> = {};
    for (const k of monthKeys) {
      const [m, y] = k.split("|");
      const mi = MONTHS.indexOf(m);
      if (mi < 0) continue;
      const att = await getAttendanceMap(mi, Number(y));
      recs
        .filter((r) => r.month === m && String(r.year) === y)
        .forEach((r) => {
          pm[r.id] = presentDaysFrom(att.get(norm(r.teacher_name) + "|" + norm(r.employee_id)), mi, Number(y));
        });
    }
    setPresentMap(pm);
  } catch (e) {
    console.log(e);
  }
  setLoading(false);
}
  useEffect(() => { loadData(); }, []);

  function getRecord() {
    setApplied({ teacher: dTeacher, month: dMonth, year: dYear, campus: dCampus });
    setPage(1);
  }

  const q = norm(search);
  const filtered = records.filter(
    (r) =>
      (!applied.teacher || String(r.teacher_id_ref) === applied.teacher) &&
      (!applied.month || r.month === applied.month) &&
      (!applied.year || String(r.year) === applied.year) &&
      (!applied.campus || norm(r.campus) === norm(applied.campus)) &&
      (!q || [r.teacher_name, r.employee_id, r.subject].some((v) => norm(v).includes(q)))
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * perPage;
  const pageRows = filtered.slice(startIdx, startIdx + perPage);
  const firstPage = Math.max(1, Math.min(safePage - 2, totalPages - 4));
const pageNumbers: number[] = [];
for (let p = firstPage; p <= Math.min(totalPages, firstPage + 4); p++) pageNumbers.push(p);

  // Net = Basic + Allowances - Deductions - Advance
const net = (r: any) => num(r.basic_salary) + num(r.allowances) - num(r.deductions) - num(r.advance_deduction) - num(r.absent_deduction);
const formNet = num(form.basic) + num(form.allowances) - num(form.deductions) - advDed - absentDed;

// Absent kat'ti ka auto hisaab
const perDay = perDayRate(num(form.basic), MONTHS.indexOf(form.month), Number(form.year));
const autoAbsent = Math.min(num(form.basic), Math.round(absentDays * perDay));

useEffect(() => {
  if (!adding || !form.teacherId) { setAbsentDays(0); return; }
  const t = teachers.find((x) => String(x.id) === form.teacherId);
  if (!t) return;
  let cancelled = false;
  getAbsentDays(t, MONTHS.indexOf(form.month), Number(form.year))
    .then((d) => { if (!cancelled) setAbsentDays(d); })
    .catch(() => { if (!cancelled) setAbsentDays(0); });
  return () => { cancelled = true; };
}, [adding, form.teacherId, form.month, form.year, teachers]);

useEffect(() => { setAbsentDed(autoAbsent); }, [autoAbsent]);

  async function pickTeacher(id: string) {
    const t = teachers.find((x) => String(x.id) === id);
    setForm((f) => ({ ...f, teacherId: id, basic: t?.salary ? String(t.salary) : f.basic }));
    try {
      setAdvDed(id ? await getAdvanceDeduction(Number(id)) : 0);
    } catch {
      setAdvDed(0);
    }
  }

  async function saveRecord() {
    const t = teachers.find((x) => String(x.id) === form.teacherId);
    if (!t) return alert("Please select a teacher.");
        if (!num(form.basic)) return alert("Please enter the basic salary.");
    const dup = records.find((r) => String(r.teacher_id_ref) === form.teacherId && r.month === form.month && String(r.year) === form.year);
    if (dup) return alert("A salary record for this teacher already exists for this month.");
    if (formNet < 0) return alert("Net salary is going negative. Please check the deductions.");
    setBusy(true);
    const { data: inserted, error } = await supabase.from("salary_records").insert({
      teacher_id_ref: String(t.id),
      teacher_name: nameOf(t),
      employee_id: empOf(t),
      designation: t.designation ?? "",
      subject: t.subject ?? t.subjects ?? "",
      campus: t.campus ?? "",
      month: form.month,
      year: Number(form.year),
      basic_salary: num(form.basic),
      allowances: num(form.allowances),
      deductions: num(form.deductions),
      advance_deduction: advDed,
      absent_days: absentDays,
absent_deduction: absentDed,
          net_salary: formNet,
      status: form.status,
    }).select("id").single();
    if (error) {
      setBusy(false);
     return alert("Failed to save: " + error.message);
    }
    // Agar record seedha Paid save hua to recovery bhi foran lagao
    if (form.status === "Paid" && advDed > 0) {
      try {
        await applyRecovery(Number(t.id), advDed);
      } catch (e) {
        alert("Record saved but the advance could not be updated: " + (e instanceof Error ? e.message : ""));
      }
    }

   

    setBusy(false);
  setAdding(false);
setForm(emptyForm);
setAdvDed(0);
setAbsentDays(0);
setAbsentDed(0);
    loadData();
  }

  async function setStatus(r: any, status: string) {
        if (!ownsCampus(r.campus)) return alert("You can only change the status of records from your own campus.");
    setMenuId(null);
    const { error } = await supabase.from("salary_records").update({ status }).eq("id", r.id);
    if (error) return alert("Failed to change status: " + error.message);

    try {
      const tid = Number(r.teacher_id_ref);
      const amt = num(r.advance_deduction);
      if (status === "Paid") await applyRecovery(tid, amt);
      else await reverseRecovery(tid, amt);
    } catch (e) {
      alert("Status changed but the advance could not be updated: " + (e instanceof Error ? e.message : ""));
    }
    try {
      if (status === "Paid") {
        await postSalaryToLedger({
          recordId: r.id,
          name: r.teacher_name,
          empId: r.employee_id,
          campus: r.campus,
          month: r.month,
          year: r.year,
          amount: net(r),
          by: profile?.fullName || "System",
        });
      } else {
        await removeSalaryFromLedger(r.id);
      }
    } catch (e) {
      alert("Status changed but the ledger could not be updated: " + (e instanceof Error ? e.message : ""));
    }
    try {
      if (status === "Paid") {
        await saveSlip({
          recordId: r.id, name: r.teacher_name, empId: r.employee_id, designation: r.designation ?? "", subject: r.subject ?? "",
          campus: r.campus, month: r.month, year: r.year, basic: num(r.basic_salary), allowances: num(r.allowances),
          deductions: num(r.deductions), advance: num(r.advance_deduction), absentDays: num(r.absent_days),
          absentDed: num(r.absent_deduction), net: net(r), by: profile?.fullName || "System",
        });
      } else {
        await removeSlip(r.id);
      }
    } catch (e) {
      alert("Status changed but the salary slip could not be updated: " + (e instanceof Error ? e.message : ""));
    }
    if (status === "Paid") await openSlip(r); // Paid hote hi slip khul jaye

    loadData();
  }

  async function removeRecord(r: any) {
    setMenuId(null);
        if (r.status === "Paid") return alert("A Paid salary record cannot be deleted.");

        if (!ownsCampus(r.campus)) return alert("You can only delete records from your own campus.");
     if (!confirm(`Delete the ${r.month} ${r.year} record of ${r.teacher_name}?`)) return;
    // Paid record delete ho to advance ki recovery wapas ulat do
    if (r.status === "Paid" && num(r.advance_deduction) > 0) {
      try {
        await reverseRecovery(Number(r.teacher_id_ref), num(r.advance_deduction));
      } catch (e) {
        return alert("Failed to reverse the advance: " + (e instanceof Error ? e.message : ""));
      }
    }
 if (r.status === "Paid") {
      try {
        await removeSalaryFromLedger(r.id);
      } catch (e) {
        return alert("Failed to remove the ledger entry: " + (e instanceof Error ? e.message : ""));
      }
    }
        try { await removeSlip(r.id); } catch {}
    const { error } = await supabase.from("salary_records").delete().eq("id", r.id);
    if (error) return alert("Failed to delete: " + error.message);
    loadData();
  }

  // Slip kholo: pehle save hui slip, na mile to record se bana do (purane Paid records ke liye)
  async function openSlip(r: any) {
    const { data } = await supabase.from("salary_slips").select("*").eq("salary_record_id", String(r.id)).maybeSingle();
    setSlip(
      data || {
        slip_no: "SLP-" + r.year + pad2(MONTHS.indexOf(r.month) + 1) + "-" + (r.employee_id || r.id),
        teacher_name: r.teacher_name, employee_id: r.employee_id, designation: r.designation, subject: r.subject,
        campus: r.campus, month: r.month, year: r.year,
        basic_salary: r.basic_salary, allowances: r.allowances, deductions: r.deductions,
        advance_deduction: r.advance_deduction, absent_days: r.absent_days, absent_deduction: r.absent_deduction,
        present_days: presentMap[r.id] ?? 0, net_salary: net(r), paid_date: "",
      }
    );
  }

  // Give Advance modal ka save
  const advSelected = teachers.find((t) => String(t.id) === advForm.teacherId);
  const advAmt = num(advForm.amount);
  const advMonths = num(advForm.months);
  const advPerMonth = advAmt > 0 && advMonths > 0 ? Math.ceil(advAmt / advMonths) : 0;


  async function saveEdit() {
  if (!editing) return;
    if (!ownsCampus(editing.campus)) return alert("You can only edit records from your own campus.");
  const tid = Number(editing.teacher_id_ref);
  const active = advances.filter((a) => Number(a.teacher_id) === tid && a.status === "Active");
  const balance = active.reduce((s, a) => s + num(a.amount) - num(a.amount_recovered), 0);
  const others = records
    .filter((r) => r.id !== editing.id && Number(r.teacher_id_ref) === tid && r.status === "Pending")
    .reduce((s, r) => s + num(r.advance_deduction), 0);
  if (num(editForm.advance) > Math.max(0, balance - others)) {
    return alert("Advance deduction cannot exceed the remaining advance balance.");
  }
  const netSalary = num(editing.basic_salary) + num(editForm.allowances) - num(editForm.deductions) - num(editForm.advance) - num(editing.absent_deduction);
  if (netSalary < 0) return alert("Net salary minus mein ja rahi hai. Kat'tiyan check karein.");
  setBusy(true);
  const { error } = await supabase
    .from("salary_records")
    .update({
      allowances: num(editForm.allowances),
      deductions: num(editForm.deductions),
      advance_deduction: num(editForm.advance),
      net_salary: netSalary,
    })
    .eq("id", editing.id);
  setBusy(false);
  if (error) return alert("Save nahi hua: " + error.message);
  setEditing(null);
  loadData();
}
  async function saveAdvance() {
    if (!advForm.teacherId || advAmt <= 0 || advMonths <= 0) {
      return setAdvError("Teacher, amount and months are required.");
    }
        if (advSelected && !ownsCampus(advSelected.campus))  return setAdvError("You can only give advances to teachers of your own campus.");
    const sal = num(advSelected?.salary);
    if (sal && advAmt > sal) {
      return setAdvError(`Advance cannot exceed the monthly salary (Rs. ${sal.toLocaleString()}).`);
    }
    setAdvBusy(true);
    setAdvError("");
    try {
      await giveAdvance({ teacherId: Number(advForm.teacherId), amount: advAmt, recoveryMonths: advMonths, reason: advForm.reason });
      setShowAdvance(false);
      setAdvForm(emptyAdv);
      loadData();
    } catch (e) {
      setAdvError(e instanceof Error ? e.message : "Failed to save advance");
    }
    setAdvBusy(false);
  }

  function exportCsv() {
    if (filtered.length === 0) return alert("There are no records to export.");
    const esc = (v: unknown) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
    const head = ["Teacher Name", "Teacher ID", "Designation", "Subject", "Month", "Year", "Basic Salary", "Allowances", "Deductions", "Present Days", "Absent Deduction", "Advance", "Net Salary", "Status"];
    const lines = filtered.map((r) => [r.teacher_name, r.employee_id, r.designation, r.subject, r.month, r.year, r.basic_salary, r.allowances, r.deductions, presentMap[r.id] ?? "", r.absent_deduction, r.advance_deduction, net(r), r.status].map(esc).join(","));
    const blob = new Blob([[head.map(esc).join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "teacher-salary-records.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const th = "border-r border-slate-200 px-2 py-3 text-center text-[11px] font-semibold text-slate-600 last:border-r-0";
const td = "border-r border-slate-100 px-2 py-3 text-center text-[11px] text-navy last:border-r-0";
  return (
    <main className="flex flex-col gap-4 p-4">
      {/* Top bar */}
      <header className="flex h-10 items-center gap-4">
        <div className="flex max-w-xl flex-1 items-center gap-2 rounded-lg bg-sky-50 px-3 py-2">
          <Search className="size-4 text-muted" />
          <input className="w-full bg-transparent text-sm outline-none" placeholder="Search anything..." />
        </div>
        <div className="ml-auto flex items-center gap-4">
          <Bell className="size-5 text-navy" />
          <div className="flex items-center gap-2">
            <div className="grid size-9 place-items-center rounded-full bg-blue-600 text-white">A</div>
            <div className="leading-tight">
              <b className="text-sm text-navy">Admin</b>
              <small className="block text-xs text-muted">Administrator</small>
            </div>
          </div>
        </div>
      </header>

      {/* Back link */}
<Link href="/teachers" className="flex w-fit items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-700">
  <ArrowLeft className="size-4" /> Back to Teachers
</Link>

      {/* Title */}
      <section className="flex items-center gap-4">
        <div className="grid size-16 place-items-center rounded-xl bg-blue-600 text-white"><Wallet className="size-8" /></div>
        <div>
          <h1 className="text-3xl font-bold text-navy">Teacher Salary Record</h1>
          <p className="text-sm text-muted">View, manage and track teacher salary records.</p>
        </div>
      </section>

      {genSkipped > 0 && (
  <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
   Salary is not set in the teachers table for {genSkipped} teacher(s), so no salary record was created for them.
  </div>
)}

      {/* Filters */}
      <section className="grid items-end gap-4 rounded-xl border border-slate-100 bg-white p-5 shadow-sm md:grid-cols-[1.2fr_1.2fr_1fr_1.4fr_auto]">
        <div>
          <label className="mb-1 block text-sm font-medium text-navy">Teacher</label>
          <select className={field} value={dTeacher} onChange={(e) => setDTeacher(e.target.value)}>
            <option value="">All Teachers</option>
            {teachers.filter((t) => !dCampus || norm(t.campus) === norm(dCampus)).map((t) => <option key={t.id} value={String(t.id)}>{nameOf(t)}</option>)}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-navy">Month</label>
          <select className={field} value={dMonth} onChange={(e) => setDMonth(e.target.value)}>
            <option value="">Select Month</option>
            {MONTHS.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-navy">Year</label>
          <select className={field} value={dYear} onChange={(e) => setDYear(e.target.value)}>
            <option value="">All Years</option>
            {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-navy">Campus</label>
          <select
            className={field}
            value={dCampus}
            onChange={(e) => {
              const v = e.target.value;
              setDCampus(v);
              setDTeacher("");
              setApplied((a) => ({ ...a, campus: v, teacher: "" }));
              setPage(1);
            }}
          >
            {ownCampus && <option value={ownCampus.name}>{ownCampus.name}</option>}
            <option value="">All Campuses</option>
            {campusList.filter((c) => c !== ownCampus).map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
        </div>
        <button type="button" onClick={getRecord} className="flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700">
          <Search className="size-4" /> Get Record
        </button>
      </section>

      {/* Table card */}
      <section className="rounded-xl border border-slate-100 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex max-w-md flex-1 items-center gap-2 rounded-lg border border-slate-300 px-3 py-2.5">
            <Search className="size-4 text-blue-600" />
            <input className="w-full bg-transparent text-sm outline-none" placeholder="Search teacher by name, ID or subject..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          </div>
          <button type="button" onClick={exportCsv} className="ml-auto flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-blue-600">
            <Upload className="size-4" /> Export
          </button>
<button type="button" onClick={loadData} className="flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-blue-600">
  Sync attendance
</button>
<button type="button" onClick={() => { setAdvForm(emptyAdv); setAdvError(""); setShowAdvance(true); }} className="flex items-center gap-2 rounded-lg border border-blue-600 px-4 py-2.5 text-sm font-semibold text-blue-600 hover:bg-blue-50">
  Give Advance
</button>
          <button type="button" onClick={() => { setForm(emptyForm); setAdvDed(0); setAbsentDays(0); setAbsentDed(0); setAdding(true); }} className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">
            <Plus className="size-4" /> Add Salary Record
          </button>
        </div>

        <div className="rounded-lg border border-slate-200">
          <table className="w-full text-left">
            <thead className="bg-slate-50">
              <tr>{["Sr. #", "Teacher Name", "Teacher ID", "Designation", "Subject", "Month", "Year", "Basic Salary", "Allowances", "Deductions", "Present", "Absent", "Advance", "Net Salary", "Status", "Actions"].map((h) => <th key={h} className={th}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={16} className="p-6 text-center text-sm text-muted">Loading...</td></tr>}
              {!loading && pageRows.length === 0 && <tr><td colSpan={16} className="p-6 text-center text-sm text-muted"> No salary records found.</td></tr>}
              {pageRows.map((r, i) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className={td}>{startIdx + i + 1}</td>
                  <td className={td}>{r.teacher_name}</td>
                  <td className={td}>{r.employee_id || "-"}</td>
                  <td className={td}>{r.designation || "-"}</td>
                  <td className={td}>{r.subject || "-"}</td>
                  <td className={td}>{r.month}</td>
                  <td className={td}>{r.year}</td>
                  <td className={td}>{money(r.basic_salary)}</td>
                  <td className={td}>{money(r.allowances)}</td>
                  <td className={td}>{money(r.deductions)}</td>
                                    <td className={td}>{presentMap[r.id] !== undefined ?  presentMap[r.id] + " days" : "-"}</td>
                  <td className={td}>
                  {money(r.absent_deduction)}
                  {num(r.absent_days) > 0 && <span className="block text-[10px] text-muted">{r.absent_days} day</span>}
                  </td>
                  <td className={td}>{money(r.advance_deduction)}</td>
                  <td className={td + "  font-semibold"}>{money(net(r))}</td>
                  <td className={td}>
                    <span className={"rounded-full px-3 py-1 text-xs font-medium " + (r.status === "Paid" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700")}>{r.status}</span>
                  </td>
                  <td className={td + " relative"}>
                   <div className="flex items-center justify-center gap-2">
                      <button type="button" onClick={() => setViewing(r)} aria-label="View" className="grid size-7 place-items-center rounded-full bg-blue-50 text-blue-600"><Eye className="size-4" /></button>
                                           {ownsCampus(r.campus) ? (
                        <button
                          type="button"
                          aria-label="More"
                          onClick={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            const menuH = 190;
                            const top = rect.bottom + 4 + menuH > window.innerHeight ? rect.top - menuH - 4 : rect.bottom + 4;
                            setMenuPos({ top, left: rect.right - 160 });
                            setMenuId(menuId === r.id ? null : r.id);
                          }}
                          className="grid size-7 place-items-center rounded-full text-slate-600 hover:bg-slate-100"
                        >
                          <MoreVertical className="size-4" />
                        </button>
                      ) : (
                        <span  title="View only (record from another campus)" className="grid size-7 place-items-center"><Lock className="size-3.5 text-slate-300" /></span>
                      )}
                    </div>
                    {menuId === r.id && (
                      <>
                        <div className="fixed inset-0 z-10" onClick={() => setMenuId(null)} />
                        <div style={{ top: menuPos.top, left: menuPos.left }} className="fixed z-20 w-40 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
{r.status !== "Paid" && (
  <button type="button" onClick={() => setStatus(r, "Paid")} className="block w-full px-3 py-1.5 text-left text-xs text-navy hover:bg-blue-50">Mark as Paid</button>
)}

{r.status !== "Paid" && (
  <button
    type="button"
    onClick={() => {
      setMenuId(null);
      setEditing(r);
      setEditForm({ allowances: String(num(r.allowances)), deductions: String(num(r.deductions)), advance: String(num(r.advance_deduction)) });
    }}
    className="block w-full px-3 py-1.5 text-left text-xs text-navy hover:bg-blue-50"
  >
    Edit amounts
  </button>
)}
                          <button type="button" onClick={() => { setMenuId(null); setAdvTeacher(r); }} className="block w-full px-3 py-1.5 text-left text-xs text-navy hover:bg-blue-50">Advance details</button>
                                                    {r.status === "Paid" && <button type="button" onClick={() => { setMenuId(null); openSlip(r); }} className="block w-full px-3 py-1.5 text-left text-xs text-navy hover:bg-blue-50">Salary slip</button>}
                          <button type="button" onClick={() => removeRecord(r)} className="block w-full px-3 py-1.5 text-left text-xs text-red-500 hover:bg-red-50">Delete record</button>
                        </div>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

<div className="mt-4 flex items-center justify-between text-xs text-muted">
  <span>Showing {filtered.length === 0 ? 0 : startIdx + 1} to {Math.min(startIdx + perPage, filtered.length)} of {filtered.length} records</span>
  <div className="flex items-center gap-3">
    <span>Rows per page</span>
   <select
      aria-label="Rows per page"
      value={perPageInput}
      onChange={(e) => { setPerPageInput(e.target.value); setPage(1); }}
      className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-navy outline-none focus:border-blue-500"
    >
      <option value="10">10</option>
      <option value="25">25</option>
      <option value="50">50</option>
      <option value="100">100</option>
    </select>
    <div className="flex items-center gap-1.5">
      <button type="button" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)} className="grid size-8 place-items-center rounded-md border border-slate-300 text-blue-600 disabled:opacity-40"><ChevronLeft className="size-4" /></button>
      {pageNumbers.map((p) => (
        <button key={p} type="button" onClick={() => setPage(p)} className={"grid size-8 place-items-center rounded-md border text-sm font-medium " + (p === safePage ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white text-navy")}>{p}</button>
      ))}
      <button type="button" disabled={safePage >= totalPages} onClick={() => setPage(safePage + 1)} className="grid size-8 place-items-center rounded-md border border-slate-300 text-blue-600 disabled:opacity-40"><ChevronRight className="size-4" /></button>
    </div>
  </div>
</div>
      </section>

      {/* View modal */}
      {viewing && (
        <Modal title="Salary Details" onClose={() => setViewing(null)}>
          <div className="flex flex-col text-sm">
            {[
              ["Teacher", viewing.teacher_name], ["Teacher ID", viewing.employee_id], ["Designation", viewing.designation], ["Subject", viewing.subject],
              ["Campus", viewing.campus], ["Month / Year", viewing.month + " " + viewing.year], ["Basic Salary", "Rs. " + money(viewing.basic_salary)],
              ["Allowances", "Rs. " + money(viewing.allowances)], ["Deductions", "Rs. " + money(viewing.deductions)],
                           ["Present", presentMap[viewing.id] !== undefined ? presentMap[viewing.id] + " days" : "-"],
              ["Absent", num(viewing.absent_days) + " day (Rs. " + money(viewing.absent_deduction) + ")"],
              ["Advance", "Rs. " + money(viewing.advance_deduction)],
              ["Net Salary", "Rs. " + money(net(viewing))], ["Status", viewing.status],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between border-b border-slate-100 py-2 last:border-0">
                <span className="text-muted">{k}</span><b className="text-navy">{v || "-"}</b>
              </div>
            ))}
          </div>
                    {viewing.status === "Paid" && (
            <div className="mt-4 flex justify-end">
              <button type="button" onClick={() => { const v = viewing; setViewing(null); openSlip(v); }} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white">Salary Slip</button>
            </div>
          )}
        </Modal>
      )}

      {/* Add modal */}
      {adding && (
        <Modal title="Add Salary Record" onClose={() => setAdding(false)}>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="col-span-2">
              <label className="mb-1 block font-medium text-navy">Teacher *</label>
              <select className={field} value={form.teacherId} onChange={(e) => pickTeacher(e.target.value)}>
                <option value="">Select teacher</option>
                {teachers.filter((t) => ownsCampus(t.campus)).map((t) => <option key={t.id} value={String(t.id)}>{nameOf(t)} {empOf(t) ? `(${empOf(t)})` : ""}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Month</label>
              <select className={field} value={form.month} onChange={(e) => setForm({ ...form, month: e.target.value })}>{MONTHS.map((m) => <option key={m} value={m}>{m}</option>)}</select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Year</label>
              <select className={field} value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value })}>{YEARS.map((y) => <option key={y} value={y}>{y}</option>)}</select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Basic Salary *</label>
              <input type="number" className={field} value={form.basic} onChange={(e) => setForm({ ...form, basic: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Allowances</label>
              <input type="number" className={field} value={form.allowances} onChange={(e) => setForm({ ...form, allowances: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Deductions</label>
              <input type="number" className={field} value={form.deductions} onChange={(e) => setForm({ ...form, deductions: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Status</label>
              <select className={field} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>{STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select>
            </div>
            <div className="col-span-2">
  <label className="mb-1 block font-medium text-navy">Absent deduction (auto)</label>
  <input type="number" min={0} className={field} value={absentDed} onChange={(e) => setAbsentDed(num(e.target.value))} />
  <p className="mt-1 text-xs text-muted">
    {form.teacherId ? `${absentDays} days absent × Rs. ${money(perDay)} = Rs. ${money(autoAbsent)}. ` : ""}
    Zaroorat ho to badal sakte hain.
  </p>
</div>
            <div className="col-span-2">
              <label className="mb-1 block font-medium text-navy">Advance deduction (auto)</label>
              <input type="number" min={0} className={field} value={advDed} onChange={(e) => setAdvDed(num(e.target.value))} />
              <p className="mt-1 text-xs text-muted">The deduction for the active advance is filled in automatically when you select a teacher. You can change it if needed.</p>
            </div>
            <div className="col-span-2 flex justify-between rounded-lg bg-sky-50 px-4 py-3">
              <span className="font-medium text-navy">Net Salary</span><b className="text-navy">Rs. {formNet.toLocaleString()}</b>
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setAdding(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-navy">Cancel</button>
            <button type="button" onClick={saveRecord} disabled={busy} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{busy ? "Saving..." : "Save Record"}</button>
          </div>
        </Modal>
      )}

      {/* Give Advance modal */}
      {showAdvance && (
        <Modal title="Give Advance" onClose={() => setShowAdvance(false)}>
          {advError && <div className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{advError}</div>}
          <div className="flex flex-col gap-3 text-sm">
            <div>
              <label className="mb-1 block font-medium text-navy">Teacher *</label>
              <select className={field} value={advForm.teacherId} onChange={(e) => setAdvForm({ ...advForm, teacherId: e.target.value })}>
                <option value="">Select teacher</option>
                {teachers.filter((t) => ownsCampus(t.campus)).map((t) => <option key={t.id} value={String(t.id)}>{nameOf(t)} {empOf(t) ? `(${empOf(t)})` : ""}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Advance Amount (PKR) *</label>
              <input type="number" className={field} value={advForm.amount} onChange={(e) => setAdvForm({ ...advForm, amount: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Recover in (months) *</label>
              <input type="number" min={1} className={field} value={advForm.months} onChange={(e) => setAdvForm({ ...advForm, months: e.target.value })} />
              {advPerMonth > 0 && <p className="mt-1 text-xs text-muted">Har mahine Rs. {advPerMonth.toLocaleString()} salary se katenge.</p>}
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Reason (optional)</label>
              <input className={field} value={advForm.reason} onChange={(e) => setAdvForm({ ...advForm, reason: e.target.value })} />
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setShowAdvance(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-navy">Cancel</button>
            <button type="button" onClick={saveAdvance} disabled={advBusy} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{advBusy ? "Saving..." : "Save Advance"}</button>
          </div>
        </Modal>
      )}



{editing && (
  <Modal title={`Edit: ${editing.teacher_name} (${editing.month} ${editing.year})`} onClose={() => setEditing(null)}>
    <div className="grid grid-cols-2 gap-3 text-sm">
      <div className="col-span-2 flex justify-between rounded-lg bg-slate-50 px-4 py-2">
        <span className="text-muted">Basic salary</span><b className="text-navy">Rs. {money(editing.basic_salary)}</b>
      </div>
      <div className="col-span-2 flex justify-between rounded-lg bg-slate-50 px-4 py-2">
        <span className="text-muted">Absent ({num(editing.absent_days)} din, auto)</span><b className="text-navy">Rs. {money(editing.absent_deduction)}</b>
      </div>
      <div>
        <label className="mb-1 block font-medium text-navy">Allowances</label>
        <input type="number" min={0} className={field} value={editForm.allowances} onChange={(e) => setEditForm({ ...editForm, allowances: e.target.value })} />
      </div>
      <div>
        <label className="mb-1 block font-medium text-navy">Deductions</label>
        <input type="number" min={0} className={field} value={editForm.deductions} onChange={(e) => setEditForm({ ...editForm, deductions: e.target.value })} />
      </div>
      <div className="col-span-2">
        <label className="mb-1 block font-medium text-navy">Advance deduction</label>
        <input type="number" min={0} className={field} value={editForm.advance} onChange={(e) => setEditForm({ ...editForm, advance: e.target.value })} />
      </div>
      <div className="col-span-2 flex justify-between rounded-lg bg-sky-50 px-4 py-3">
        <span className="font-medium text-navy">Net Salary</span>
        <b className="text-navy">Rs. {(num(editing.basic_salary) + num(editForm.allowances) - num(editForm.deductions) - num(editForm.advance) - num(editing.absent_deduction)).toLocaleString()}</b>
      </div>
    </div>
    <div className="mt-4 flex justify-end gap-2">
      <button type="button" onClick={() => setEditing(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-navy">Cancel</button>
      <button type="button" onClick={saveEdit} disabled={busy} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{busy ? "Saving..." : "Save"}</button>
    </div>
  </Modal>
)}

      {/* Salary slip modal */}
      {slip && (
        <>
          <style>{`
            @media print {
              body * { visibility: hidden !important; }
              #print-slip, #print-slip * { visibility: visible !important; }
              #print-slip { position: fixed; left: 0; top: 0; width: 100%; background: white; padding: 24px; }
            }
          `}</style>
          <Modal title="Salary Slip" onClose={() => setSlip(null)}>
            <div id="print-slip" className="text-sm text-navy">
              <div className="mb-3 border-b-2 border-navy pb-3 text-center">
                <h2 className="text-lg font-bold">Muslim Model High School Pattoki</h2>
                <p className="text-xs text-muted">{slip.campus}</p>
                <p className="mt-1 font-semibold">Salary Slip: {slip.month} {slip.year}</p>
              </div>
              <div className="mb-3 grid grid-cols-2 gap-x-6 gap-y-1 text-xs">
                <span>Slip No: <b>{slip.slip_no}</b></span>
                <span>Paid Date: <b>{slip.paid_date || "-"}</b></span>
                <span>Name: <b>{slip.teacher_name}</b></span>
                <span>Employee ID: <b>{slip.employee_id || "-"}</b></span>
                <span>Designation: <b>{slip.designation || "-"}</b></span>
                <span>Subject: <b>{slip.subject || "-"}</b></span>
                <span>Present: <b>{num(slip.present_days)} days</b></span>
                <span>Absent: <b>{num(slip.absent_days)} days</b></span>
              </div>
              <table className="w-full border border-slate-300 text-xs">
                <thead className="bg-slate-100">
                  <tr><th className="border border-slate-300 px-2 py-1.5 text-left">Earnings</th><th className="border border-slate-300 px-2 py-1.5 text-right">Rs.</th><th className="border border-slate-300 px-2 py-1.5 text-left">Deductions</th><th className="border border-slate-300 px-2 py-1.5 text-right">Rs.</th></tr>
                </thead>
                <tbody>
                  <tr><td className="border border-slate-300 px-2 py-1.5">Basic Salary</td><td className="border border-slate-300 px-2 py-1.5 text-right">{money(slip.basic_salary)}</td><td className="border border-slate-300 px-2 py-1.5">Absent</td><td className="border border-slate-300 px-2 py-1.5 text-right">{money(slip.absent_deduction)}</td></tr>
                  <tr><td className="border border-slate-300 px-2 py-1.5">Allowances</td><td className="border border-slate-300 px-2 py-1.5 text-right">{money(slip.allowances)}</td><td className="border border-slate-300 px-2 py-1.5">Advance</td><td className="border border-slate-300 px-2 py-1.5 text-right">{money(slip.advance_deduction)}</td></tr>
                  <tr><td className="border border-slate-300 px-2 py-1.5"></td><td className="border border-slate-300 px-2 py-1.5"></td><td className="border border-slate-300 px-2 py-1.5">Other Deductions</td><td className="border border-slate-300 px-2 py-1.5 text-right">{money(slip.deductions)}</td></tr>
                  <tr className="font-semibold">
                    <td className="border border-slate-300 px-2 py-1.5">Total Earnings</td><td className="border border-slate-300 px-2 py-1.5 text-right">{money(num(slip.basic_salary) + num(slip.allowances))}</td>
                    <td className="border border-slate-300 px-2 py-1.5">Total Deductions</td><td className="border border-slate-300 px-2 py-1.5 text-right">{money(num(slip.absent_deduction) + num(slip.advance_deduction) + num(slip.deductions))}</td>
                  </tr>
                </tbody>
              </table>
              <div className="mt-3 flex justify-between rounded bg-sky-50 px-4 py-3 text-base font-bold print:border print:border-slate-300">
                <span>Net Salary</span><span>Rs. {money(slip.net_salary)}</span>
              </div>
              <div className="mt-10 flex justify-between text-xs">
                <span className="border-t border-slate-400 pt-1">Teacher Signature</span>
                <span className="border-t border-slate-400 pt-1">Principal / Accountant</span>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2 print:hidden">
              <button type="button" onClick={() => setSlip(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-navy">Close</button>
              <button type="button" onClick={() => window.print()} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white">Print Slip</button>
            </div>
          </Modal>
        </>
      )}

      {/* Advance details modal */}
      {advTeacher && (
        <Modal title={`Advance details: ${advTeacher.teacher_name}`} onClose={() => setAdvTeacher(null)}>
          {(() => {
            const list = advances.filter((a) => String(a.teacher_id) === String(advTeacher.teacher_id_ref));
            if (list.length === 0) return <p className="text-sm text-muted">Is teacher ka koi advance nahi hai.</p>;
            const total = list.reduce((s, a) => s + num(a.amount), 0);
            const rec = list.reduce((s, a) => s + num(a.amount_recovered), 0);
            return (
              <div className="text-sm">
                <div className="mb-3 grid grid-cols-3 gap-2 rounded-lg bg-sky-50 p-3 text-center">
                  <div><small className="block text-muted">Total</small><b className="text-navy">{money(total)}</b></div>
                  <div><small className="block text-muted">Recovered</small><b className="text-navy">{money(rec)}</b></div>
                  <div><small className="block text-muted">Remaining</small><b className="text-navy">{money(total - rec)}</b></div>
                </div>
                {list.map((a) => (
                  <div key={a.id} className="flex justify-between border-b border-slate-100 py-2 last:border-0">
                    <span className="text-navy">{a.advance_date}: Rs. {money(a.amount)} ({a.recovery_months} months){a.reason ? `, ${a.reason}` : ""}</span>
                    <b className={a.status === "Cleared" ? "text-emerald-600" : "text-amber-600"}>{a.status}</b>
                  </div>
                ))}
              </div>
            );
          })()}
        </Modal>
      )}
    </main>
  );
}