"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  FileText,
  Building2,
  GraduationCap,
  Calendar,
  Search,
  Download,
  FileSpreadsheet,
  Wallet,
  Users,
  CalendarDays,
  ClipboardList,
  CreditCard,
  Eye,
  EyeOff,
  Printer,
} from "lucide-react";
import { campuses } from "@/components/campusData";
import { supabase } from "@/components/supabaseClient";
import { GRADES, normGrade } from "@/components/gradeData";
import { useProfile } from "@/components/profileContext";
import DailyCollection from "@/components/DailyCollection";

const campusList = campuses.filter((c) => !/^\s*all\b/i.test(c.name));
const card = "rounded-xl bg-white p-4 shadow-sm";
const box = "flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-navy";
const PAGE_SIZE = 10;

const REPORT_TYPES = ["Fee Collection Report", "Pending Fees Report", "Class-wise Report", "Fee Type Report"];
const COLL = REPORT_TYPES[0]; // the simple day report: the fees that were received (paid) in the chosen dates

function toISO(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function parse(s: string) {
  return new Date(s + "T12:00:00");
}
function addDays(s: string, n: number) {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return toISO(d);
}
function daysBetween(a: string, b: string) {
  return Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000);
}
function sameText(a: unknown, b: unknown) {
  return String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
}

function money(n: number) {
  return "Rs. " + Math.round(n).toLocaleString("en-US");
}
function esc(v: unknown) {
  return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function change(cur: number, prev: number): number | null {
  return prev ? ((cur - prev) / Math.abs(prev)) * 100 : null;
}
function statusClass(s: string) {
  if (s === "Paid") return "bg-emerald-100 text-emerald-700";
  if (s === "Partial") return "bg-sky-100 text-sky-700";
  return "bg-red-100 text-red-600";
}
function pageList(total: number, current: number): (number | string)[] {
  const set = new Set<number>([1, total, current - 1, current, current + 1]);
  const nums = Array.from(set).filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
  const out: (number | string)[] = [];
  nums.forEach((n, i) => {
    if (i > 0 && n - nums[i - 1] > 1) out.push("...");
    out.push(n);
  });
  return out;
}

// the database returns at most 1000 rows per request, so a whole table is read page by page
async function fetchAll(table: string): Promise<{ rows: any[]; error: string }> {
  const rows: any[] = [];
  for (let p = 0; p < 100; p++) {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .order("id")
      .range(p * 1000, p * 1000 + 999);
    if (error) return { rows, error: table + ": " + error.message };
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return { rows, error: "" };
}

const amountOf = (r: any) => Number(r.amount || 0);
const paidOf = (r: any) => Number(r.paid_amount || 0);
const pendingOf = (r: any) => Math.max(0, amountOf(r) - paidOf(r));
const isPaid = (r: any) =>
  String(r.status || "").toLowerCase() === "paid" || (amountOf(r) > 0 && paidOf(r) >= amountOf(r));
const recDay = (r: any) => String(r.due_date || r.paid_date || r.created_at || "").slice(0, 10);
const recStatus = (r: any) => (isPaid(r) ? "Paid" : paidOf(r) > 0 ? "Partial" : "Pending");

// One key per student: the student id if the fee record has one,
// otherwise name + class + roll number (so two students with the same roll number in different classes stay separate)
const studentKey = (r: any) =>
  r.student_id
    ? String(r.student_id)
    : [r.student_name, normGrade(r.grade), r.roll_no].map((v) => String(v ?? "").trim().toLowerCase()).join("|") || String(r.id);

// ---------- pending months text ----------
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ymName = (ym: string) => `${MON[Number(ym.slice(5, 7)) - 1]}-${ym.slice(2, 4)}`;
const nextYm = (ym: string) => {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(5, 7));
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};
// up to 3 pending months: every name, like "Oct-26, Nov-26 (2 months)"
// more than 3: a range, like "Feb-26 - Jun-26 (5 months)"
function pendingMonthsText(yms: string[]) {
  const list = Array.from(new Set(yms)).sort();
  if (list.length === 0) return "";
  const count = `(${list.length} ${list.length === 1 ? "month" : "months"})`;
  if (list.length <= 3) return `${list.map(ymName).join(", ")} ${count}`;
  const runs: string[][] = [];
  list.forEach((ym) => {
    const lastRun = runs[runs.length - 1];
    if (lastRun && nextYm(lastRun[lastRun.length - 1]) === ym) lastRun.push(ym);
    else runs.push([ym]);
  });
  const text = runs.map((r) => (r.length === 1 ? ymName(r[0]) : `${ymName(r[0])} - ${ymName(r[r.length - 1])}`)).join(", ");
  return `${text} ${count}`;
}

// the contact number of a student: the first filled phone / contact / mobile column of the student record
const CONTACT_NAMES = ["contactnumber", "contactno", "contact", "fathercontact", "fatherphone", "fathermobile", "fathercontactno", "phone", "phonenumber", "phoneno", "mobile", "mobilenumber", "mobileno", "whatsapp", "guardiancontact", "parentcontact", "parentphone"];
function contactOf(st: any): string {
  if (!st) return "";
  const keys = Object.keys(st);
  const norm = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, "");
  const val = (k: string) => String(st[k] ?? "").trim();
  for (const n of CONTACT_NAMES) {
    const k = keys.find((x) => norm(x) === n && val(x));
    if (k) return val(k);
  }
  const k = keys.find((x) => /phone|contact|mobile|cell/i.test(x) && val(x));
  return k ? val(k) : "";
}

