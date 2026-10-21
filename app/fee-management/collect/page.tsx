"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import Link from "next/link";
import { Search, Building2, GraduationCap, ArrowLeft, Printer, CheckCircle2 } from "lucide-react";
import { campuses } from "@/components/campusData";
import { supabase } from "@/components/supabaseClient";
import { GRADES, normGrade } from "@/components/gradeData";
import { ensureFees } from "@/components/feeGenerator";
import { isSpecial, SPECIAL_DISCOUNT } from "@/components/feeRules";
import ChallanSheet, { challanNo, ChallanData } from "@/components/ChallanSheet";

const campusList = campuses.filter((c) => !/^\s*all\b/i.test(c.name));
const card = "rounded-xl bg-white p-4 shadow-sm";
const box = "flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy";
const input = "rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none";
const METHODS = ["Cash", "Bank Transfer", "EasyPaisa", "JazzCash", "Other"];
const FEE_COLS = "id,student_id,student_name,grade,roll_no,campus,fee_type,period,amount,paid_amount,status,method,due_date,paid_date,receipt_no,created_at";
const STUDENT_COLS = "id,name,father_name,father,grade,section,roll_no,roll_number,campus,class_name,status,registration_number";
const SHOW_LIMIT = 100;

function sameText(a: unknown, b: unknown) {
  return String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
}
function money(n: number) {
  return "Rs. " + Math.round(n).toLocaleString("en-US");
}
function toISO(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function fmtDate(s: unknown) {
  const v = String(s ?? "").slice(0, 10);
  const d = new Date(v + "T12:00:00");
  return !v || isNaN(d.getTime()) ? "-" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

const nameOf = (s: any) => String(s?.name ?? "Unnamed student");
const fatherOf = (s: any) => String(s?.father_name ?? s?.father ?? "");
const rollOf = (s: any) => String(s?.roll_number ?? s?.roll_no ?? "");
const amountOf = (r: any) => Number(r.amount || 0);
const paidOf = (r: any) => Number(r.paid_amount || 0);
const isPaid = (r: any) => String(r.status || "").toLowerCase() === "paid" || (amountOf(r) > 0 && paidOf(r) >= amountOf(r));
const pendingOf = (r: any) => (isPaid(r) ? 0 : Math.max(0, amountOf(r) - paidOf(r)));
const dateOf = (r: any) => String(r.due_date || r.created_at || "").slice(0, 10);

const isMonthly = (r: any) => /monthly|tuition/i.test(String(r.fee_type ?? ""));

// Admission is approved only when every Registration Fee and Annual Charges record is fully paid.
// "Examination Fee" is the old name of Annual Charges, so it is counted too.
const isApprovalFee = (r: any) => ["Registration Fee", "Annual Charges", "Examination Fee"].includes(r.fee_type);

// the 3 fees of a new admission: Registration Fee, Monthly Fee and Annual Charges
const isAdmissionFee = (r: any) => isMonthly(r) || isApprovalFee(r);
const isNewAdmissionStudent = (s: any) => String(s?.status || "").toLowerCase() === "new admission";

function monthLabel(r: any) {
  const ym = String(r.period || r.due_date || "").slice(0, 7);
  const d = new Date(ym + "-01T12:00:00");
  return isNaN(d.getTime()) ? "Monthly Fee" : d.toLocaleDateString("en-GB", { month: "short", year: "numeric" });
}
// name shown for a fee row
function feeLabel(r: any) {
  return isMonthly(r) ? `Monthly Fee - ${monthLabel(r)}` : String(r.fee_type || "Fee");
}
// Registration Fee first, then Monthly Fee, then Annual Charges
function typeRank(r: any) {
  if (/registration/i.test(String(r.fee_type ?? ""))) return 0;
  if (isMonthly(r)) return 1;
  return 2;
}

function statusLabel(r: any) {
  return isPaid(r) ? "Paid" : paidOf(r) > 0 ? "Partial" : "Pending";
}
function statusPill(s: string) {
  if (s === "Paid") return "bg-emerald-100 text-emerald-700";
  if (s === "Partial") return "bg-sky-100 text-sky-700";
  return "bg-amber-100 text-amber-700";
}

// overall status of a student: Paid = nothing pending, Partial = some money paid but some pending, Pending = nothing paid yet
function overall(paid: number, pending: number, n: number): "Paid" | "Partial" | "Pending" | null {
  if (!n) return null;
  if (pending <= 0) return "Paid";
  return paid > 0 ? "Partial" : "Pending";
}
function Pill({ status }: { status: string | null }) {
  if (!status) return <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[0.65rem] text-slate-500">No Fee</span>;
  return <span className={"shrink-0 rounded-md px-2 py-0.5 text-[0.65rem] font-medium " + statusPill(status)}>{status}</span>;
}

// per-student totals: the monthly fee alone, and all 3 admission fees together
interface Sum {
  paid: number;
  pending: number;
  n: number;
  aPaid: number;
  aPending: number;
  aN: number;
}
const emptySum = (): Sum => ({ paid: 0, pending: 0, n: 0, aPaid: 0, aPending: 0, aN: 0 });
function addRow(c: Sum, r: any) {
  if (isMonthly(r)) {
    c.paid += paidOf(r);
    c.pending += pendingOf(r);
    c.n += 1;
  }
  if (isAdmissionFee(r)) {
    c.aPaid += paidOf(r);
    c.aPending += pendingOf(r);
    c.aN += 1;
  }
}

export default function CollectFee() {
  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState("");

  const [term, setTerm] = useState("");
  const [fCampus, setFCampus] = useState("");
  const [fClass, setFClass] = useState("");

  const [student, setStudent] = useState<any | null>(null);
  const [fees, setFees] = useState<any[]>([]);
  const [feesLoading, setFeesLoading] = useState(false);
  const [method, setMethod] = useState("Cash");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [structFee, setStructFee] = useState<number | null>(null);
  const [done, setDone] = useState<{ total: number; approved: boolean } | null>(null);
  const [challan, setChallan] = useState<ChallanData | null>(null);
  // true for a New Admission student: all 3 fees are shown. It is set when the student is picked,
  // so the list does not change by itself after the admission gets approved.
  const [showAllFees, setShowAllFees] = useState(false);

  const [summary, setSummary] = useState<Record<string, Sum>>({});

  // load ALL students (the database returns at most 1000 rows per request, so read in pages)
  useEffect(() => {
    async function load() {
      const all: any[] = [];
      for (let p = 0; p < 30; p++) {
        const { data, error: err } = await supabase
          .from("students")
          .select(STUDENT_COLS)
          .order("name")
          .range(p * 1000, p * 1000 + 999);
        if (err) {
          setLoadErr(err.message);
          break;
        }
        all.push(...(data || []));
        if (!data || data.length < 1000) break;
      }
      setStudents(all);
      setLoading(false);
    }
    load();
  }, []);

  // light summary of every student's fees, used for the Paid / Partial / Pending tag in the list
  useEffect(() => {
    async function loadSummary() {
      const m: Record<string, Sum> = {};
      for (let p = 0; p < 50; p++) {
        const { data, error: err } = await supabase
          .from("student_fees")
          .select("student_id,student_name,fee_type,amount,paid_amount,status")
          .range(p * 1000, p * 1000 + 999);
        if (err) break;
        (data || []).filter(isAdmissionFee).forEach((r: any) => {
          const k = r.student_id ? String(r.student_id) : "n:" + String(r.student_name ?? "").trim().toLowerCase();
          addRow(m[k] || (m[k] = emptySum()), r);
        });
        if (!data || data.length < 1000) break;
      }
      setSummary(m);
    }
    loadSummary();
  }, []);
  const statusOfStudent = (s: any) => {
    const c = summary[String(s.id)] ?? summary["n:" + nameOf(s).trim().toLowerCase()];
    if (!c) return null;
    // a New Admission student is judged by all 3 fees, everyone else by the monthly fee
    return isNewAdmissionStudent(s) ? overall(c.aPaid, c.aPending, c.aN) : overall(c.paid, c.pending, c.n);
  };

  // after a fee is collected the challan opens in the print window by itself
  useEffect(() => {
    if (!challan) return;
    const t = setTimeout(() => window.print(), 400);
    return () => clearTimeout(t);
  }, [challan]);

  const q = term.trim().toLowerCase();
  const filtered = students.filter(
    (s) =>
      (!q || [nameOf(s), fatherOf(s), rollOf(s), String(s.registration_number ?? "")].some((v) => v.toLowerCase().includes(q))) &&
      (!fCampus || sameText(s.campus, fCampus)) &&
      (!fClass || s.grade === fClass)
  );

  async function loadFees(s: any) {
    setFeesLoading(true);
    const [a, b] = await Promise.all([
      supabase.from("student_fees").select(FEE_COLS).eq("student_id", s.id),
      // fee rows that were typed in by hand and have no student_id are matched by name
      supabase.from("student_fees").select(FEE_COLS).is("student_id", null).eq("student_name", nameOf(s)),
    ]);
    if (a.error) setError(a.error.message);
    const rows = [...(a.data || []), ...(b.data || [])].sort((x: any, y: any) => (dateOf(x) < dateOf(y) ? -1 : 1));
    setFees(rows);
    const sum = emptySum();
    rows.forEach((r: any) => addRow(sum, r));
    setSummary((prev) => ({ ...prev, [String(s.id)]: sum }));
    setFeesLoading(false);
    return rows;
  }

  async function loadStructure(s: any) {
    const { data } = await supabase.from("fee_structure").select("monthly_fee").eq("grade", normGrade(s.grade)).maybeSingle();
    setStructFee(data ? Number(data.monthly_fee) || 0 : null);
  }

  async function pick(s: any) {
    setStudent(s);
    setError("");
    setDone(null);
    setChallan(null);
    setStructFee(null);
    setShowAllFees(isNewAdmissionStudent(s));
    await ensureFees(s);
    await Promise.all([loadFees(s), loadStructure(s)]);
  }

  // New Admission student: all 3 fees. Any other student: only the Monthly Fee.
  const shown = fees
    .filter((r) => (showAllFees ? isAdmissionFee(r) : isMonthly(r)))
    .sort((x, y) => typeRank(x) - typeRank(y) || (dateOf(x) < dateOf(y) ? -1 : 1));
  const unpaid = shown.filter((r) => pendingOf(r) > 0);
  const payTotal = unpaid.reduce((t, r) => t + pendingOf(r), 0);
  const totalPending = payTotal;
  const totalPaid = shown.reduce((t, r) => t + paidOf(r), 0);
  const corePaid = totalPaid;
  const corePending = totalPending;
  const coreFees = shown;

  // The admission is approved only when ALL Registration Fee and Annual Charges records are fully paid.
  // Then the "New Admission" student becomes Active and the application becomes Approved.
  async function approveAdmission(s: any, rows: any[]): Promise<boolean> {
    if (String(s.status || "").toLowerCase() !== "new admission") return false;

    const required = rows.filter(isApprovalFee);
    if (required.length === 0 || !required.every(isPaid)) return false;

    const { error: studentErr } = await supabase.from("students").update({ status: "Active" }).eq("id", s.id);
    if (studentErr) {
      setError("Payment saved, but the student could not be activated: " + studentErr.message);
      return false;
    }
    if (s.registration_number) {
      const { error: appErr } = await supabase
        .from("applications")
        .update({ status: "Approved" })
        .eq("registration_number", s.registration_number)
        .eq("status", "Pending");
      if (appErr) setError("Payment saved and student activated, but the application could not be approved: " + appErr.message);
    }
    const updated = { ...s, status: "Active" };
    setStudent(updated);
    setStudents((prev) => prev.map((x) => (x.id === s.id ? updated : x)));
    return true;
  }

  async function collect() {
    setError("");
    if (!student) return;
    if (unpaid.length === 0) return setError(showAllFees ? "This student has no pending fees." : "This student has no pending monthly fee.");
    setBusy(true);
    const no = "FT-" + Date.now().toString().slice(-7);
    const today = toISO(new Date());
    const rowsToPay = unpaid.map((r) => ({ row: r, amount: pendingOf(r) }));
    const total = rowsToPay.reduce((t, x) => t + x.amount, 0);

    const results = await Promise.all(
      rowsToPay.map((x) =>
        supabase
          .from("student_fees")
          .update({ paid_amount: amountOf(x.row), status: "Paid", method, paid_date: today, receipt_no: no })
          .eq("id", x.row.id)
          .select("id")
      )
    );
    const failed = results.find((x) => x.error);
    if (failed?.error) {
      setBusy(false);
      return setError("Could not save: " + failed.error.message);
    }
    const saved = results.filter((x) => (x.data || []).length > 0).length;
    if (saved < rowsToPay.length) {
      setBusy(false);
      setError(`Only ${saved} of ${rowsToPay.length} fees were saved. The database did not allow the rest (check the update policy on student_fees).`);
      await loadFees(student);
      return;
    }

    // read the fees again, then check if the admission can be approved
    const freshRows = await loadFees(student);

    // write the payment into the Ledger as Income
    const { error: ledgerErr } = await supabase.from("ledger_entries").insert({
      entry_date: today,
      campus: student.campus,
      description: `${showAllFees ? "Admission Fees" : "Monthly Fee"} Received - ${nameOf(student)} (${student.grade || "-"})`,
      type: "Income",
      category: "Fee Income",
      amount: total,
      created_by: "Fee Collection",
      source_ref: no,
    });
    if (ledgerErr) setError("Fee was collected, but it could not be recorded in the ledger: " + ledgerErr.message);

    const approved = await approveAdmission(student, freshRows);

    // the challan of the fee that was just collected (2 copies are printed)
    const { data: full } = await supabase.from("students").select("*").eq("id", student.id).maybeSingle();
    const st = full || student;
    const category = String(st.special_category ?? "");
    const campus = String(st.campus ?? "");
    setChallan({
      no: challanNo(String(student.id)),
      studentName: nameOf(st),
      registrationNo: String(st.registration_number ?? ""),
      rollNo: rollOf(st),
      className: normGrade(st.grade),
      fatherName: fatherOf(st),
      campusLabel: campus ? (/campus/i.test(campus) ? campus : campus + " Campus") : "",
      dueDate: String(rowsToPay[0].row.due_date || today).slice(0, 10),
      heads: rowsToPay.map((x) => ({ name: feeLabel(x.row), amount: x.amount })),
      total,
      special: isSpecial(category) ? { category, concession: Number(st.concession) || SPECIAL_DISCOUNT } : null,
    });
    setDone({ total, approved });
    setBusy(false);
  }

  return (
    <main className="flex flex-col gap-3 p-5">
      <section className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-navy">Collect Fee</h1>
          <p className="text-sm text-brand">Select a student, then record the fee payment.</p>
        </div>
        <Link href="/fee-management" className={box + " shadow-sm hover:bg-blue-50"}>
          <ArrowLeft className="size-4 text-brand" /> Back to Fee Management
        </Link>
      </section>

      <section className="grid grid-cols-[380px_1fr] items-start gap-3">
        {/* Students list */}
        <div className={card}>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-base font-semibold text-navy">Students</h3>
            <span className="text-xs text-muted">{loading ? "Loading..." : `${filtered.length} of ${students.length}`}</span>
          </div>
          <div className={box + " mb-2"}>
            <Search className="size-4 text-brand" />
            <input
              className="w-full bg-transparent text-xs outline-none"
              placeholder="Search by name, father, roll no or registration no..."
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
          </div>
          <div className="mb-3 grid grid-cols-2 gap-2">
            <div className={box}>
              <Building2 className="size-4 shrink-0 text-brand" />
              <select className="w-full bg-transparent text-xs outline-none" value={fCampus} onChange={(e) => setFCampus(e.target.value)}>
                <option value="">All Campuses</option>
                {campusList.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
              </select>
            </div>
            <div className={box}>
              <GraduationCap className="size-4 shrink-0 text-brand" />
              <select className="w-full bg-transparent text-xs outline-none" value={fClass} onChange={(e) => setFClass(e.target.value)}>
                <option value="">All Classes</option>
                {GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
          </div>
          {loadErr && <div className="mb-2 text-xs text-red-600">Could not load students: {loadErr}</div>}
          <div className="max-h-[62vh] overflow-y-auto rounded-lg border border-slate-200">
            {!loading && filtered.length === 0 && <div className="p-4 text-center text-xs text-muted">No students found.</div>}
            {filtered.slice(0, SHOW_LIMIT).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => pick(s)}
                className={"block w-full border-b border-slate-100 px-3 py-2 text-left text-xs hover:bg-blue-50 " + (student && String(student.id) === String(s.id) ? "bg-blue-50" : "")}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="font-medium text-navy">{nameOf(s)}</span>
                  <Pill status={statusOfStudent(s)} />
                </span>
                <span className="text-muted">
                  {s.grade || "Class -"}
                  {s.section ? " - " + s.section : ""}
                  {s.registration_number ? " | Reg " + s.registration_number : ""}
                  {rollOf(s) ? " | Roll " + rollOf(s) : ""}
                  {s.campus ? " | " + s.campus : ""}
                </span>
              </button>
            ))}
            {filtered.length > SHOW_LIMIT && <div className="p-2 text-center text-[0.7rem] text-muted">Showing the first {SHOW_LIMIT}. Type a name or choose a class to narrow the list.</div>}
          </div>
        </div>

        {/* Fee panel */}
        <div className="flex flex-col gap-3">
          {!student ? (
            <div className="rounded-xl bg-white p-12 text-center text-sm text-muted shadow-sm">
              {loading ? "Loading students..." : "Choose a student from the list to collect a fee."}
            </div>
          ) : (
            <>
              <div className={card + " flex flex-wrap items-center justify-between gap-3"}>
                <div>
                  <h2 className="flex items-center gap-2 text-xl font-bold text-navy">
                    {nameOf(student)}
                    {!feesLoading && <Pill status={overall(corePaid, corePending, coreFees.length)} />}
                  </h2>
                  <p className="text-xs text-muted">
                    {student.grade || "Class -"}
                    {student.section ? " - Section " + student.section : ""} | Roll No: {rollOf(student) || "-"} | {student.campus || "No campus"}
                    {student.registration_number ? " | Reg No: " + student.registration_number : ""}
                    {fatherOf(student) ? " | Father: " + fatherOf(student) : ""}
                  </p>
                </div>
                <div className="flex gap-4 text-xs">
                  <div><span className="block text-muted">Paid</span><b className="text-base text-emerald-600">{money(totalPaid)}</b></div>
                  <div><span className="block text-muted">Pending</span><b className="text-base text-red-500">{money(totalPending)}</b></div>
                </div>
              </div>

              <div className={card}>
                <h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-navy">
                  {showAllFees ? "Admission Fees" : "Monthly Fee"}
                  {showAllFees && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[0.65rem] font-medium text-violet-700">New Admission</span>}
                </h3>

                {feesLoading ? (
                  <div className="p-6 text-center text-xs text-muted">Loading fee...</div>
                ) : (
                  <>
                    <div className="mb-3 grid grid-cols-2 gap-3 rounded-lg bg-sky-50 p-3 text-xs">
                      <div>
                        <span className="block text-muted">Class</span>
                        <b className="text-sm text-navy">{normGrade(student.grade) || "-"}</b>
                      </div>
                      <div>
                        <span className="block text-muted">Monthly Fee (Fee Structure)</span>
                        <b className="text-sm text-navy">{structFee === null ? "Not set" : money(structFee)}</b>
                      </div>
                    </div>

                    {shown.length === 0 ? (
                      <div className="p-6 text-center text-xs text-muted">
                        {showAllFees
                          ? "No fee records found for this new admission student."
                          : structFee === null || structFee === 0
                          ? `Monthly Fee of ${normGrade(student.grade) || "this class"} is not set. Set it in Fee Management > Fee Structure.`
                          : "No monthly fee record for this student."}
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="bg-blue-50 text-brand">
                              {["Fee", "Due Date", "Amount", "Paid", "Pending", "Status"].map((h) => <th key={h} className="px-2 py-1.5 font-normal">{h}</th>)}
                            </tr>
                          </thead>
                          <tbody>
                            {shown.map((r) => (
                              <tr key={r.id} className="border-b border-slate-100">
                                <td className="px-2 py-2">{feeLabel(r)}</td>
                                <td className="px-2 py-2">{fmtDate(r.due_date)}</td>
                                <td className="px-2 py-2">{money(amountOf(r))}</td>
                                <td className="px-2 py-2">{money(paidOf(r))}</td>
                                <td className="px-2 py-2">{money(pendingOf(r))}</td>
                                <td className="px-2 py-2"><span className={"rounded-md px-2 py-0.5 " + statusPill(statusLabel(r))}>{statusLabel(r)}</span></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                )}
              </div>

              {!feesLoading && unpaid.length > 0 && (
                <div className={card + " flex flex-wrap items-end justify-between gap-4"}>
                  <div className="flex flex-wrap items-end gap-4">
                    <label className="flex flex-col gap-1 text-xs text-navy">Payment Method
                      <select className={input + " min-w-40 py-2"} value={method} onChange={(e) => setMethod(e.target.value)}>
                        {METHODS.map((m) => <option key={m}>{m}</option>)}
                      </select>
                    </label>
                    <div className="text-xs"><span className="block text-muted">Amount to collect</span><b className="text-xl text-navy">{money(payTotal)}</b></div>
                  </div>
                  <button type="button" disabled={busy} onClick={collect} className="rounded-lg bg-brand px-8 py-3 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50">
                    {busy ? "Saving..." : "Collect Fee"}
                  </button>
                </div>
              )}

              {done && challan && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
                    <span className="flex flex-wrap items-center gap-2">
                      <CheckCircle2 className="size-5" /> Fee of <b>{money(done.total)}</b> collected. The challan (2 copies) is ready to print.
                      {done.approved && <span>Admission approved and student is now Active.</span>}
                    </span>
                    <button type="button" onClick={() => window.print()} className="flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:opacity-90">
                      <Printer className="size-4" /> Print Challan
                    </button>
                  </div>
                  <ChallanSheet data={challan} copies={2} />
                </>
              )}

              {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}
            </>
          )}
        </div>
      </section>
    </main>
  );
}