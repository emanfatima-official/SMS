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
import { useProfile } from "@/components/profileContext";
import { buildCollectionRecord, needsTransactionId, transactionIdError } from "@/components/feeCollection";
import { splitPayment, statusAfter } from "@/components/feePayment";
import type { VoucherData } from "@/components/FeeVoucher";
import ChallanSheet, { ChallanData } from "@/components/ChallanSheet";
import { reserveChallanNumbers } from "@/components/challanNumbers";
import { summarizePayment } from "@/components/feeVoucherData";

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

// the month of a fee record, like "2026-12"
const monthKey = (r: any) => String(r.period || r.due_date || "").slice(0, 7);
// "Dec 2026" from "2026-12"
function ymText(ym: string) {
  const d = new Date(ym + "-01T12:00:00");
  return isNaN(d.getTime()) ? ym : d.toLocaleDateString("en-GB", { month: "short", year: "numeric" });
}

// the monthly fee saved on the student record (column "Monthly Fee" / monthly_fee / MonthlyFee ...)
const STUDENT_FEE_NAMES = ["monthlyfee", "monthlyfees", "tuitionfee", "feeamount", "fee", "fees"];
function studentFeeOf(s: any): number {
  if (!s) return 0;
  for (const name of STUDENT_FEE_NAMES) {
    for (const k of Object.keys(s)) {
      if (k.toLowerCase().replace(/[^a-z0-9]/g, "") === name) {
        const v = Number(s[k]);
        if (Number.isFinite(v) && v > 0) return v;
      }
    }
  }
  return 0;
}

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
  // who is logged in: every user can collect the fee of a student of ANY campus.
  // New fee records are created automatically only for the user's own campus (the admin: every campus).
  const { profile, isAdmin, campus: myCampus, can, canEditCampus } = useProfile();

  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState("");

  const [term, setTerm] = useState("");
  // null = nothing picked yet, so the default is used (admin: All Campuses, campus user: own campus)
  const [fCampus, setFCampus] = useState<string | null>(null);
  const campusFilter = fCampus ?? (isAdmin ? "" : myCampus);
  const [fClass, setFClass] = useState("");

  const [student, setStudent] = useState<any | null>(null);
  const [fees, setFees] = useState<any[]>([]);
  const [feesLoading, setFeesLoading] = useState(false);
  const [method, setMethod] = useState("Cash");
  const [txnId, setTxnId] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [amountText, setAmountText] = useState("");
  // the date the fee is received (default: today). It is saved in the database and printed on the challan.
  const [payDate, setPayDate] = useState(toISO(new Date()));
  // pending fees that the user UNTICKED (all pending fees are ticked by default)
  const [skipIds, setSkipIds] = useState<string[]>([]);
  const toggleSkip = (id: string) => setSkipIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const [error, setError] = useState("");
  const [structFee, setStructFee] = useState<number | null>(null);
  // the monthly fee saved on the picked student, and the advance months chosen in this screen
  const [studentFee, setStudentFee] = useState(0);
  const [extraMonths, setExtraMonths] = useState<string[]>([]);
  // "Add another month": month and year are chosen from two dropdowns
  const [addYear, setAddYear] = useState(String(new Date().getFullYear()));
  const [addMon, setAddMon] = useState("");
  const addYm = addMon ? `${addYear}-${addMon}` : "";
  const thisYear = new Date().getFullYear();
  const yearOptions = Array.from({ length: 7 }, (_, i) => String(thisYear - 1 + i));
  const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const [done, setDone] = useState<{ total: number; approved: boolean; remaining: number } | null>(null);
  // "challan" marks that a fee was just collected; "sheet" is the design that is shown (preview) and printed after Collect Fee
  const [challan, setChallan] = useState<VoucherData | null>(null);
  const [sheet, setSheet] = useState<ChallanData | null>(null);
  // true for a New Admission student: all 3 fees are shown. It is set when the student is picked,
  // so the list does not change by itself after the admission gets approved.
  const [showAllFees, setShowAllFees] = useState(false);

  const [summary, setSummary] = useState<Record<string, Sum>>({});

  // fee records are created automatically only for the user's own campus (the admin: every campus)
  const ownsStudent = (s: any) => isAdmin || sameText(s?.campus, myCampus);
  // the picked student belongs to another campus
  const otherCampus = !!student && !ownsStudent(student);
  // the owner decides in Settings > Roles & Permissions: may this user collect fees, and in which campuses
  const canCollect = !!student && canEditCampus("fees.collect", student.campus);
  const viewOnly = !can("fees.collect", "edit");

  // load ALL students of ALL campuses (the database returns at most 1000 rows per request, so read in pages)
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

  // the challan is NOT printed automatically: the user checks the preview and presses "Print Challan"

  const q = term.trim().toLowerCase();
  const filtered = students.filter(
    (s) =>
      (!q || [nameOf(s), fatherOf(s), rollOf(s), String(s.registration_number ?? "")].some((v) => v.toLowerCase().includes(q))) &&
      (!campusFilter || sameText(s.campus, campusFilter)) &&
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

  // the monthly fee that was saved on the student record
  async function loadStudentFee(s: any) {
    const { data } = await supabase.from("students").select("*").eq("id", s.id).maybeSingle();
    const fee = studentFeeOf(data);
    setStudentFee(fee);
    return { fee, special: isSpecial(String(data?.special_category ?? "")) };
  }

  // unpaid monthly fee records (nothing paid yet) are corrected to the fee saved on the student record
  async function syncMonthlyAmounts(s: any, rows: any[], fee: number) {
    const wrong = rows.filter((r) => isMonthly(r) && !isPaid(r) && paidOf(r) === 0 && amountOf(r) !== fee);
    if (wrong.length === 0) return;
    const { error: upErr } = await supabase
      .from("student_fees")
      .update({ amount: fee })
      .in("id", wrong.map((r) => r.id));
    if (upErr) {
      setError("Could not correct the monthly fee amount: " + upErr.message);
      return;
    }
    await loadFees(s);
  }

  async function pick(s: any) {
    setStudent(s);
    setError("");
    setDone(null);
    setChallan(null);
    setSheet(null);
    setStructFee(null);
    setStudentFee(0);
    setExtraMonths([]);
    setSkipIds([]);
    setPayDate(toISO(new Date()));
    setAddMon("");
    setTxnId("");
    setShowAllFees(isNewAdmissionStudent(s));
    // new fee records are created only for the user's own campus (another campus can only be collected)
        if (ownsStudent(s)) await ensureFees(s);
    const [rows, , sf] = await Promise.all([loadFees(s), loadStructure(s), loadStudentFee(s)]);
    // special category students are skipped: their concession is already adjusted in their fee records
    if (sf.fee > 0 && !sf.special && canEditCampus("fees.collect", s.campus)) {
      await syncMonthlyAmounts(s, rows, sf.fee);
    }
  }
  // the fee of one month: the student's own monthly fee, or the Fee Structure if the student has none
  const monthFee = studentFee > 0 ? studentFee : structFee || 0;

  // advance months (not saved yet): they get a real record only when the fee is collected
  const existingMonths = new Set(fees.filter(isMonthly).map(monthKey));
  const virtualRows = extraMonths
    .filter((ym) => !existingMonths.has(ym))
    .map((ym) => ({
      id: "new-" + ym,
      virtual: true,
      fee_type: "Monthly Fee",
      period: ym,
      due_date: ym + "-10",
      amount: monthFee,
      paid_amount: 0,
      status: "Pending",
    }));

  function addMonth() {
    setError("");
    if (!/^\d{4}-\d{2}$/.test(addYm)) return setError("Please choose a month first.");
    if (monthFee <= 0) return setError("The monthly fee of this student is not set, so a month cannot be added.");
    const exists = fees.find((r) => isMonthly(r) && monthKey(r) === addYm);
    if (exists) return setError(`The fee of ${ymText(addYm)} already exists (${statusLabel(exists)}).`);
    if (extraMonths.includes(addYm)) return setError(`${ymText(addYm)} is already added.`);
    setExtraMonths((p) => [...p, addYm].sort());
    setAddMon("");
  }

  // New Admission student: all 3 fees. Any other student: only the Monthly Fee.
  const shown = [...fees, ...virtualRows]
    .filter((r) => (showAllFees ? isAdmissionFee(r) : isMonthly(r)))
    .sort((x, y) => typeRank(x) - typeRank(y) || (dateOf(x) < dateOf(y) ? -1 : 1));
  const allUnpaid = shown.filter((r) => pendingOf(r) > 0);
  // only the ticked fees are collected
  const unpaid = allUnpaid.filter((r) => !skipIds.includes(String(r.id)));
  const payTotal = unpaid.reduce((t, r) => t + pendingOf(r), 0);
  const totalPending = allUnpaid.reduce((t, r) => t + pendingOf(r), 0);
  const totalPaid = shown.reduce((t, r) => t + paidOf(r), 0);
  const corePaid = totalPaid;
  const corePending = totalPending;
  const coreFees = shown;
  // what the popup shows for the amount typed (full or part payment)
  const preview = splitPayment(unpaid.map(pendingOf), amountText.trim() === "" ? NaN : Number(amountText));

  async function collect() {
    setError("");
    if (!student) return;
    if (!canCollect) return setError("You do not have permission to collect the fee of this student.");
    const txnErr = transactionIdError(method, txnId);
    if (txnErr) return setError(txnErr);
    if (unpaid.length === 0) return setError(showAllFees ? "This student has no pending fees." : "This student has no pending monthly fee.");
    const split = splitPayment(unpaid.map(pendingOf), amountText.trim() === "" ? NaN : Number(amountText));
    if (!split.ok) return setError(split.error);
    setBusy(true);
    setDone(null);
    setChallan(null);
    setSheet(null);
    const no = "FT-" + Date.now().toString().slice(-7);
    // the date chosen in "Payment Date" (default: today)
    const today = /^\d{4}-\d{2}-\d{2}$/.test(payDate) ? payDate : toISO(new Date());
    // only the fees that get money in this payment, with the part each one gets
    let rowsToPay: { row: any; amount: number }[] = unpaid.map((r, i) => ({ row: r, amount: split.pays[i] })).filter((x) => x.amount > 0);

    // the advance months that really get money now are saved as real fee records first
    const createdByMonth = new Map<string, any>();
    const newOnes = rowsToPay.filter((x) => x.row.virtual);
    if (newOnes.length > 0) {
      const { data: created, error: insErr } = await supabase
        .from("student_fees")
        .insert(
          newOnes.map((x) => ({
            student_id: student.id,
            student_name: nameOf(student),
            grade: student.grade ?? null,
            roll_no: rollOf(student) || null,
            campus: student.campus ?? null,
            fee_type: "Monthly Fee",
            period: x.row.period,
            amount: amountOf(x.row),
            paid_amount: 0,
            status: "Pending",
            due_date: x.row.due_date,
          }))
        )
        .select(FEE_COLS);
      if (insErr || !created) {
        setBusy(false);
        return setError("Could not create the fee of the new month: " + (insErr?.message || "unknown error"));
      }
      created.forEach((c: any) => createdByMonth.set(monthKey(c), c));
      rowsToPay = rowsToPay.map((x) => (x.row.virtual ? { row: createdByMonth.get(monthKey(x.row)) ?? x.row, amount: x.amount } : x));
      setExtraMonths((prev) => prev.filter((ym) => !createdByMonth.has(ym)));
    }
    const realOf = (r: any) => (r.virtual ? createdByMonth.get(monthKey(r)) ?? r : r);
    const total = rowsToPay.reduce((t, x) => t + x.amount, 0);

    // The database function saves the payment and writes the income into the ledger of the student's campus.
    // It works for a student of any campus.
    const { data: res, error: rpcErr } = await supabase.rpc("collect_student_fees_split", {
      p_fee_ids: rowsToPay.map((x) => String(x.row.id)),
      p_pays: rowsToPay.map((x) => x.amount),
      p_statuses: rowsToPay.map((x) => String(statusAfter(amountOf(x.row), paidOf(x.row) + x.amount))),
      p_method: method,
      p_receipt_no: no,
      p_paid_date: today,
      p_description: `${showAllFees ? "Admission Fees" : "Monthly Fee"} Received - ${nameOf(student)} (${student.grade || "-"})${split.partial ? " - part payment" : ""}`,
    });
    if (rpcErr) {
      setBusy(false);
      await loadFees(student);
      return setError("Could not save: " + rpcErr.message);
    }
    const saved = Number((res as any)?.saved ?? 0);
    if (saved < rowsToPay.length) {
      setBusy(false);
      setError(`Only ${saved} of ${rowsToPay.length} fees were saved. Please open the student again and check the fees.`);
      await loadFees(student);
      return;
    }

    // read the fees again
    await loadFees(student);

    // record who took the fee and at which campus (shown, read-only, in Fee Management)
    if (profile) {
      const { error: collectErr } = await supabase.from("fee_collections").insert(
        buildCollectionRecord({
          receiptNo: no,
          student,
          profile,
          heads: rowsToPay.map((x) => ({ name: feeLabel(x.row), amount: x.amount })),
          total,
          method,
          paidDate: today,
          transactionId: txnId,
        })
      );
      if (collectErr) setError("Fee was collected, but the collection record could not be saved: " + collectErr.message);
    }

    // The admission is approved only when ALL Registration Fee and Annual Charges records are fully paid.
    // Then the "New Admission" student becomes Active and the application becomes Approved.
    let approved = false;
    if (isNewAdmissionStudent(student)) {
      const { data: ok, error: apErr } = await supabase.rpc("approve_admission_if_paid", { p_student_id: String(student.id) });
      if (apErr) setError("Payment saved, but the admission could not be approved: " + apErr.message);
      else if (ok === true) {
        approved = true;
        const updated = { ...student, status: "Active" };
        setStudent(updated);
        setStudents((prev) => prev.map((x) => (x.id === student.id ? updated : x)));
      }
    }

    // the challan of the fee that was just collected
    const { data: full } = await supabase.from("students").select("*").eq("id", student.id).maybeSingle();
    const st = full || student;
    const category = String(st.special_category ?? "");
    // the numbers of the voucher: the month paid, what was received, and what is still pending
    const sum = summarizePayment(
      unpaid.map((r, i) => ({ row: realOf(r), monthly: isMonthly(r), pending: pendingOf(r), pay: split.pays[i] })),
      today.slice(0, 7)
    );
    // the voucher number comes from the database counter, so it is in sequence and never repeats
    let voucherNo = "-";
    try {
      voucherNo = (await reserveChallanNumbers(1))[0];
    } catch (e) {
      setError("Fee was collected, but the voucher number could not be created: " + (e instanceof Error ? e.message : String(e)));
    }
    setChallan({
      no: voucherNo,
      registrationno: String(st.registration_number ?? student.registration_number ?? ""),
      campus: String(st.campus ?? ""),
      rollNo: rollOf(st),
      studentName: nameOf(st),
      fatherName: fatherOf(st),
      className: normGrade(st.grade),
      section: String(st.section ?? ""),
      dueDate: String(rowsToPay[0].row.due_date || today).slice(0, 10),
      feeMonth: sum.feeMonth,
      feeMonthName: sum.feeMonthName,
      tuitionFee: sum.tuitionFee,
      pendingMonthNames: sum.pendingMonthNames,
      feeLabel: "Fee Received",
      dueAmount: sum.dueAmount,
      arrears: 0,
      total,
      totalLabel: split.remaining > 0 ? "Amount Received:" : "Total Amount:",
      otherHeads: rowsToPay.filter((x) => !isMonthly(x.row)).map((x) => ({ name: feeLabel(x.row), amount: x.amount })),
      special: isSpecial(category) ? { category, concession: Number(st.concession) || SPECIAL_DISCOUNT } : null,
    });
    // the design that is shown and printed in Collect Fee (School Copy + Student Copy, no Roll No)
    setSheet({
      no: voucherNo,
      studentName: nameOf(st),
      registrationNo: String(st.registration_number ?? student.registration_number ?? ""),
      rollNo: "",
      className: normGrade(st.grade),
      fatherName: fatherOf(st),
            section: String(st.section ?? student.section ?? ""),
      campusLabel: String(st.campus ?? ""),
      dueDate: String(rowsToPay[0].row.due_date || today).slice(0, 10),
      heads: rowsToPay.map((x) => ({ name: feeLabel(x.row), amount: x.amount })),
      total,
      special: isSpecial(category) ? { category, concession: Number(st.concession) || SPECIAL_DISCOUNT } : null,
      balance: split.remaining > 0 ? split.remaining : undefined,
      paidDate: today,
    });
    setDone({ total, approved, remaining: split.remaining });
    setSkipIds([]);
    setConfirmOpen(false);
    setTxnId("");
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-3 p-5">
      {/* print only the challan (School Copy + Student Copy), not the rest of the page.
          If the 2 copies look cramped, change "landscape" to "portrait". */}
      <style>{`
        @page { size: A4 landscape; margin: 6mm; }
        @media print {
          body * { visibility: hidden !important; }
          #collect-sheet, #collect-sheet * { visibility: visible !important; }
          #collect-sheet { position: absolute; left: 0; top: 0; width: 100%; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>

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
                            placeholder="Search by name, father or registration no..."
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
          </div>
          <div className="mb-3 grid grid-cols-2 gap-2">
            <div className={box}>
              <Building2 className="size-4 shrink-0 text-brand" />
              {/* every user gets the dropdown; a campus user starts on their own campus */}
              <select className="w-full bg-transparent text-xs outline-none" value={campusFilter} onChange={(e) => setFCampus(e.target.value)}>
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
                    Father: {fatherOf(student) || "-"}
                    {student.registration_number ? " | Reg No: " + student.registration_number : ""}
                    {" | "}
                    {student.grade || "Class -"}
                    {student.section ? " - Section " + student.section : ""} | {student.campus || "No campus"}
                  </p>
                </div>
                <div className="flex gap-4 text-xs">
                  <div><span className="block text-muted">Paid</span><b className="text-base text-emerald-600">{money(totalPaid)}</b></div>
                  <div>
  <span className="block text-muted">Pending</span>
  <b className="text-base text-red-500">{money(totalPending)}</b>
  {allUnpaid.filter(isMonthly).length > 0 && (
    <span className="block text-[0.7rem] text-red-500">
      {allUnpaid.filter(isMonthly).length} {allUnpaid.filter(isMonthly).length === 1 ? "month" : "months"} pending
    </span>
  )}
</div>
                </div>
              </div>

              {/* a student of another campus: the fee can be collected, the income goes to that campus */}
              {otherCampus && canCollect && (
                <div className="flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-800">
                  <Building2 className="size-4 shrink-0" />
                  <span>
                    This student belongs to <b>{student.campus || "another campus"}</b>. You can collect the fee, and the income is recorded in the ledger of that campus.
                  </span>
                </div>
              )}
              {!canCollect && (
                <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                  <Building2 className="size-4 shrink-0" />
                  <span>
                    {viewOnly ? (
                      "You can only view the fees. You do not have permission to collect them."
                    ) : (
                      <>This student belongs to <b>{student.campus || "another campus"}</b>. You can collect the fees of your own campus only.</>
                    )}
                  </span>
                </div>
              )}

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
                        <span className="block text-muted">Monthly Fee{studentFee > 0 ? "" : " (Fee Structure)"}</span>
                        <b className="text-sm text-navy">{monthFee > 0 ? money(monthFee) : "Not set"}</b>
                      </div>
                    </div>

                    {shown.length === 0 ? (
                      <div className="p-6 text-center text-xs text-muted">
                        {otherCampus
                          ? "No fee record for this student yet. The fee records of another campus are created by that campus."
                          : showAllFees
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
                              {["", "Fee", "Due Date", "Amount", "Paid", "Pending", "Status"].map((h) => <th key={h || "tick"} className="px-2 py-1.5 font-normal">{h}</th>)}
                            </tr>
                          </thead>
                          <tbody>
                            {shown.map((r) => (
                              <tr key={r.id} className="border-b border-slate-100">
                                <td className="px-2 py-2">
                                  {canCollect && pendingOf(r) > 0 ? (
                                    <input
                                      type="checkbox"
                                      className="size-4 cursor-pointer accent-blue-600"
                                      checked={!skipIds.includes(String(r.id))}
                                      onChange={() => toggleSkip(String(r.id))}
                                    />
                                  ) : null}
                                </td>
                                <td className="px-2 py-2">
                                  {feeLabel(r)}
                                  {r.virtual && <span className="ml-1 rounded-full bg-violet-100 px-1.5 py-0.5 text-[0.6rem] text-violet-700">Advance</span>}
                                  {r.virtual && (
                                    <button
                                      type="button"
                                      title="Remove this month"
                                      onClick={() => setExtraMonths((p) => p.filter((x) => x !== monthKey(r)))}
                                      className="ml-2 text-red-500 hover:text-red-700"
                                    >
                                      ✕
                                    </button>
                                  )}
                                </td>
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

                    {/* receive the fee of another month (for example December or January) in advance */}
                    {canCollect && (
                      <div className="mt-3 flex flex-wrap items-end gap-3 rounded-lg border border-dashed border-slate-300 p-3">
                        <label className="flex flex-col gap-1 text-xs text-navy">
                          Add another month
                          <span className="flex gap-2">
                            <select className={input + " py-2"} value={addMon} onChange={(e) => setAddMon(e.target.value)}>
                              <option value="">Month</option>
                              {monthNames.map((m, i) => <option key={m} value={String(i + 1).padStart(2, "0")}>{m}</option>)}
                            </select>
                            <select className={input + " py-2"} value={addYear} onChange={(e) => setAddYear(e.target.value)}>
                              {yearOptions.map((y) => <option key={y} value={y}>{y}</option>)}
                            </select>
                          </span>
                        </label>
                        <button type="button" onClick={addMonth} className="rounded-lg border border-brand px-4 py-2 text-xs font-medium text-brand hover:bg-blue-50">
                          Add Month
                        </button>
                        <span className="max-w-sm text-[0.7rem] text-muted">
                          To receive the fee of a coming month (like December or January), choose the month and year and press Add Month. It is saved only when you collect the fee.
                        </span>
                      </div>
                    )}
                  </>
                )}
              </div>

              {!feesLoading && allUnpaid.length > 0 && canCollect && (
                <div className={card + " flex flex-wrap items-end justify-between gap-4"}>
                  <div className="flex flex-wrap items-end gap-4">
                    <div className="flex flex-col gap-2">
                      <label className="flex flex-col gap-1 text-xs text-navy">Payment Method
                        <select className={input + " min-w-40 py-2"} value={method} onChange={(e) => setMethod(e.target.value)}>
                          {METHODS.map((m) => <option key={m}>{m}</option>)}
                        </select>
                      </label>
                      <label className="flex flex-col gap-1 text-xs text-navy">Payment Date
                        <input type="date" className={input + " min-w-40 py-2"} value={payDate} max={toISO(new Date())} onChange={(e) => setPayDate(e.target.value)} />
                      </label>
                      {needsTransactionId(method) && (
                        <label className="flex flex-col gap-1 text-xs text-navy">Transaction ID
                          <input className={input + " min-w-40 py-2"} value={txnId} onChange={(e) => setTxnId(e.target.value)} placeholder={method + " transaction ID"} />
                        </label>
                      )}
                    </div>
                    <div className="text-xs"><span className="block text-muted">Selected total</span><b className="text-xl text-navy">{money(payTotal)}</b></div>
                  </div>
                  <button
                    type="button"
                    disabled={busy || unpaid.length === 0}
                    onClick={() => {
                      const txnErr = transactionIdError(method, txnId);
                      if (txnErr) return setError(txnErr);
                      if (!payDate || payDate > toISO(new Date())) return setError("Please choose a valid payment date (it cannot be in the future).");
                      setError("");
                      setAmountText(String(payTotal));
                      setConfirmOpen(true);
                    }}
                    className="rounded-lg bg-brand px-8 py-3 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
                  >
                    {busy ? "Saving..." : "Collect Fee"}
                  </button>
                </div>
              )}

              {done && challan && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
                    <span className="flex flex-wrap items-center gap-2">
                      <CheckCircle2 className="size-5" /> Fee of <b>{money(done.total)}</b> collected.{done.remaining > 0 && <> <b>{money(done.remaining)}</b> is still pending (part payment).</>} Please check the challan preview below, then click Print Challan.
                      {done.approved && <span>Admission approved and student is now Active.</span>}
                    </span>
                    <button type="button" onClick={() => window.print()} className="flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:opacity-90">
                      <Printer className="size-4" /> Print Challan
                    </button>
                  </div>
                  {sheet && (
                    <div id="collect-sheet">
                      <ChallanSheet data={sheet} copies={2} hideRoll />
                    </div>
                  )}
                </>
              )}

              {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}

              {confirmOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
                  <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-lg">
                    <h3 className="text-base font-semibold text-navy">Receive Payment</h3>
                    <p className="mt-1 text-xs text-muted">{nameOf(student)} - {method}{needsTransactionId(method) ? " - Transaction ID " + txnId.trim() : ""} - {fmtDate(payDate)}</p>
                    <div className="mt-4 flex items-center justify-between text-sm">
                      <span className="text-muted">Selected total</span>
                      <b className="text-navy">{money(payTotal)}</b>
                    </div>
                    <label className="mt-3 flex flex-col gap-1 text-xs text-navy">Amount received (Rs.)
                      <input type="number" min={1} step={1} autoFocus className={input + " py-2 text-base"} value={amountText} onChange={(e) => setAmountText(e.target.value)} />
                    </label>
                    {preview.ok ? (
                      <div className={"mt-3 rounded-lg p-3 text-sm " + (preview.partial ? "bg-sky-50 text-sky-800" : "bg-emerald-50 text-emerald-800")}>
                        {preview.partial ? <>Part payment. <b>{money(preview.remaining)}</b> will stay pending.</> : "Full payment. Nothing will stay pending."}
                      </div>
                    ) : (
                      <div className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-700">{preview.error}</div>
                    )}
                    {error && <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}
                    <div className="mt-4 flex justify-end gap-2">
                      <button type="button" disabled={busy} onClick={() => setConfirmOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-navy hover:bg-slate-50 disabled:opacity-50">Cancel</button>
                      <button type="button" disabled={busy || !preview.ok} onClick={collect} className="rounded-lg bg-brand px-6 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50">{busy ? "Saving..." : "Confirm"}</button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}