interface Filters {
  campus: string;
  cls: string;
  section: string;
  from: string;
  to: string;
  type: string;
  status: string;
  amounts: string; // "Show" or "Hide": whether the amount columns are in the preview and in the downloads
}

export default function FeeReports() {
  const router = useRouter();
  const today = new Date();
  // the page opens on today's Fee Collection Report (a campus user's own campus is chosen below)
  const initial: Filters = { campus: "", cls: "", section: "", from: toISO(today), to: toISO(today), type: COLL, status: "", amounts: "Show" };

  const [fees, setFees] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState("");
  const [draft, setDraft] = useState<Filters>(initial);
  const [applied, setApplied] = useState<Filters>(initial);
  const [page, setPage] = useState(1);

  // the Daily Fee Collection section is hidden until this button is switched on
  const [showDaily, setShowDaily] = useState(false);

  // a campus user starts on their own campus (they can still choose other campuses to view)
  const { isAdmin, campus: myCampus } = useProfile();
  const [campusReady, setCampusReady] = useState(false);
  useEffect(() => {
    if (campusReady || isAdmin || !myCampus) return;
    setDraft((d) => ({ ...d, campus: myCampus }));
    setApplied((a) => ({ ...a, campus: myCampus }));
    setCampusReady(true);
  }, [campusReady, isAdmin, myCampus]);

  useEffect(() => {
    async function load() {
      // both tables are read completely (page by page), not only the first 1000 rows
      const [f, s] = await Promise.all([fetchAll("student_fees"), fetchAll("students")]);
      const errs = [f.error, s.error].filter(Boolean);
      if (errs.length) {
        console.log(errs);
        setLoadErr(errs.join(" | "));
      }
      setFees(f.rows);
      setStudents(s.rows);
      setLoading(false);
    }
    load();
  }, []);

  function generate() {
    if (draft.from > draft.to) return alert("The start date must be before the end date.");
    setApplied(draft);
    setPage(1);
  }

  // Today / Yesterday / 7 Days / Month: the report is made at once. Month = from the 1st of this month up to today.
  function quickRange(kind: "today" | "yesterday" | "week" | "month") {
    const t = toISO(new Date());
    let from = t;
    let to = t;
    if (kind === "yesterday") from = to = addDays(t, -1);
    if (kind === "week") from = addDays(t, -6);
    if (kind === "month") from = t.slice(0, 7) + "-01";
    const next = { ...draft, from, to };
    setDraft(next);
    setApplied(next);
    setPage(1);
  }
  const quickIs = (kind: "today" | "yesterday" | "week" | "month") => {
    const t = toISO(new Date());
    const [f, e] = kind === "today" ? [t, t] : kind === "yesterday" ? [addDays(t, -1), addDays(t, -1)] : kind === "week" ? [addDays(t, -6), t] : [t.slice(0, 7) + "-01", t];
    return draft.from === f && draft.to === e;
  };

  // ---------- Filtering ----------
  function matches(r: any, f: Filters, from: string, to: string) {
    const d = recDay(r);
    return (
      (!f.campus || sameText(r.campus, f.campus)) &&
      (!f.cls || normGrade(r.grade) === f.cls) &&
      (!f.section || sameText(findSection(r), f.section)) &&
      (f.type !== "Pending Fees Report" || pendingOf(r) > 0) &&
      (!f.status || recStatus(r) === f.status) &&
      (!d || (d >= from && d <= to))
    );
  }

  const rows = fees.filter((r) => matches(r, applied, applied.from, applied.to));

  const len = Math.max(1, daysBetween(applied.from, applied.to) + 1);
  const prevTo = addDays(applied.from, -1);
  const prevFrom = addDays(prevTo, -(len - 1));
  const prevRows = fees.filter((r) => matches(r, applied, prevFrom, prevTo));

  const stats = (list: any[]) => ({
    collected: list.reduce((s, r) => s + paidOf(r), 0),
    pending: list.reduce((s, r) => s + pendingOf(r), 0),
    students: new Set(list.map(studentKey)).size,
    installments: list.length,
    paid: list.filter(isPaid).length,
  });
  const cur = stats(rows);
  const prev = stats(prevRows);

  function findStudent(r: any) {
    return (
      students.find((s) => r.student_id && String(s.id) === String(r.student_id)) ||
      students.find((s) => r.student_name && sameText(s.name ?? s.full_name ?? s.student_name, r.student_name))
    );
  }
  function findSection(r: any) {
    return String(findStudent(r)?.section ?? "").trim();
  }
  // campus of the student: from the fee record, otherwise from the student record
  function findCampus(r: any) {
    return String(r.campus || findStudent(r)?.campus || "").trim();
  }

  // sections that really exist in the chosen campus and class
  const sectionOptions = Array.from(
    new Set(
      students
        .filter((s) => (!draft.campus || sameText(s.campus, draft.campus)) && (!draft.cls || normGrade(s.grade) === draft.cls))
        .map((s) => String(s.section ?? "").trim())
        .filter(Boolean)
    )
  ).sort();

  // ---------- Fee Collection Report: one row per student per day, with the fee months that were paid ----------
  const isColl = applied.type === COLL;
  interface CLine {
    key: string;
    date: string;
    reg: string;
    name: string;
    cls: string;
    months: string;
    amount: number;
  }
  let collLines: CLine[] = [];
  let collTotal = 0;
  let collFeeCount = 0;
  const collByCampus = new Map<string, number>(); // money by the campus of the student
  if (isColl) {
    const g = new Map<string, { date: string; first: any; amount: number; yms: string[]; others: string[]; partial: boolean }>();
    fees.forEach((r) => {
      const pd = String(r.paid_date || "").slice(0, 10);
      if (paidOf(r) <= 0 || !pd || pd < applied.from || pd > applied.to) return;
      if (applied.status && recStatus(r) !== applied.status) return;
      if (applied.cls && normGrade(r.grade) !== applied.cls) return;
      // the campus filter means: where the fee was received
      const receivedAt = String(r.collected_campus || findCampus(r)).trim();
      if (applied.campus && !sameText(receivedAt, applied.campus)) return;
      if (applied.section && !sameText(findSection(r), applied.section)) return;
      const k = pd + "|" + studentKey(r);
      const c = g.get(k) || { date: pd, first: r, amount: 0, yms: [] as string[], others: [] as string[], partial: false };
      c.amount += paidOf(r);
      if (/monthly|tuition/i.test(String(r.fee_type ?? ""))) {
        const ym = String(r.period || r.due_date || "").slice(0, 7);
        if (/^\d{4}-\d{2}$/.test(ym)) c.yms.push(ym);
        else c.others.push("Monthly Fee");
      } else c.others.push(String(r.fee_type || "Fee"));
      if (!isPaid(r)) c.partial = true;
      g.set(k, c);
      collFeeCount += 1;
      const sc = findCampus(r) || "Other";
      collByCampus.set(sc, (collByCampus.get(sc) || 0) + paidOf(r));
    });
    collLines = Array.from(g.entries())
      .map(([k, c]) => {
        const st = findStudent(c.first);
        const gr = normGrade(c.first.grade);
        const sec = String(st?.section ?? "").trim();
        const text = [pendingMonthsText(c.yms), ...Array.from(new Set(c.others))].filter(Boolean).join(", ");
        collTotal += c.amount;
        return {
          key: k,
          date: c.date,
          reg: String(c.first.reg_no || st?.registration_number || "").trim() || "-",
          name: String(c.first.student_name || st?.name || "-"),
          cls: gr ? `${gr}${sec ? " - " + sec : ""}` : "-",
          months: text + (c.partial ? " - Partial" : ""),
          amount: c.amount,
        };
      })
      .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
  }
  const multiDay = applied.from !== applied.to;
  const collHeads = ["#", ...(multiDay ? ["Date"] : []), "Reg. No", "Student Name", "Class", "Fee Months Paid", "Amount Paid"];
  const campusCards = [
    ...campusList.map((c) => ({ name: c.name, amount: Array.from(collByCampus.entries()).filter(([n]) => sameText(n, c.name)).reduce((t, [, v]) => t + v, 0) })),
  ];
  const otherCampusAmount = collTotal - campusCards.reduce((t, c) => t + c.amount, 0);

  // ---------- Preview table ----------
  interface Line {
    key: string;
    label: string;
    cls: string;
    father: string;
    contact: string;
    months: string; // names of the pending months, e.g. "Oct-26, Nov-26 (2 months)"
    total: number;
    paid: number;
    pending: number;
    status: string;
  }
  let lines: Line[] = [];
  let labelHead = "Student Name";
  let classHead = "Class";
  // student reports show the campus too; the Class-wise and Fee Type reports have no single campus
  const showCampus = applied.type !== "Class-wise Report" && applied.type !== "Fee Type Report";
  // the "Amount Columns" filter: Hide removes Total Fee, Paid Amount and Pending Amount everywhere (preview, CSV, PDF)
  const showAmounts = applied.amounts !== "Hide";

  if (applied.type === "Class-wise Report" || applied.type === "Fee Type Report") {
    const byClass = applied.type === "Class-wise Report";
    labelHead = byClass ? "Class" : "Fee Type";
    classHead = "Records";
    const map = new Map<string, { total: number; paid: number; count: number }>();
    rows.forEach((r) => {
      const k = byClass ? (normGrade(r.grade) || "No class") : String(r.fee_type || "Other");
      const c = map.get(k) || { total: 0, paid: 0, count: 0 };
      c.total += amountOf(r);
      c.paid += paidOf(r);
      c.count += 1;
      map.set(k, c);
    });
    lines = Array.from(map.entries())
      .sort((a, b) => {
        const ia = GRADES.indexOf(a[0]);
        const ib = GRADES.indexOf(b[0]);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a[0].localeCompare(b[0]);
      })
      .map(([k, c]) => {
        const pending = Math.max(0, c.total - c.paid);
        return {
          key: k,
          label: k,
          cls: String(c.count),
          father: "",
          contact: "",
          months: "",
          total: c.total,
          paid: c.paid,
          pending,
          status: pending === 0 && c.total > 0 ? "Paid" : c.paid > 0 ? "Partial" : "Pending",
        };
      });
  } else {
    // ALL pending monthly fees of each student (not only the ones inside the date range)
    const pendMap = new Map<string, string[]>();
    fees.forEach((r) => {
      if (!/monthly|tuition/i.test(String(r.fee_type ?? "")) || isPaid(r) || pendingOf(r) <= 0) return;
      const ym = String(r.period || r.due_date || "").slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(ym)) return;
      const k = studentKey(r);
      pendMap.set(k, [...(pendMap.get(k) || []), ym]);
    });
    // One row per student: all fee records of the same student are added together
    const map = new Map<string, { first: any; total: number; paid: number; pending: number; recs: any[] }>();
    rows.forEach((r) => {
      const k = studentKey(r);
      const c = map.get(k) || { first: r, total: 0, paid: 0, pending: 0, recs: [] as any[] };
      c.total += amountOf(r);
      c.paid += paidOf(r);
      c.pending += pendingOf(r);
      c.recs.push(r);
      map.set(k, c);
    });
    lines = Array.from(map.entries())
      .map(([k, c]) => {
        const g = normGrade(c.first.grade);
        const sec = findSection(c.first);
        return {
          key: k,
          label: String(c.first.student_name || "-"),
          cls: g ? `${g}${sec ? " - " + sec : ""}` : "-",
          father: String(findStudent(c.first)?.father_name ?? findStudent(c.first)?.father ?? "").trim() || "-",
          contact: contactOf(findStudent(c.first)) || "-",
          months: pendingMonthsText(pendMap.get(k) || []),
          total: c.total,
          paid: c.paid,
          pending: c.pending,
          status: c.pending === 0 && c.total > 0 ? "Paid" : c.paid > 0 ? "Partial" : "Pending",
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label));
  }

  // the column headings (labelHead and classHead are final only after the report type was handled above)
  const heads = ["#", labelHead, classHead, ...(showCampus ? ["Father Name", "Contact No", "Pending Months"] : []), ...(showAmounts ? ["Total Fee", "Paid Amount", "Pending Amount"] : []), "Status"];

  const rowCount = isColl ? collLines.length : lines.length;
  const totalPages = Math.max(1, Math.ceil(rowCount / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageLines = lines.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const collPageLines = collLines.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  // ---------- Downloads ----------
  function downloadCSV() {
    if (isColl) {
      if (collLines.length === 0) return alert("There is nothing to download.");
      const qc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const cb = collLines.map((l, i) => [i + 1, ...(multiDay ? [l.date] : []), l.reg, l.name, l.cls, l.months, l.amount].map(qc).join(","));
      const totalRow = [...collHeads.slice(0, -2).map(() => ""), "Total", collTotal];
      totalRow[0] = "";
      const blobC = new Blob([[collHeads.map(qc).join(","), ...cb, totalRow.map(qc).join(",")].join("\n")], { type: "text/csv;charset=utf-8;" });
      const urlC = URL.createObjectURL(blobC);
      const aC = document.createElement("a");
      aC.href = urlC;
      aC.download = `fee_collection_${applied.from}_to_${applied.to}.csv`;
      aC.click();
      URL.revokeObjectURL(urlC);
      return;
    }
    if (lines.length === 0) return alert("There is nothing to download.");
    const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const body = lines.map((l, i) =>
      [i + 1, l.label, l.cls, ...(showCampus ? [l.father, l.contact, l.months] : []), ...(showAmounts ? [l.total, l.paid, l.pending] : []), l.status].map(q).join(",")
    );
    const blob = new Blob([[heads.map(q).join(","), ...body].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fee_report_${applied.from}_to_${applied.to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function downloadPDF() {
    if (isColl) {
      if (collLines.length === 0) return alert("There is nothing to download.");
      const wc = window.open("", "_blank");
      if (!wc) return alert("Please allow pop-ups to download the PDF.");
      const dayText = multiDay ? `${applied.from} to ${applied.to}` : applied.from;
      wc.document.write(`<html><head><title>Fee Collection Report</title><style>
        body{font-family:Arial,sans-serif;padding:24px}
        h1{text-align:center;color:#0b3fa8;margin:0}h3{text-align:center;margin:4px 0 4px}
        p{text-align:center;font-size:12px;color:#555;margin:2px 0}
        .s{display:flex;gap:12px;margin:14px 0}.s div{flex:1;border:1px solid #bbb;border-radius:6px;padding:8px;font-size:12px}
        .s b{display:block;font-size:15px;margin-top:3px}
        table{width:100%;border-collapse:collapse;font-size:12px}
        th,td{border:1px solid #999;padding:6px;text-align:left}th{background:#e8f0ff}
        tfoot td{font-weight:bold;background:#f3f6ff}
      </style></head><body>
        <h1>Muslim Model High School Pattoki</h1><h3>Fee Collection Report</h3>
        <p>${esc(applied.campus ? "Received at " + applied.campus : "All Campuses")} | ${esc(applied.cls || "All Classes")} | ${esc(applied.section ? "Section " + applied.section : "All Sections")} | ${esc(dayText)}</p>
        <div class="s"><div>Total Collected<b>${money(collTotal)}</b></div>${campusCards.map((c) => `<div>${esc(c.name)}<b>${money(c.amount)}</b></div>`).join("")}</div>
        <table><tr>${collHeads.map((h) => `<th>${esc(h)}</th>`).join("")}</tr>
        ${collLines.map((l, i) => `<tr><td>${i + 1}</td>${multiDay ? `<td>${esc(l.date)}</td>` : ""}<td>${esc(l.reg)}</td><td>${esc(l.name)}</td><td>${esc(l.cls)}</td><td>${esc(l.months)}</td><td>${money(l.amount)}</td></tr>`).join("")}
        </table><table><tfoot><tr><td>Total (${collLines.length} students)</td><td style="width:140px">${money(collTotal)}</td></tr></tfoot></table></body></html>`);
      wc.document.close();
      wc.focus();
      setTimeout(() => wc.print(), 300);
      return;
    }
    if (lines.length === 0) return alert("There is nothing to download.");
    const w = window.open("", "_blank");
    if (!w) return alert("Please allow pop-ups to download the PDF.");
    w.document.write(`<html><head><title>Fee Report</title><style>
      body{font-family:Arial,sans-serif;padding:24px}
      h1{text-align:center;color:#0b3fa8;margin:0}h3{text-align:center;margin:4px 0 4px}
      p{text-align:center;font-size:12px;color:#555;margin:2px 0}
      .s{display:flex;gap:12px;margin:14px 0}.s div{flex:1;border:1px solid #bbb;border-radius:6px;padding:8px;font-size:12px}
      .s b{display:block;font-size:15px;margin-top:3px}
      table{width:100%;border-collapse:collapse;font-size:12px}
      th,td{border:1px solid #999;padding:6px;text-align:left}th{background:#e8f0ff}
    </style></head><body>
      <h1>Muslim Model High School Pattoki</h1><h3>${esc(applied.type)}</h3>
      <p>${esc(applied.campus || "All Campuses")} | ${esc(applied.cls || "All Classes")} | ${esc(applied.section ? "Section " + applied.section : "All Sections")} | ${esc(applied.from)} to ${esc(applied.to)} | ${esc(applied.status || "All Status")}</p>
      <div class="s">${showAmounts ? `<div>Total Collected<b>${money(cur.collected)}</b></div><div>Total Pending<b>${money(cur.pending)}</b></div>` : ""}
      <div>Total Students<b>${cur.students}</b></div><div>Installments<b>${cur.installments} (Paid ${cur.paid}, Pending ${cur.installments - cur.paid})</b></div></div>
      <table><tr>${heads.map((h) => `<th>${esc(h)}</th>`).join("")}</tr>
      ${lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.label)}</td><td>${esc(l.cls)}</td>${showCampus ? `<td>${esc(l.father)}</td><td>${esc(l.contact)}</td><td>${esc(l.months)}</td>` : ""}${showAmounts ? `<td>${money(l.total)}</td><td>${money(l.paid)}</td><td>${money(l.pending)}</td>` : ""}<td>${l.status}</td></tr>`).join("")}
      </table></body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  }

  const show = (t: string) => (loading ? "-" : t);

  function Change({ value }: { value: number | null }) {
    if (value === null) return <span className="text-[0.7rem] text-muted">No previous period data</span>;
    return (
      <span className="text-[0.7rem]">
        <span className={"font-semibold " + (value >= 0 ? "text-emerald-600" : "text-red-500")}>
          {value >= 0 ? "↑ +" : "↓ -"}{Math.abs(value).toFixed(0)}%
        </span>{" "}
        <span className="text-muted">vs. last period</span>
      </span>
    );
  }

  const summary = [
    { title: "Total Collected", value: money(cur.collected), icon: Wallet, color: "text-brand", ch: change(cur.collected, prev.collected), valueClass: "text-navy" },
    { title: "Total Pending", value: money(cur.pending), icon: FileText, color: "text-brand", ch: change(cur.pending, prev.pending), valueClass: "text-red-500" },
    { title: "Total Students", value: cur.students.toLocaleString(), icon: Users, color: "text-brand", ch: change(cur.students, prev.students), valueClass: "text-navy" },
    { title: "Total Installments", value: String(cur.installments), icon: CalendarDays, color: "text-brand", ch: null, valueClass: "text-navy", sub: `(Paid: ${cur.paid}  |  Pending: ${cur.installments - cur.paid})` },
  ];

  return (
    <main className="flex flex-col gap-4 p-5">
      {/* Header */}
      <section className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <div className="grid size-14 shrink-0 place-items-center rounded-xl bg-blue-50 text-brand">
            <FileText className="size-8" />
          </div>
          <div>
            <h1 className="text-3xl font-bold text-navy">Fee Reports</h1>
            <p className="text-sm text-brand">View and download fee-related reports.</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {/* switch: shows or hides the whole Daily Fee Collection section */}
          <button
            type="button"
            onClick={() => setShowDaily((v) => !v)}
            aria-pressed={showDaily}
            className={
              "flex items-center gap-2 whitespace-nowrap rounded-lg border px-4 py-2.5 text-sm shadow-sm transition " +
              (showDaily ? "border-brand bg-brand text-white" : "border-slate-300 bg-white text-navy hover:bg-blue-50")
            }
          >
            {showDaily ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            {showDaily ? "Hide Daily Collection" : "Show Daily Collection"}
          </button>
          <Link href="/fee-management" className="flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm text-navy shadow-sm">
            <ArrowLeft className="size-4" /> Back to Fee Management
          </Link>
        </div>
      </section>

      {loadErr && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">Some data could not be loaded: {loadErr}</div>
      )}

      {showDaily && <DailyCollection />}

      {/* Filters */}
      <section className={card}>
        <div className="grid grid-cols-[1fr_1fr_1fr_1.3fr] gap-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-navy">{draft.type === COLL ? "Campus (fee received at)" : "Campus"}</label>
            <div className={box}>
              <Building2 className="size-4 text-brand" />
              <select className="w-full bg-transparent outline-none" value={draft.campus} onChange={(e) => setDraft({ ...draft, campus: e.target.value, section: "" })}>
                <option value="">All Campuses</option>
                {campusList.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-navy">Class</label>
            <div className={box}>
              <GraduationCap className="size-4 text-brand" />
              <select className="w-full bg-transparent outline-none" value={draft.cls} onChange={(e) => setDraft({ ...draft, cls: e.target.value, section: "" })}>
                <option value="">All Classes</option>
                {GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-navy">Section</label>
            <div className={box}>
              <Users className="size-4 text-brand" />
              <select className="w-full bg-transparent outline-none" value={draft.section} onChange={(e) => setDraft({ ...draft, section: e.target.value })}>
                <option value="">All Sections</option>
                {sectionOptions.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-navy">Date Range</label>
            <div className={box}>
              <Calendar className="size-4 text-brand" />
              <input type="date" className="w-full bg-transparent text-xs outline-none" value={draft.from} max={draft.to} onChange={(e) => e.target.value && setDraft({ ...draft, from: e.target.value })} />
              <span>-</span>
              <input type="date" className="w-full bg-transparent text-xs outline-none" value={draft.to} min={draft.from} onChange={(e) => e.target.value && setDraft({ ...draft, to: e.target.value })} />
            </div>
            <div className="mt-1.5 flex gap-1.5">
              {([["today", "Today"], ["yesterday", "Yesterday"], ["week", "7 Days"], ["month", "Month"]] as const).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => quickRange(k)}
                  className={"flex-1 rounded-lg border px-2 py-1 text-xs font-medium " + (quickIs(k) ? "border-brand bg-brand text-white" : "border-slate-300 bg-white text-navy hover:bg-blue-50")}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className={"mt-4 grid items-end gap-4 " + (draft.type === COLL ? "grid-cols-[1.3fr_1.1fr_auto]" : "grid-cols-[1.3fr_1.1fr_1fr_auto]")}>
          <div>
            <label className="mb-1 block text-xs font-medium text-navy">Report Type</label>
            <div className={box}>
              <ClipboardList className="size-4 text-brand" />
              <select className="w-full bg-transparent outline-none" value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value, status: e.target.value === COLL && draft.status === "Pending" ? "" : draft.status, amounts: e.target.value === COLL ? "Show" : draft.amounts })}>
                {REPORT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-navy">Payment Status</label>
            <div className={box}>
              <CreditCard className="size-4 text-brand" />
              <select className="w-full bg-transparent outline-none" value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value })}>
                <option value="">All Status</option>
                <option value="Paid">Paid</option>
                <option value="Partial">Partial</option>
                {draft.type !== COLL && <option value="Pending">Pending</option>}
              </select>
            </div>
          </div>
          {draft.type !== COLL && (
          <div>
            <label className="mb-1 block text-xs font-medium text-navy">Amount Columns</label>
            <div className={box}>
              <Wallet className="size-4 text-brand" />
              <select className="w-full bg-transparent outline-none" value={draft.amounts} onChange={(e) => setDraft({ ...draft, amounts: e.target.value })}>
                <option value="Show">Show amounts</option>
                <option value="Hide">Hide amounts</option>
              </select>
            </div>
          </div>
          )}
          <button type="button" onClick={generate} className="flex items-center justify-center gap-2 rounded-lg bg-brand px-8 py-3 text-sm font-medium text-white hover:opacity-90">
            <Search className="size-4" /> Generate Report
          </button>
        </div>
      </section>

      {isColl ? (
      <>
      {/* Report summary: how much money came in, and from which campus */}
      <section className={card}>
        <h3 className="mb-3 text-lg font-semibold text-navy">Report Summary</h3>
        <div className="grid grid-cols-4 gap-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <Wallet className="size-7 text-emerald-600" />
            <div className="mt-2 text-sm text-navy">Total Collected</div>
            <div className="text-2xl font-bold text-navy">{show(money(collTotal))}</div>
            <span className="text-[0.7rem] text-muted">{loading ? "" : `${collLines.length} students | ${collFeeCount} fee months`}</span>
          </div>
          {campusCards.map((c) => (
            <div key={c.name} className="rounded-xl border border-slate-200 p-4">
              <Building2 className="size-7 text-brand" />
              <div className="mt-2 text-sm text-navy">{c.name}</div>
              <div className="text-2xl font-bold text-navy">{show(money(c.amount))}</div>
              <span className="text-[0.7rem] text-muted">fees of its students</span>
            </div>
          ))}
          {otherCampusAmount > 0 && (
            <div className="rounded-xl border border-slate-200 p-4">
              <Building2 className="size-7 text-brand" />
              <div className="mt-2 text-sm text-navy">Other</div>
              <div className="text-2xl font-bold text-navy">{show(money(otherCampusAmount))}</div>
              <span className="text-[0.7rem] text-muted">campus not known</span>
            </div>
          )}
        </div>
      </section>

      {/* Report preview: one row per student, the fee months that were paid and the money */}
      <section className={card}>
        <div className="mb-3 flex items-center gap-3">
          <h3 className="mr-auto text-lg font-semibold text-navy">
            Fee Collection <span className="text-xs font-normal text-muted">({multiDay ? `${applied.from} to ${applied.to}` : applied.from}, {collLines.length} students)</span>
          </h3>
          <button type="button" onClick={downloadCSV} className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs text-navy">
            <FileSpreadsheet className="size-4 text-emerald-600" /> Download CSV
          </button>
          <button type="button" onClick={downloadPDF} className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs text-brand">
            <Download className="size-4" /> Download PDF
          </button>
          <button type="button" onClick={downloadPDF} className="flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-xs font-medium text-white hover:opacity-90">
            <Printer className="size-4" /> Print
          </button>
        </div>

        <table className="w-full text-left text-sm">
          <thead className="bg-blue-50">
            <tr>
              {collHeads.map((h) => (
                <th key={h} className={"px-3 py-2 text-xs font-medium text-brand " + (h === "Amount Paid" ? "text-right" : "")}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={collHeads.length} className="p-5 text-center text-muted">Loading...</td></tr>}
            {!loading && collPageLines.length === 0 && (
              <tr><td colSpan={collHeads.length} className="p-5 text-center text-muted">No fee was received in these dates.</td></tr>
            )}
            {collPageLines.map((l, i) => (
              <tr key={l.key + i} className="border-b border-slate-100">
                <td className="px-3 py-2.5 text-navy">{(currentPage - 1) * PAGE_SIZE + i + 1}</td>
                {multiDay && <td className="whitespace-nowrap px-3 py-2.5 text-navy">{l.date}</td>}
                <td className="px-3 py-2.5 text-navy">{l.reg}</td>
                <td className="px-3 py-2.5 text-navy">{l.name}</td>
                <td className="px-3 py-2.5 text-navy">{l.cls}</td>
                <td className="px-3 py-2.5 text-navy">{l.months}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right font-medium text-navy">{money(l.amount)}</td>
              </tr>
            ))}
          </tbody>
          {!loading && collLines.length > 0 && (
            <tfoot>
              <tr className="bg-blue-50">
                <td colSpan={collHeads.length - 1} className="px-3 py-2.5 text-right text-sm font-semibold text-navy">
                  Total ({collLines.length} students{totalPages > 1 ? ", all pages" : ""})
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right text-sm font-bold text-navy">{money(collTotal)}</td>
              </tr>
            </tfoot>
          )}
        </table>

        <div className="mt-3 flex items-center justify-between text-xs text-muted">
          <span>
            Showing {collLines.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1} - {Math.min(currentPage * PAGE_SIZE, collLines.length)} of {collLines.length} students
          </span>
          <div className="flex items-center gap-1">
            <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} className="rounded-lg border border-slate-300 px-2.5 py-1 disabled:opacity-40">‹</button>
            {pageList(totalPages, currentPage).map((p, i) =>
              p === "..." ? (
                <span key={"d" + i} className="px-1">...</span>
              ) : (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPage(p as number)}
                  className={"rounded-lg border px-2.5 py-1 " + (p === currentPage ? "border-brand bg-brand text-white" : "border-slate-300 text-navy")}
                >
                  {p}
                </button>
              )
            )}
            <button type="button" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)} className="rounded-lg border border-slate-300 px-2.5 py-1 disabled:opacity-40">›</button>
          </div>
        </div>
      </section>
      </>
      ) : (
      <>
      {/* Report summary */}
      <section className={card}>
        <h3 className="mb-3 text-lg font-semibold text-navy">Report Summary</h3>
        <div className="grid grid-cols-4 gap-4">
          {summary.map((s) => (
            <div key={s.title} className="rounded-xl border border-slate-200 p-4">
              <s.icon className={"size-7 " + s.color} />
              <div className="mt-2 text-sm text-navy">{s.title}</div>
              <div className={"text-2xl font-bold " + s.valueClass}>{show(s.value)}</div>
              {s.sub ? <span className="text-[0.7rem] text-muted">{s.sub}</span> : <Change value={s.ch} />}
            </div>
          ))}
        </div>
      </section>

      {/* Report preview */}
      <section className={card}>
        <div className="mb-3 flex items-center gap-3">
          <h3 className="mr-auto text-lg font-semibold text-navy">
            Report Preview <span className="text-xs font-normal text-muted">({applied.type}, {lines.length} rows)</span>
          </h3>
          <button type="button" onClick={downloadCSV} className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs text-navy">
            <FileSpreadsheet className="size-4 text-emerald-600" /> Download CSV
          </button>
          <button type="button" onClick={downloadPDF} className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs text-brand">
            <Download className="size-4" /> Download PDF
          </button>
          <button type="button" onClick={downloadPDF} className="flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-xs font-medium text-white hover:opacity-90">
            <Printer className="size-4" /> Print
          </button>
        </div>

        <table className="w-full text-left text-sm">
          <thead className="bg-blue-50">
            <tr>
              {heads.map((h) => (
                <th key={h} className="px-3 py-2 text-xs font-medium text-brand">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={heads.length} className="p-5 text-center text-muted">Loading...</td></tr>}
            {!loading && pageLines.length === 0 && (
              <tr><td colSpan={heads.length} className="p-5 text-center text-muted">No fee records found for these options. Records are matched by their due date.</td></tr>
            )}
            {pageLines.map((l, i) => (
              <tr key={l.key + i} className="border-b border-slate-100">
                <td className="px-3 py-2.5 text-navy">{(currentPage - 1) * PAGE_SIZE + i + 1}</td>
                <td className="px-3 py-2.5 text-navy">{l.label}</td>
                <td className="px-3 py-2.5 text-navy">{l.cls}</td>
                {showCampus && <td className="px-3 py-2.5 text-navy">{l.father}</td>}
                {showCampus && <td className="px-3 py-2.5 text-navy">{l.contact}</td>}
                {showCampus && <td className="px-3 py-2.5 text-navy">{l.months}</td>}
                {showAmounts && <td className="px-3 py-2.5 text-navy">{money(l.total)}</td>}
                {showAmounts && <td className="px-3 py-2.5 text-navy">{money(l.paid)}</td>}
                {showAmounts && <td className="px-3 py-2.5 text-navy">{money(l.pending)}</td>}
                <td className="px-3 py-2.5">
                  <span className={"rounded-full px-4 py-1 text-xs font-medium " + statusClass(l.status)}>{l.status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-3 flex items-center justify-between text-xs text-muted">
          <span>
            Showing {lines.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1} - {Math.min(currentPage * PAGE_SIZE, lines.length)} of {lines.length} rows
          </span>
          <div className="flex items-center gap-1">
            <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} className="rounded-lg border border-slate-300 px-2.5 py-1 disabled:opacity-40">‹</button>
            {pageList(totalPages, currentPage).map((p, i) =>
              p === "..." ? (
                <span key={"d" + i} className="px-1">...</span>
              ) : (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPage(p as number)}
                  className={"rounded-lg border px-2.5 py-1 " + (p === currentPage ? "border-brand bg-brand text-white" : "border-slate-300 text-navy")}
                >
                  {p}
                </button>
              )
            )}
            <button type="button" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)} className="rounded-lg border border-slate-300 px-2.5 py-1 disabled:opacity-40">›</button>
          </div>
        </div>
      </section>

      </>
      )}

      <div className="flex justify-end">
        <button type="button" onClick={() => router.push("/fee-management")} className="rounded-lg border border-slate-300 bg-sky-50 px-8 py-2.5 text-sm text-navy">
          Cancel
        </button>
      </div>
    </main>
  );
}