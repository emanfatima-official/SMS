"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  Search,
  Building2,
  GraduationCap,
  Users,
  Calendar,
  ArrowLeft,
  User,
  Phone,
  CheckCircle2,
  XCircle,
  Database,
  List,
  Download,
  ChevronDown,
  Printer,
  Eye,
  History,
  BookOpen,
  X,
} from "lucide-react";
import { campuses } from "@/components/campusData";
import { supabase } from "@/components/supabaseClient";
import { buildXlsx } from "@/components/xlsxExport";
import { paymentTypeLabel } from "@/components/feeRules";
import { GRADES, normGrade } from "@/components/gradeData";
import { buildFeeRegister, registerYearFor, registerYearLabel, pendingMonthsById } from "../../../components/feeRegister";
import { buildFeeRegisterPrintHTML } from "@/components/feeRegisterPrint";

const campusList = campuses.filter((c) => !/^\s*all\b/i.test(c.name));
const card = "rounded-xl bg-white p-4 shadow-sm";
const box = "flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy";

function sameText(a: unknown, b: unknown) {
  return String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
}
function gradeNumber(g: unknown): number {
  const n = parseInt(String(g ?? "").replace(/\D/g, ""), 10);
  return isNaN(n) ? 0 : n;
}
function toISODate(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function money(n: number) {
  return "Rs. " + Math.round(n).toLocaleString("en-US");
}
function esc(v: unknown) {
  return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function campusLabel(c: unknown) {
  const v = String(c ?? "").trim();
  return v ? (/campus/i.test(v) ? v : v + " Campus") : "-";
}
function fmtDate(s: string) {
  const d = new Date(s.slice(0, 10) + "T12:00:00");
  return !s || isNaN(d.getTime()) ? "-" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

// read every row page by page, because the database returns at most 1000 rows per request
async function readAllRows(table: string, cols: string): Promise<any[]> {
  const out: any[] = [];
  for (let p = 0; p < 50; p++) {
    // ordered by id, so that no row is skipped or repeated between the pages
    const { data, error } = await supabase.from(table).select(cols).order("id").range(p * 1000, p * 1000 + 999);
    if (error) throw new Error(error.message);
    out.push(...((data || []) as any[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

const nameOf = (s: any) => String(s?.name ?? s?.full_name ?? s?.student_name ?? "Unnamed student");
const fatherOf = (s: any) => String(s?.father_name ?? s?.father ?? "");
const rollOf = (s: any) => String(s?.roll_number ?? s?.roll_no ?? "");
const amountOf = (r: any) => Number(r.amount || 0);
const paidOf = (r: any) => Number(r.paid_amount || 0);
const pendingOf = (r: any) => Math.max(0, amountOf(r) - paidOf(r));
const isPaid = (r: any) =>
  String(r.status || "").toLowerCase() === "paid" || (amountOf(r) > 0 && paidOf(r) >= amountOf(r));
const statusOf = (r: any): "Paid" | "Partially Paid" | "Not Paid" => (isPaid(r) ? "Paid" : paidOf(r) > 0 ? "Partially Paid" : "Not Paid");
const dateOf = (r: any) => String(r.due_date || r.paid_date || r.created_at || "").slice(0, 10);

// cell styles of the fee collection register (ruled, like the paper register)
const regTh = "border-b border-r border-blue-400 px-2 py-1.5 text-center font-semibold text-navy";
const regTd = "border-b border-r border-blue-300 px-2 py-1";

// ---------- fee categories: Full Fee / Discounted / Free (compared with the Fee Structure) ----------
type FeeCategory = "Full Fee" | "Discounted" | "Free" | "Not set";
const CATEGORIES: FeeCategory[] = ["Full Fee", "Discounted", "Free", "Not set"];
const catStyle: Record<FeeCategory, string> = {
  "Full Fee": "border-emerald-200 bg-emerald-50 text-emerald-700",
  Discounted: "border-amber-200 bg-amber-50 text-amber-700",
  Free: "border-violet-200 bg-violet-50 text-violet-700",
  "Not set": "border-slate-200 bg-slate-50 text-slate-600",
};
// students who left the school are not counted
const isLeft = (s: any) => /inactive|left|struck|withdrawn|passed out/i.test(String(s?.status ?? ""));
const gradeKey = (g: unknown) => normGrade(String(g ?? "")) || String(g ?? "").trim();
// the heads of the dropdown: the category can only be chosen from this list (it cannot be typed). Add or change the heads here.
const DISCOUNT_HEADS: string[] = ["Siblings Discount", "Teachers Son/Daughter", "Staff/Workers", "Orphans/Divorced/Widows", "Teachers/Punjab Police Son", "Relatives/Friends", "Special Discount"];
// the Free table shows the same heads as the Discounted table
const FREE_HEADS: string[] = DISCOUNT_HEADS;
// the category is chosen from the dropdown only; the remarks are free text (both are saved in the students table)
type RemarkField = "discount_category" | "free_category" | "discount_remarks" | "free_remarks";

function statusPill(s: string) {
  if (s === "Paid") return "bg-emerald-100 text-emerald-700";
  if (s === "Partially Paid") return "bg-amber-100 text-amber-700";
  return "bg-red-100 text-red-600";
}

export default function StudentFeeStatus() {
  const [students, setStudents] = useState<any[]>([]);
  const [fees, setFees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState<Date | null>(null);

  const [term, setTerm] = useState("");
  const [fCampus, setFCampus] = useState("");
  const [fClass, setFClass] = useState("");
  const [fSection, setFSection] = useState("");
  const [results, setResults] = useState<any[] | null>(null);
  const [studentId, setStudentId] = useState("");

  const [tab, setTab] = useState<"status" | "history" | "ledger">("status");
  const [feeCampus, setFeeCampus] = useState("");
  const [view, setView] = useState<any | null>(null);
  const [dlBusy, setDlBusy] = useState(false);
  const [dlMenu, setDlMenu] = useState(false);

  // fee collection register of every class (shown while no student is selected)
  const [cw, setCw] = useState<{ students: any[]; fees: any[] } | null>(null);
  const [cwError, setCwError] = useState("");
  const baseYear = registerYearFor(new Date());
  const [regYear, setRegYear] = useState(baseYear);

  // fee structure (monthly fee of every class) and the chosen fee category
  const [structure, setStructure] = useState<Record<string, number>>({});
  const [cat, setCat] = useState<FeeCategory>("Discounted");

  // discount category: a name the school types by hand for every discounted student (saved in students.discount_category)
  const [dcDraft, setDcDraft] = useState<Record<string, string>>({});
  const [dcState, setDcState] = useState<Record<string, "saving" | "saved" | "error">>({});
  const [dcError, setDcError] = useState("");

  // fees of one month that were received in another month (e.g. September fees received in December)
  const [feeMonth, setFeeMonth] = useState(""); // the month the fee belongs to, YYYY-MM
  const [rcvMonth, setRcvMonth] = useState(""); // the month the money was received, YYYY-MM
  const [rcvType, setRcvType] = useState("");
  useEffect(() => {
    async function loadStructure() {
      const { data, error } = await supabase.from("fee_structure").select("grade,monthly_fee");
      if (error) {
        console.log(error);
        return;
      }
      const m: Record<string, number> = {};
      (data || []).forEach((r: any) => {
        m[gradeKey(r.grade)] = Number(r.monthly_fee) || 0;
      });
      setStructure(m);
    }
    loadStructure();
  }, []);

  useEffect(() => {
    async function loadClassData() {
      try {
        const [stu, fee] = await Promise.all([
          readAllRows("students", "*"), // all columns, because the admission number column name can differ
          readAllRows("student_fees", "*"),
        ]);
        setCw({ students: stu, fees: fee });
      } catch (e: any) {
        setCwError(e?.message || "Could not load the fee register.");
      }
    }
    loadClassData();
  }, []);

  const register = useMemo(() => {
    if (!cw) return null;
    const reg = buildFeeRegister(cw.students, cw.fees, { campus: fCampus, grade: fClass, section: fSection }, regYear, { gradeOrder: GRADES, normGrade, typeLabel: paymentTypeLabel });
    // Free students: an empty month box (not N/A) shows "Free" (on screen and in the print)
    const freeIds = new Set(cw.students.filter((x: any) => x.is_free).map((x: any) => String(x.id)));
    if (freeIds.size > 0 && reg?.registers) {
      reg.registers.forEach((r) =>
        r.students.forEach((st) => {
          if (!freeIds.has(String(st.id))) return;
          st.cells = st.cells.map((c: any) => (c.amount > 0 || c.na || String(c.dateText || "").trim() ? c : { ...c, dateText: "Free" }));
        })
      );
    }
    return reg;
  }, [cw, fCampus, fClass, fSection, regYear]);

  // every student with his fee category (follows the Campus / Class / Section filters above)
  const catRows = useMemo(() => {
    const out = students
      .filter(
        (s) =>
          !isLeft(s) &&
          (!fCampus || sameText(s.campus, fCampus)) &&
          (!fClass || normGrade(s.grade) === fClass) &&
          (!fSection || sameText(s.section, fSection))
      )
      .map((s) => {
        const fee = Number(s.monthly_fee) || 0;
        const base = structure[gradeKey(s.grade)] || 0;
        let category: FeeCategory;
        if (s.is_free) category = "Free";
        else if (!base || fee <= 0) category = "Not set";
        else if (fee < base) category = "Discounted";
        else category = "Full Fee";
        return { s, fee: s.is_free ? 0 : fee, base, category };
      });
    return out.sort(
      (a, b) =>
        gradeNumber(a.s.grade) - gradeNumber(b.s.grade) ||
        String(a.s.section ?? "").localeCompare(String(b.s.section ?? "")) ||
        nameOf(a.s).localeCompare(nameOf(b.s))
    );
  }, [students, structure, fCampus, fClass, fSection]);
  const catCount = (c: FeeCategory) => catRows.filter((x) => x.category === c).length;
  const catList = catRows.filter((x) => x.category === cat);

  // ---------- fees received by month ----------
  const ymOk = (v: string) => /^\d{4}-\d{2}$/.test(v);
  const ymLabel = (ym: string) => {
    const [y, m] = ym.split("-");
    return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
  };
  // the month a fee belongs to (period), or the month of its due date when the period is empty
  const feeMonthOf = (r: any) => (ymOk(String(r.period ?? "")) ? String(r.period) : dateOf(r).slice(0, 7));
  const rcvMonthOf = (r: any) => String(r.paid_date ?? "").slice(0, 7);

  const feeMonthOptions = useMemo(() => {
    const a = new Set<string>();
    fees.forEach((r) => {
      const m = feeMonthOf(r);
      if (ymOk(m)) a.add(m);
    });
    return Array.from(a).sort();
  }, [fees]);
  const rcvMonthOptions = useMemo(() => {
    const a = new Set<string>();
    fees.forEach((r) => {
      const m = rcvMonthOf(r);
      if (ymOk(m) && paidOf(r) > 0) a.add(m);
    });
    return Array.from(a).sort();
  }, [fees]);
  const rcvTypeOptions = useMemo(() => {
    const a = new Set<string>();
    fees.forEach((r) => {
      if (paidOf(r) > 0) a.add(paymentTypeLabel(r.fee_type));
    });
    return Array.from(a).sort();
  }, [fees]);

  // every payment of the chosen fee month that was received in the chosen month (follows the Campus / Class / Section filters above)
  const rcvRows = useMemo(() => {
    if (!feeMonth || !rcvMonth) return [];
    const byId = new Map<string, any>();
    students.forEach((s) => byId.set(String(s.id), s));
    return fees
      .filter((r) => paidOf(r) > 0 && feeMonthOf(r) === feeMonth && rcvMonthOf(r) === rcvMonth && (!rcvType || paymentTypeLabel(r.fee_type) === rcvType))
      .map((r) => ({ r, s: byId.get(String(r.student_id)) as any }))
      .filter(
        ({ r, s }) =>
          (!fCampus || sameText(r.campus || s?.campus, fCampus)) &&
          (!fClass || normGrade(s?.grade ?? r.grade) === fClass) &&
          (!fSection || sameText(s?.section, fSection))
      )
      .sort(
        (a, b) =>
          gradeNumber(a.s?.grade ?? a.r.grade) - gradeNumber(b.s?.grade ?? b.r.grade) ||
          String(a.s?.section ?? "").localeCompare(String(b.s?.section ?? "")) ||
          String(a.s ? nameOf(a.s) : a.r.student_name ?? "").localeCompare(String(b.s ? nameOf(b.s) : b.r.student_name ?? ""))
      );
  }, [fees, students, feeMonth, rcvMonth, rcvType, fCampus, fClass, fSection]);
  const rcvTotal = rcvRows.reduce((t, x) => t + paidOf(x.r), 0);
  const rcvStudents = new Set(rcvRows.map((x) => String(x.r.student_id ?? x.r.student_name))).size;

  function downloadReceivedList() {
    if (rcvRows.length === 0) return alert("There is nothing to download.");
    const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const head = ["S.No", "Student Name", "Father Name", "Class", "Section", "Campus", "Fee Month", "Fee Type", "Fee Amount", "Paid Amount", "Payment Date", "Status"];
    const body = rcvRows.map(({ r, s }, i) => [
      i + 1,
      s ? nameOf(s) : String(r.student_name || ""),
      s ? fatherOf(s) : "",
      normGrade(s?.grade ?? r.grade) || "",
      s?.section || "",
      r.campus || s?.campus || "",
      ymLabel(feeMonth),
      paymentTypeLabel(r.fee_type),
      amountOf(r),
      paidOf(r),
      String(r.paid_date || "").slice(0, 10),
      statusOf(r),
    ]);
    const csv = "\ufeff" + [head, ...body].map((r) => r.map(q).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `fees_of_${feeMonth}_received_in_${rcvMonth}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  // open a print window with a simple table
  function printTable(title: string, sub: string, head: string[], body: (string | number)[][], totalLine = "") {
    const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font-family:Arial,sans-serif;font-size:11px;margin:18px;color:#111}h1{font-size:16px;margin:0 0 2px}p{margin:0 0 8px;color:#444}
table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:4px 6px;text-align:left}th{background:#e8f0fe}tr{page-break-inside:avoid}thead{display:table-header-group}</style></head>
<body><h1>${esc(title)}</h1><p>${esc(sub)}</p>
<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
<tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>
${totalLine ? `<p style="margin-top:8px"><b>${esc(totalLine)}</b></p>` : ""}
<script>window.onload=function(){window.print();}</script></body></html>`;
    const w = window.open("", "_blank");
    if (!w) return alert("Please allow pop-ups to print.");
    w.document.write(html);
    w.document.close();
  }

  function printReceivedList() {
    if (rcvRows.length === 0) return alert("There is nothing to print.");
    printTable(
      `Fees Received by Month - fee of ${ymLabel(feeMonth)}, received in ${ymLabel(rcvMonth)}`,
      `${fCampus || "All Campuses"} | ${fClass || "All Classes"} | ${fSection ? "Section " + fSection : "All Sections"}`,
      ["#", "Student Name", "Father Name", "Class", "Campus", "Fee Type", "Fee Amount", "Paid Amount", "Payment Date", "Status"],
      rcvRows.map(({ r, s }, i) => [
        i + 1,
        s ? nameOf(s) : String(r.student_name || ""),
        s ? fatherOf(s) : "",
        (normGrade(s?.grade ?? r.grade) || "") + (s?.section ? " - " + s.section : ""),
        r.campus || s?.campus || "",
        paymentTypeLabel(r.fee_type),
        amountOf(r),
        paidOf(r),
        String(r.paid_date || "").slice(0, 10),
        statusOf(r),
      ]),
      `Students: ${rcvStudents} | Total received: ${rcvTotal}`
    );
  }

  function printCategoryList() {
    if (catList.length === 0) return alert("There is nothing to print.");
    const isFree = cat === "Free";
    printTable(
      `Fee Categories - ${cat}`,
      `${fCampus || "All Campuses"} | ${fClass || "All Classes"} | ${fSection ? "Section " + fSection : "All Sections"}`,
      isFree
        ? ["#", "Student Name", "Father Name", "Class", "Campus", "Free Category", "Remarks"]
        : ["#", "Student Name", "Father Name", "Class", "Campus", "Student Fee", "Fee Structure", ...(cat === "Discounted" ? ["Discount", "Discount Category", "Remarks"] : [])],
      catList.map((x, i) => {
        const base = [i + 1, nameOf(x.s), fatherOf(x.s), (normGrade(x.s.grade) || "") + (x.s.section ? " - " + x.s.section : ""), campusLabel(x.s.campus)];
        if (isFree) return [...base, String(x.s.free_category ?? ""), String(x.s.free_remarks ?? "")];
        const m = [...base, x.fee, x.base];
        return cat === "Discounted" ? [...m, x.base - x.fee, String(x.s.discount_category ?? ""), String(x.s.discount_remarks ?? "")] : m;
      }),
      `Total students: ${catList.length}`
    );
  }

  // save the remark (discount category / free category) of one student
  async function saveRemark(s: any, field: RemarkField) {
    const id = String(s.id);
    const k = field + ":" + id;
    const value = (dcDraft[k] ?? String(s[field] ?? "")).trim();
    setDcState((p) => ({ ...p, [k]: "saving" }));
    setDcError("");
    const { error } = await supabase.from("students").update({ [field]: value || null }).eq("id", s.id);
    if (error) {
      setDcState((p) => ({ ...p, [k]: "error" }));
      setDcError(
        error.message.includes(field)
          ? `The students table has no '${field}' column yet. Add it in Supabase (SQL Editor): ALTER TABLE public.students ADD COLUMN IF NOT EXISTS ${field} text;`
          : "Could not save: " + error.message
      );
      return;
    }
    setStudents((prev) => prev.map((x) => (String(x.id) === id ? { ...x, [field]: value || null } : x)));
    setDcDraft((p) => {
      const n = { ...p };
      delete n[k];
      return n;
    });
    setDcState((p) => ({ ...p, [k]: "saved" }));
  }

  function downloadCategoryList() {
    if (catList.length === 0) return alert("There is nothing to download.");
    const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const isFree = cat === "Free";
    const head = isFree
      ? ["S.No", "Student Name", "Father Name", "Class", "Section", "Campus", "Category", "Free Category", "Remarks"]
      : ["S.No", "Student Name", "Father Name", "Class", "Section", "Campus", "Category", "Student Fee", "Fee Structure", "Discount", "Discount Category", "Remarks"];
    const body = catList.map((x, i) =>
      isFree
        ? [i + 1, nameOf(x.s), fatherOf(x.s), normGrade(x.s.grade), x.s.section || "", x.s.campus || "", x.category, String(x.s.free_category ?? ""), String(x.s.free_remarks ?? "")]
        : [i + 1, nameOf(x.s), fatherOf(x.s), normGrade(x.s.grade), x.s.section || "", x.s.campus || "", x.category, x.fee, x.base, x.category === "Discounted" ? x.base - x.fee : 0, x.category === "Discounted" ? String(x.s.discount_category ?? "") : "", x.category === "Discounted" ? String(x.s.discount_remarks ?? "") : ""]
    );
    const csv = "\ufeff" + [head, ...body].map((r) => r.map(q).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `fee_category_${cat.replace(/\s+/g, "_").toLowerCase()}_${toISODate(new Date())}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  useEffect(() => {
    setNow(new Date());
    async function load() {
      // ALL students and ALL fee records (the database returns at most 1000 rows per request, so read page by page)
      try {
        const [s, f] = await Promise.all([readAllRows("students", "*"), readAllRows("student_fees", "*")]);
        setStudents(s);
        setFees(f);
      } catch (e) {
        console.log(e);
      }
      setLoading(false);
    }
    load();
  }, []);

  // the sections of the chosen campus and class (all the sections while nothing is chosen)
  const sectionOptions = Array.from(
    new Set(
      students
        .filter((s) => (!fCampus || sameText(s.campus, fCampus)) && (!fClass || normGrade(s.grade) === fClass))
        .map((s) => String(s.section ?? "").trim())
        .filter(Boolean)
    )
  ).sort();

  function runSearch() {
    const q = term.trim().toLowerCase();
    const found = students.filter(
      (s) =>
        (!q || [nameOf(s), rollOf(s), String(s.id)].some((v) => v.toLowerCase().includes(q))) &&
        (!fCampus || sameText(s.campus, fCampus)) &&
        (!fClass || normGrade(s.grade) === fClass) &&
        (!fSection || sameText(s.section, fSection))
    );
    if (found.length === 0) {
      setResults([]);
      return;
    }
    if (found.length === 1) {
      pick(found[0]);
      return;
    }
    setResults(found.slice(0, 20));
  }

  function pick(s: any) {
    setStudentId(String(s.id));
    setResults(null);
    setFeeCampus("");
    setTab("status");
  }

  const student = students.find((s) => String(s.id) === studentId);

  const studentFees = student
    ? fees
        .filter(
          (r) =>
            (r.student_id && String(r.student_id) === String(student.id)) ||
            (!r.student_id && sameText(r.student_name, nameOf(student)) && (!r.roll_no || sameText(r.roll_no, rollOf(student))))
        )
        .sort((a, b) => (dateOf(a) < dateOf(b) ? -1 : 1))
    : [];

  const rows = studentFees.filter((r) => !feeCampus || sameText(r.campus, feeCampus));

  const totalPaid = studentFees.reduce((s, r) => s + paidOf(r), 0);
  const totalPending = studentFees.reduce((s, r) => s + pendingOf(r), 0);
  const paidCount = studentFees.filter(isPaid).length;
  const pendingCount = studentFees.length - paidCount;

  // campus-wise breakdown of this student's fee records
  const byCampus = new Map<string, { paid: number; pending: number }>();
  studentFees.forEach((r) => {
    const k = String(r.campus || student?.campus || "Unknown");
    const c = byCampus.get(k) || { paid: 0, pending: 0 };
    if (isPaid(r)) c.paid += 1;
    else c.pending += 1;
    byCampus.set(k, c);
  });
  const campusCards = Array.from(byCampus.entries()).map(([name, c]) => ({
    name,
    ...c,
    percent: c.paid + c.pending ? Math.round((c.paid / (c.paid + c.pending)) * 100) : 0,
  }));
  const mainCampus = campusCards.find((c) => sameText(c.name, student?.campus)) || campusCards[0];

  const monthLabel = (r: any) => {
    const d = dateOf(r);
    const dt = new Date(d + "T12:00:00");
    return d && !isNaN(dt.getTime()) ? dt.toLocaleDateString("en-US", { month: "long", year: "numeric" }) : "-";
  };

  function receiptHTML(r: any) {
    return `<html><head><title>Receipt</title><style>
      body{font-family:Arial,sans-serif;padding:30px;max-width:520px;margin:auto}
      h1{text-align:center;color:#0b3fa8;margin:0}h3{text-align:center;margin:4px 0 16px}
      table{width:100%;border-collapse:collapse;font-size:13px}td{padding:6px;border-bottom:1px solid #ddd}
      td:first-child{color:#555;width:40%}.s{margin-top:40px;text-align:right;font-size:12px}
    </style></head><body>
      <h1>Muslim Model High School Pattoki</h1><h3>Fee Payment Receipt</h3>
      <table>
        <tr><td>Receipt No</td><td>${esc(r.receipt_no || "-")}</td></tr>
        <tr><td>Student</td><td>${esc(nameOf(student))}</td></tr>
        <tr><td>Class / Roll No</td><td>${esc(gradeNumber(student?.grade) || "-")} / ${esc(rollOf(student) || "-")}</td></tr>
        <tr><td>Campus</td><td>${esc(campusLabel(r.campus || student?.campus))}</td></tr>
        <tr><td>Fee</td><td>${esc(r.fee_type || "Fee")} (${esc(monthLabel(r))})</td></tr>
        <tr><td>Fee Amount</td><td>${money(amountOf(r))}</td></tr>
        <tr><td>Paid Amount</td><td><b>${money(paidOf(r))}</b></td></tr>
        <tr><td>Payment Date</td><td>${esc(r.paid_date ? fmtDate(String(r.paid_date)) : "-")}</td></tr>
        <tr><td>Method</td><td>${esc(r.method || "-")}</td></tr>
        <tr><td>Status</td><td>${statusOf(r)}</td></tr>
      </table><div class="s">Authorized Signature</div></body></html>`;
  }

  function printReceipt(r: any) {
    const w = window.open("", "_blank");
    if (!w) return alert("Please allow pop-ups to print the receipt.");
    w.document.write(receiptHTML(r));
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  }

  function printLatestReceipt() {
    const paid = studentFees.filter((r) => paidOf(r) > 0).sort((a, b) => (String(a.paid_date || "") < String(b.paid_date || "") ? 1 : -1));
    if (!student) return alert("Please select a student first.");
    if (paid.length === 0) return alert("This student has no payments yet.");
    printReceipt(paid[0]);
  }

  // print the fee collection register, landscape, one class and section per page (follows the Campus / Class / Section filters above)
  function printRegister() {
    if (!register || register.registers.length === 0) return alert("There is no register to print.");
    const w = window.open("", "_blank");
    if (!w) return alert("Please allow pop-ups to print the register.");
    w.document.write(
      buildFeeRegisterPrintHTML(register, {
        schoolName: "Muslim Model High School Pattoki",
        filterText: `${fCampus || "All Campuses"} | ${fClass || "All Classes"} | ${fSection ? "Section " + fSection : "All Sections"}`,
        printedOn: fmtDate(toISODate(new Date())),
      })
    );
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  }

  // download the list of students whose fee is still pending (follows the Campus / Class / Section filters above)
  async function downloadPendingList(format: "xlsx" | "csv") {
    setDlBusy(true);
    try {
      // read every row page by page, because the database returns at most 1000 rows per request
      const readAll = async (table: string, cols: string) => {
        const out: any[] = [];
        for (let p = 0; p < 50; p++) {
          const { data, error } = await supabase.from(table).select(cols).range(p * 1000, p * 1000 + 999);
          if (error) throw new Error(error.message);
          out.push(...((data || []) as any[]));
          if (!data || data.length < 1000) break;
        }
        return out;
      };
      const [stu, fee] = await Promise.all([
        readAll("students", "id,name,grade,section,roll_no,roll_number,campus"),
        readAll("student_fees", "student_id,student_name,roll_no,fee_type,period,due_date,paid_date,created_at,amount,paid_amount,status"),
      ]);

      const owed = (r: any) => (isPaid(r) ? 0 : pendingOf(r));
      const byId = new Map<string, number>();
      const noId: any[] = [];
      fee.forEach((r) => {
        if (r.student_id) byId.set(String(r.student_id), (byId.get(String(r.student_id)) || 0) + owed(r));
        else noId.push(r);
      });

      const list = stu
        .map((st) => {
          let pending = byId.get(String(st.id)) || 0;
          noId.forEach((r) => {
            if (sameText(r.student_name, nameOf(st)) && (!r.roll_no || sameText(r.roll_no, rollOf(st)))) pending += owed(r);
          });
          return { st, pending };
        })
        .filter(
          ({ st, pending }) =>
            pending > 0 &&
            (!fCampus || sameText(st.campus, fCampus)) &&
            (!fClass || normGrade(st.grade) === fClass) &&
            (!fSection || sameText(st.section, fSection))
        )
        .sort(
          (a, b) =>
            gradeNumber(a.st.grade) - gradeNumber(b.st.grade) ||
            String(a.st.section ?? "").localeCompare(String(b.st.section ?? "")) ||
            nameOf(a.st).localeCompare(nameOf(b.st))
        );

      if (list.length === 0) {
        alert("No students with pending fees were found" + (fCampus || fClass || fSection ? " for the selected Campus / Class / Section." : "."));
        return;
      }

      // which months are pending: the same logic as the fee collection register
      const monthsOf = pendingMonthsById(stu, fee, paymentTypeLabel);

      const head = ["S.No.", "Student Name", "Class", "Section", "Roll No", "Pending Months"];
const body: (string | number)[][] = list.map(({ st }, i) => [
  i + 1,
  nameOf(st),
  gradeNumber(st.grade) ? "Class " + gradeNumber(st.grade) : String(st.grade || "-"),
  String(st.section || "-"),
  rollOf(st) || "-",
  monthsOf.get(String(st.id)) || "-",
]);      const out = [head, ...body];

      let blob: Blob;
      if (format === "xlsx") {
        blob = new Blob([buildXlsx(out, "Pending Students", true).buffer as ArrayBuffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      } else {
        const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
        blob = new Blob(["\ufeff" + out.map((r) => r.map(q).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8;" });
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `pending_fee_students_${toISODate(new Date())}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      alert("Could not download the list: " + (e?.message || "unknown error"));
    } finally {
      setDlBusy(false);
    }
  }

  // ledger with running balance
  let running = 0;
  const ledger = studentFees.map((r) => {
    running += amountOf(r) - paidOf(r);
    return { r, balance: running };
  });
  const history = studentFees
    .filter((r) => paidOf(r) > 0)
    .sort((a, b) => (String(a.paid_date || "") < String(b.paid_date || "") ? 1 : -1));

  const show = (t: string) => (loading ? "-" : t);

  // one box of a student: the category (a dropdown, nothing can be typed) or the remarks (free text), then Save
  const remarkCell = (st: any, field: RemarkField, heads?: string[]) => {
    const id = String(st.id);
    const k = field + ":" + id;
    const savedValue = String(st[field] ?? "");
    const value = dcDraft[k] ?? savedValue;
    const changed = value.trim() !== savedValue.trim();
    const state = dcState[k];
    const change = (v: string) => {
      setDcDraft((p) => ({ ...p, [k]: v }));
      setDcState((p) => ({ ...p, [k]: undefined as any }));
    };
    // an old category that is not in the list is still shown, so it is not lost
    const options = heads ? Array.from(new Set([...heads, ...(savedValue.trim() ? [savedValue.trim()] : [])])) : [];
    return (
      <td className="px-2 py-1">
        <div className="flex items-center gap-1">
          {heads ? (
            <select
              className="w-52 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-navy outline-none focus:border-brand"
              value={value}
              onChange={(e) => change(e.target.value)}
            >
              <option value="">Select category</option>
              {options.map((h) => <option key={h} value={h}>{h}</option>)}
            </select>
          ) : (
            <input
              className="w-52 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-navy outline-none focus:border-brand"
              placeholder="Write remarks..."
              value={value}
              onChange={(e) => change(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && changed && state !== "saving" && saveRemark(st, field)}
            />
          )}
          <button
            type="button"
            onClick={() => saveRemark(st, field)}
            disabled={!changed || state === "saving"}
            className="rounded-md bg-brand px-2.5 py-1 text-[0.7rem] font-medium text-white hover:opacity-90 disabled:opacity-40"
          >
            {state === "saving" ? "Saving..." : "Save"}
          </button>
          {!changed && state === "saved" && <CheckCircle2 className="size-4 text-emerald-500" />}
          {state === "error" && <XCircle className="size-4 text-red-500" />}
        </div>
      </td>
    );
  };
  // the saved remarks, written next to the student name wherever the student is shown
  const remarkBadges = (st: any) => (
    <>
      {String(st?.free_category ?? "").trim() && <span className="ml-2 rounded-md bg-violet-100 px-2 py-0.5 text-[0.65rem] font-normal text-violet-700">Free: {String(st.free_category)}</span>}
      {String(st?.discount_category ?? "").trim() && <span className="ml-2 rounded-md bg-amber-100 px-2 py-0.5 text-[0.65rem] font-normal text-amber-700">Discount: {String(st.discount_category)}</span>}
    </>
  );

  return (
    <main className="flex flex-col gap-3 p-5">
      {/* Title row */}
      <section className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-navy">Student Fee Status</h1>
          <p className="text-sm text-brand">Check fee status of any student across all campuses.</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative">
            <button
              type="button"
              onClick={() => setDlMenu(!dlMenu)}
              disabled={dlBusy}
              className="flex items-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-xs font-medium text-white shadow-sm hover:opacity-90 disabled:opacity-60"
            >
              <Download className="size-4" /> {dlBusy ? "Preparing list..." : "Download Pending Students List"} <ChevronDown className="size-4" />
            </button>
            {dlMenu && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setDlMenu(false)} />
                <div className="absolute right-0 top-12 z-20 w-56 overflow-hidden rounded-lg border border-slate-200 bg-white text-xs text-navy shadow-lg">
                  <button
                    type="button"
                    className="block w-full px-4 py-2.5 text-left hover:bg-blue-50"
                    onClick={() => {
                      setDlMenu(false);
                      downloadPendingList("xlsx");
                    }}
                  >
                    Download as Excel (.xlsx)
                  </button>
                  <button
                    type="button"
                    className="block w-full border-t border-slate-100 px-4 py-2.5 text-left hover:bg-blue-50"
                    onClick={() => {
                      setDlMenu(false);
                      downloadPendingList("csv");
                    }}
                  >
                    Download as CSV (.csv)
                  </button>
                </div>
              </>
            )}
          </div>
          <div className={box + " min-w-52 shadow-sm"}>
            <Calendar className="size-4 text-brand" />
            {now ? now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", year: "numeric" }) : ""}
          </div>
        </div>
      </section>

      {/* Search row */}
      <section className={card + " relative"}>
        <div className="grid grid-cols-[1.5fr_1fr_0.9fr_1fr_auto] items-center gap-3">
          <div className={box}>
            <Search className="size-4 text-brand" />
            <input
              className="w-full bg-transparent text-xs outline-none"
              placeholder="Search by Student ID, Name or Roll No..."
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && runSearch()}
            />
          </div>
          <div className={box}>
            <Building2 className="size-5 text-brand" />
            <div className="w-full">
              <span className="block text-[0.6rem] text-muted">Select Campus</span>
              <select className="w-full bg-transparent text-xs outline-none" value={fCampus} onChange={(e) => { setFCampus(e.target.value); setFSection(""); }}>
                <option value="">All Campuses</option>
                {campusList.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
              </select>
            </div>
          </div>
          <div className={box}>
            <GraduationCap className="size-5 text-brand" />
            <div className="w-full">
              <span className="block text-[0.6rem] text-muted">Class</span>
              <select className="w-full bg-transparent text-xs outline-none" value={fClass} onChange={(e) => { setFClass(e.target.value); setFSection(""); }}>
                <option value="">All Classes</option>
                {GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
          </div>
          <div className={box}>
            <Users className="size-5 text-brand" />
            <div className="w-full">
              <span className="block text-[0.6rem] text-muted">Section</span>
              <select className="w-full bg-transparent text-xs outline-none" value={fSection} onChange={(e) => setFSection(e.target.value)}>
                <option value="">All Sections</option>
                {sectionOptions.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
          <button type="button" onClick={runSearch} className="flex items-center justify-center gap-2 rounded-lg bg-brand px-8 py-3.5 text-sm font-medium text-white hover:opacity-90">
            <Search className="size-4" /> Search
          </button>
        </div>

        {results !== null && (
          <div className="mt-3 max-h-64 overflow-y-auto rounded-lg border border-slate-200">
            {results.length === 0 && <div className="p-3 text-center text-xs text-muted">No students found. Try different options.</div>}
            {results.map((s) => (
              <button key={s.id} type="button" onClick={() => pick(s)} className="flex w-full items-center justify-between gap-3 border-b border-slate-100 px-3 py-2 text-left text-xs hover:bg-blue-50">
                <span className="text-navy">{nameOf(s)}{remarkBadges(s)}</span>
                <span className="text-muted">
                  {gradeNumber(s.grade) ? "Class " + gradeNumber(s.grade) : ""} {s.section ? "- " + s.section : ""} {rollOf(s) ? "| Roll " + rollOf(s) : ""} {s.campus ? "| " + s.campus : ""}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {!student ? (
        <section className="flex flex-col gap-3">
          {/* Fee categories: the student's monthly fee compared with the Fee Structure */}
          <div className={card + " flex flex-col gap-3"}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-navy">Fee Categories</h2>
                <p className="text-xs text-brand">
                  {fCampus || "All Campuses"} | {fClass || "All Classes"} | {fSection ? "Section " + fSection : "All Sections"}
                </p>
                <p className="text-xs text-muted">
                  Full Fee = the student pays the Fee Structure fee. Discounted = the student pays less than the Fee Structure fee. Free = free student. Not set = the student fee or the class fee is not set.
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
              <button type="button" onClick={downloadCategoryList} className="flex shrink-0 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs text-navy hover:bg-blue-50">
                <Download className="size-4 text-brand" /> Download List
              </button>
              <button type="button" onClick={printCategoryList} className="flex shrink-0 items-center gap-2 rounded-lg bg-brand px-4 py-2 text-xs font-medium text-white hover:opacity-90">
                <Printer className="size-4" /> Print
              </button>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-3">
              {CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCat(c)}
                  className={"rounded-xl border p-3 text-left " + catStyle[c] + (cat === c ? " ring-2 ring-brand" : " opacity-80 hover:opacity-100")}
                >
                  <span className="block text-xs">{c}</span>
                  <b className="block text-2xl">{loading ? "-" : catCount(c)}</b>
                  <span className="text-[0.65rem]">students</span>
                </button>
              ))}
            </div>
            {dcError && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">{dcError}</p>}
            <div className="max-h-96 overflow-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-blue-50">
                  <tr>
                    {["#", "Student Name", "Father Name", "Class", "Campus", ...(cat === "Free" ? ["Free Category", "Remarks"] : ["Student Fee", "Fee Structure"]), ...(cat === "Discounted" ? ["Discount", "Discount Category", "Remarks"] : [])].map((h) => (
                      <th key={h} className="whitespace-nowrap px-2 py-2 font-normal text-brand">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {catList.length === 0 && (
                    <tr><td colSpan={10} className="p-5 text-center text-muted">{loading ? "Loading..." : "No students in this category."}</td></tr>
                  )}
                  {catList.map((x, i) => (
                    <tr key={x.s.id} className="border-b border-slate-100">
                      <td className="px-2 py-1.5 text-navy">{i + 1}</td>
                      <td className="px-2 py-1.5 text-navy">{nameOf(x.s)}</td>
                      <td className="px-2 py-1.5 text-brand">{fatherOf(x.s) || "-"}</td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-brand">{normGrade(x.s.grade) || "-"}{x.s.section ? " - " + x.s.section : ""}</td>
                      <td className="px-2 py-1.5 text-brand">{campusLabel(x.s.campus)}</td>
                      {cat !== "Free" && <td className="px-2 py-1.5 text-navy">{x.fee > 0 ? money(x.fee) : "-"}</td>}
                      {cat !== "Free" && <td className="px-2 py-1.5 text-brand">{x.base > 0 ? money(x.base) : "-"}</td>}
                      {cat === "Discounted" && <td className="px-2 py-1.5 font-medium text-amber-700">{money(x.base - x.fee)}</td>}
                      {cat === "Discounted" && remarkCell(x.s, "discount_category", DISCOUNT_HEADS)}
                      {cat === "Discounted" && remarkCell(x.s, "discount_remarks")}
                      {cat === "Free" && remarkCell(x.s, "free_category", FREE_HEADS)}
                      {cat === "Free" && remarkCell(x.s, "free_remarks")}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Fees of one month that were received in another month */}
          <div className={card + " flex flex-col gap-3"}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-navy">Fees Received by Month</h2>
                <p className="text-xs text-brand">
                  {fCampus || "All Campuses"} | {fClass || "All Classes"} | {fSection ? "Section " + fSection : "All Sections"}
                </p>
                <p className="text-xs text-muted">
                  Choose the month the fee belongs to and the month the money was received. For example: the September fees that were received in December.
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={downloadReceivedList}
                disabled={rcvRows.length === 0}
                className="flex shrink-0 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs text-navy hover:bg-blue-50 disabled:opacity-50"
              >
                <Download className="size-4 text-brand" /> Download List
              </button>
              <button
                type="button"
                onClick={printReceivedList}
                disabled={rcvRows.length === 0}
                className="flex shrink-0 items-center gap-2 rounded-lg bg-brand px-4 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
              >
                <Printer className="size-4" /> Print
              </button>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className={box}>
                <Calendar className="size-5 text-brand" />
                <div className="w-full">
                  <span className="block text-[0.6rem] text-muted">Fee of the month</span>
                  <select className="w-full bg-transparent text-xs outline-none" value={feeMonth} onChange={(e) => setFeeMonth(e.target.value)}>
                    <option value="">Select month</option>
                    {feeMonthOptions.map((m) => <option key={m} value={m}>{ymLabel(m)}</option>)}
                  </select>
                </div>
              </div>
              <div className={box}>
                <Calendar className="size-5 text-brand" />
                <div className="w-full">
                  <span className="block text-[0.6rem] text-muted">Received in the month</span>
                  <select className="w-full bg-transparent text-xs outline-none" value={rcvMonth} onChange={(e) => setRcvMonth(e.target.value)}>
                    <option value="">Select month</option>
                    {rcvMonthOptions.map((m) => <option key={m} value={m}>{ymLabel(m)}</option>)}
                  </select>
                </div>
              </div>
              <div className={box}>
                <BookOpen className="size-5 text-brand" />
                <div className="w-full">
                  <span className="block text-[0.6rem] text-muted">Fee type</span>
                  <select className="w-full bg-transparent text-xs outline-none" value={rcvType} onChange={(e) => setRcvType(e.target.value)}>
                    <option value="">All fee types</option>
                    {rcvTypeOptions.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
              </div>
            </div>

            {!feeMonth || !rcvMonth ? (
              <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-muted">
                {loading ? "Loading..." : "Select both months to see the fees."}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-xl border border-blue-200 bg-blue-50 p-3">
                    <span className="block text-xs text-brand">{ymLabel(feeMonth)} fees received in {ymLabel(rcvMonth)}</span>
                    <b className="block text-2xl text-brand">{rcvRows.length}</b>
                    <span className="text-[0.65rem] text-brand">payments</span>
                  </div>
                  <div className="rounded-xl border border-violet-200 bg-violet-50 p-3">
                    <span className="block text-xs text-violet-700">Students</span>
                    <b className="block text-2xl text-violet-700">{rcvStudents}</b>
                    <span className="text-[0.65rem] text-violet-700">students paid</span>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                    <span className="block text-xs text-emerald-700">Amount received</span>
                    <b className="block text-2xl text-emerald-700">{money(rcvTotal)}</b>
                    <span className="text-[0.65rem] text-emerald-700">in {ymLabel(rcvMonth)}</span>
                  </div>
                </div>
                <div className="max-h-96 overflow-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-blue-50">
                      <tr>
                        {["#", "Student Name", "Father Name", "Class", "Campus", "Fee Type", "Fee Amount", "Paid Amount", "Payment Date", "Status"].map((h) => (
                          <th key={h} className="whitespace-nowrap px-2 py-2 font-normal text-brand">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rcvRows.length === 0 && (
                        <tr><td colSpan={10} className="p-5 text-center text-muted">No {ymLabel(feeMonth)} fees were received in {ymLabel(rcvMonth)}.</td></tr>
                      )}
                      {rcvRows.map(({ r, s }, i) => {
                        const st = statusOf(r);
                        return (
                          <tr key={r.id ?? i} className="border-b border-slate-100">
                            <td className="px-2 py-1.5 text-navy">{i + 1}</td>
                            <td className="px-2 py-1.5 text-navy">{s ? nameOf(s) : String(r.student_name || "-")}</td>
                            <td className="px-2 py-1.5 text-brand">{s ? fatherOf(s) || "-" : "-"}</td>
                            <td className="whitespace-nowrap px-2 py-1.5 text-brand">{normGrade(s?.grade ?? r.grade) || "-"}{s?.section ? " - " + s.section : ""}</td>
                            <td className="px-2 py-1.5 text-brand">{campusLabel(r.campus || s?.campus)}</td>
                            <td className="px-2 py-1.5 text-brand">{paymentTypeLabel(r.fee_type)}</td>
                            <td className="px-2 py-1.5 text-brand">{money(amountOf(r))}</td>
                            <td className="px-2 py-1.5 font-medium text-emerald-700">{money(paidOf(r))}</td>
                            <td className="whitespace-nowrap px-2 py-1.5 text-brand">{r.paid_date ? fmtDate(String(r.paid_date)) : "-"}</td>
                            <td className="px-2 py-1.5"><span className={"rounded-md px-2 py-0.5 " + statusPill(st)}>{st}</span></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          <div className={card + " flex items-start justify-between gap-3"}>
            <div>
              <h2 className="text-base font-semibold text-navy">Fee Collection Register</h2>
              <p className="text-xs text-brand">
                {fCampus || "All Campuses"} | {fClass || "All Classes"} | {fSection ? "Section " + fSection : "All Sections"}
              </p>
              <p className="text-xs text-muted">
                One register for every class and section. Each month box shows all the fees received that month, added together, on top and the date of the last payment below. Search for a student above to see one student&apos;s fee status.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-navy">
                Year
                <select className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs outline-none" value={regYear} onChange={(e) => setRegYear(Number(e.target.value))}>
                  {[baseYear - 3, baseYear - 2, baseYear - 1, baseYear, baseYear + 1].map((y) => <option key={y} value={y}>{registerYearLabel(y)}</option>)}
                </select>
              </label>
              <button
                type="button"
                onClick={printRegister}
                disabled={!register || register.registers.length === 0}
                className="flex items-center gap-2 rounded-lg bg-brand px-5 py-2.5 text-xs font-medium text-white shadow-sm hover:opacity-90 disabled:opacity-60"
              >
                <Printer className="size-4" /> Print All Registers
              </button>
            </div>
          </div>

          {cwError && <div className={card + " text-center text-sm text-red-600"}>{cwError}</div>}
          {!cwError && !register && <div className={card + " p-12 text-center text-sm text-muted"}>Loading...</div>}
          {register && register.registers.length === 0 && (
            <div className={card + " p-12 text-center text-sm text-muted"}>No students found for the selected Campus / Class / Section.</div>
          )}

          {register?.registers.map((r) => (
            <div key={r.key} className="overflow-hidden rounded-xl border border-blue-300 bg-[#fbfcff] p-4 shadow-sm">
              <div className="mb-3 text-center">
                <h3 className="text-lg font-bold text-navy">Fee Collection Register</h3>
                <div className="mt-1 flex items-center justify-between gap-3 text-sm font-semibold text-navy">
                  <span>Year: {register.yearLabel}</span>
                  <span>Class: {r.title}</span>
                  <span>
                    {r.students.length} student{r.students.length === 1 ? "" : "s"} | Collected: <b className="text-emerald-600">{money(r.collected)}</b>
                  </span>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="border-l border-t border-blue-400 text-xs text-navy" style={{ minWidth: 1400, borderCollapse: "separate", borderSpacing: 0 }}>
                  <thead>
                    <tr className="bg-blue-100">
                      <th className={regTh + " sticky z-10 bg-blue-100"} style={{ left: 0, width: 44, minWidth: 44 }}>S.No</th>
                      <th className={regTh + " sticky z-10 bg-blue-100"} style={{ left: 44, width: 76, minWidth: 76 }}>Adm. No</th>
                      <th className={regTh + " sticky z-10 bg-blue-100"} style={{ left: 120, width: 140, minWidth: 140 }}>Student Name</th>
                      {register.months.map((m) => <th key={m} className={regTh} style={{ minWidth: 96 }}>{m.slice(0, 3)}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {r.students.map((st) => (
                      <tr key={st.id} className="bg-white hover:bg-blue-50">
                        <td className={regTd + " sticky z-10 bg-white text-center"} style={{ left: 0 }}>{st.serial}</td>
                        <td className={regTd + " sticky z-10 bg-white text-center"} style={{ left: 44 }}>{st.admissionNo}</td>
                        <td className={regTd + " sticky z-10 whitespace-nowrap bg-white"} style={{ left: 120 }}>{st.name}</td>
                        {st.cells.map((c, i) => (
                          <td key={i} className="border-b border-r border-blue-300 p-0">
                            <div className="h-5 overflow-hidden whitespace-nowrap border-b border-blue-200 text-center text-[11px] font-semibold leading-5 text-emerald-700">{c.amount > 0 ? Math.round(c.amount).toLocaleString("en-US") : c.na ? <span className="font-normal text-slate-400">N/A</span> : c.dateText === "Free" ? <span className="text-violet-700">Free</span> : ""}</div>
                            <div className="h-5 overflow-hidden whitespace-nowrap text-center text-[10px] leading-5 text-navy">{c.dateText === "Free" && !(c.amount > 0) ? "" : c.dateText}</div>
                          </td>
                        ))}
                      </tr>
                    ))}
                    <tr className="h-8 bg-slate-100 font-semibold">
                      <td colSpan={3} className={regTd + " sticky z-10 bg-slate-100"} style={{ left: 0 }}>Total collected</td>
                      {r.monthTotals.map((t, i) => (
                        <td key={i} className={regTd + " text-center text-emerald-700"}>{t > 0 ? Math.round(t).toLocaleString("en-US") : ""}</td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          ))}

          {register && register.registers.length > 0 && (
            <div className={card + " flex items-center justify-between text-sm"}>
              <span className="text-navy">Total collected in {register.yearLabel} (all registers shown)</span>
              <b className="text-emerald-600">{money(register.collected)}</b>
            </div>
          )}
        </section>
      ) : (
        <>
          {/* Student card */}
          <section className="grid grid-cols-[1.1fr_1fr_auto] items-center gap-4 rounded-xl bg-white p-4 shadow-sm">
            <div className="flex items-center gap-4">
              <div className="grid size-20 shrink-0 place-items-center rounded-full bg-blue-100 text-brand">
                <User className="size-10" />
              </div>
              <div className="text-sm text-brand">
                <b className="block text-2xl font-bold text-brand">{nameOf(student)}{remarkBadges(student)}</b>
                <span>Class {gradeNumber(student.grade) || "-"}  -  Section {student.section || "-"}  |  Roll No: {rollOf(student) || "-"}</span>
                <span className="block">
                  Student ID: {String(student.id).slice(0, 8)}   &nbsp; Father Name: {fatherOf(student) || "-"}
                </span>
              </div>
            </div>
            <div className="border-l border-slate-200 pl-6 text-sm">
              <p className="flex items-center gap-3 py-1"><Building2 className="size-5 text-brand" /><span className="text-navy">Campus:</span><span className="text-brand">{campusLabel(student.campus)}</span></p>
              <p className="flex items-center gap-3 py-1"><Phone className="size-5 text-brand" /><span className="text-navy">Contact:</span><span className="text-brand">{String(student.phone || "-")}</span></p>
            </div>
            <Link href="/students" className="flex items-center gap-2 rounded-lg border border-slate-300 bg-sky-50 px-5 py-3 text-xs text-brand">
              <ArrowLeft className="size-4" /> Back to Students
            </Link>
          </section>

          <section>
            {/* Fee details */}
            <div className={card + " flex flex-col gap-3"}>
              {/* tabs */}
              <div className="flex items-center gap-3">
                {[
                  { k: "status", t: "Fee Status", icon: Calendar },
                  { k: "history", t: "Payment History", icon: History },
                  { k: "ledger", t: "Ledger", icon: BookOpen },
                ].map((x) => (
                  <button
                    key={x.k}
                    type="button"
                    onClick={() => setTab(x.k as any)}
                    className={"flex items-center gap-2 rounded-lg px-5 py-2.5 text-xs font-medium " + (tab === x.k ? "bg-brand text-white" : "text-brand hover:bg-blue-50")}
                  >
                    <x.icon className="size-4" /> {x.t}
                  </button>
                ))}
                <button type="button" onClick={printLatestReceipt} className="ml-auto flex items-center gap-2 rounded-lg bg-brand px-5 py-2.5 text-xs font-medium text-white hover:opacity-90">
                  <Printer className="size-4" /> Print Receipt
                </button>
              </div>

              {/* summary cards */}
              <div className="grid grid-cols-4 gap-3">
                <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                  <CheckCircle2 className="size-10 shrink-0 text-emerald-500" />
                  <div>
                    <span className="text-xs text-brand">Total Paid</span>
                    <b className="block text-xl text-brand">{show(money(totalPaid))}</b>
                    <small className="text-[0.65rem] text-brand">({paidCount} installments)</small>
                  </div>
                </div>
                <div className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4">
                  <XCircle className="size-10 shrink-0 text-red-500" />
                  <div>
                    <span className="text-xs text-brand">Total Pending</span>
                    <b className="block text-xl text-red-500">{show(money(totalPending))}</b>
                    <small className="text-[0.65rem] text-brand">({pendingCount} installments)</small>
                  </div>
                </div>
                <div className="flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-blue-500 text-white"><Database className="size-5" /></span>
                  <div>
                    <span className="text-xs text-brand">Total Installments</span>
                    <b className="block text-xl text-brand">{studentFees.length}</b>
                    <small className="text-[0.65rem] text-brand">(Paid: {paidCount}  |  Pending: {pendingCount})</small>
                  </div>
                </div>
                <div className="flex items-center gap-3 rounded-xl border border-violet-200 bg-violet-50 p-4">
                  <Building2 className="size-10 shrink-0 text-violet-600" />
                  <div className="text-[0.7rem] text-violet-700">
                    <span className="block text-xs">Campus-wise Payment</span>
                    <span className="block">{mainCampus ? campusLabel(mainCampus.name) : campusLabel(student.campus)}</span>
                    <span className="text-emerald-600">Paid: {mainCampus?.paid ?? 0}</span>  |  <span className="text-red-500">Pending: {mainCampus?.pending ?? 0}</span>
                  </div>
                </div>
              </div>

              {/* tables */}
              {tab === "status" && (
                <div className="rounded-xl border border-slate-200 p-3">
                  <h3 className="mb-2 flex items-center gap-2 text-base font-semibold text-navy">
                    <Calendar className="size-5 text-brand" /> Fee Status by Month <span className="text-sm font-normal text-brand">({feeCampus || "All Campuses"})</span>
                  </h3>
                  <div className="max-h-107.5 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-blue-50">
                        <tr>{["Month", "Fee Amount", "Payment Status", "Paid Amount", "Campus", "Payment Date", "Payment Type", "Action"].map((h) => <th key={h} className="px-2 py-2 font-normal text-brand">{h}</th>)}</tr>
                      </thead>
                      <tbody>
                        {rows.length === 0 && <tr><td colSpan={8} className="p-5 text-center text-muted">No fee records for this student yet.</td></tr>}
                        {rows.map((r) => {
                          const st = statusOf(r);
                          return (
                            <tr key={r.id} className="border-b border-slate-100">
                              <td className="px-2 py-2 text-navy">{monthLabel(r)}</td>
                              <td className="px-2 py-2 text-brand">{money(amountOf(r))}</td>
                              <td className="px-2 py-2"><span className={"rounded-md px-3 py-1 " + statusPill(st)}>{st}</span></td>
                              <td className="px-2 py-2 text-brand">{money(paidOf(r))}</td>
                              <td className="px-2 py-2 text-brand">{campusLabel(r.campus || student.campus)}</td>
                              <td className="px-2 py-2 text-brand">{r.paid_date ? fmtDate(String(r.paid_date)) : "-"}</td>
                              <td className="px-2 py-2 text-brand">{paymentTypeLabel(r.fee_type)}</td>
                              <td className="px-2 py-2">
                                <button type="button" onClick={() => setView(r)} className="flex items-center gap-1 rounded-md bg-sky-100 px-3 py-1 text-brand">
                                  <Eye className="size-3.5" /> View
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {tab === "history" && (
                <div className="rounded-xl border border-slate-200 p-3">
                  <h3 className="mb-2 flex items-center gap-2 text-base font-semibold text-navy"><History className="size-5 text-brand" /> Payment History</h3>
                  <table className="w-full text-left text-xs">
                    <thead className="bg-blue-50">
                      <tr>{["Payment Date", "Fee", "Paid Amount", "Method", "Campus", "Receipt No.", "Action"].map((h) => <th key={h} className="px-2 py-2 font-normal text-brand">{h}</th>)}</tr>
                    </thead>
                    <tbody>
                      {history.length === 0 && <tr><td colSpan={7} className="p-5 text-center text-muted">No payments yet.</td></tr>}
                      {history.map((r) => (
                        <tr key={r.id} className="border-b border-slate-100">
                          <td className="px-2 py-2 text-navy">{r.paid_date ? fmtDate(String(r.paid_date)) : "-"}</td>
                          <td className="px-2 py-2 text-brand">{r.fee_type || "Fee"} ({monthLabel(r)})</td>
                          <td className="px-2 py-2 text-brand">{money(paidOf(r))}</td>
                          <td className="px-2 py-2 text-brand">{r.method || "-"}</td>
                          <td className="px-2 py-2 text-brand">{campusLabel(r.campus || student.campus)}</td>
                          <td className="px-2 py-2 text-brand">{r.receipt_no || "-"}</td>
                          <td className="px-2 py-2">
                            <button type="button" onClick={() => printReceipt(r)} className="flex items-center gap-1 rounded-md bg-sky-100 px-3 py-1 text-brand">
                              <Printer className="size-3.5" /> Receipt
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {tab === "ledger" && (
                <div className="rounded-xl border border-slate-200 p-3">
                  <h3 className="mb-2 flex items-center gap-2 text-base font-semibold text-navy"><BookOpen className="size-5 text-brand" /> Ledger</h3>
                  <table className="w-full text-left text-xs">
                    <thead className="bg-blue-50">
                      <tr>{["Date", "Description", "Charged", "Paid", "Balance"].map((h) => <th key={h} className="px-2 py-2 font-normal text-brand">{h}</th>)}</tr>
                    </thead>
                    <tbody>
                      {ledger.length === 0 && <tr><td colSpan={5} className="p-5 text-center text-muted">No records yet.</td></tr>}
                      {ledger.map(({ r, balance }) => (
                        <tr key={r.id} className="border-b border-slate-100">
                          <td className="px-2 py-2 text-navy">{dateOf(r) ? fmtDate(dateOf(r)) : "-"}</td>
                          <td className="px-2 py-2 text-brand">{r.fee_type || "Fee"} ({monthLabel(r)})</td>
                          <td className="px-2 py-2 text-brand">{money(amountOf(r))}</td>
                          <td className="px-2 py-2 text-emerald-600">{money(paidOf(r))}</td>
                          <td className="px-2 py-2 font-medium text-navy">{money(balance)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </>
      )}

      {/* View record */}
      {view && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-center">
              <h3 className="mr-auto text-base font-semibold text-navy">Fee Details</h3>
              <button type="button" onClick={() => setView(null)} aria-label="Close"><X className="size-5 text-muted" /></button>
            </div>
            <div className="flex flex-col text-xs">
              {[
                ["Month", monthLabel(view)],
                ["Fee Type", view.fee_type || "-"],
                ["Fee Amount", money(amountOf(view))],
                ["Paid Amount", money(paidOf(view))],
                ["Pending", money(pendingOf(view))],
                ["Status", statusOf(view)],
                ["Campus", campusLabel(view.campus || student?.campus)],
                ["Due Date", view.due_date ? fmtDate(String(view.due_date)) : "-"],
                ["Payment Date", view.paid_date ? fmtDate(String(view.paid_date)) : "-"],
                ["Method", view.method || "-"],
                ["Receipt No.", view.receipt_no || "-"],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 border-b border-slate-100 py-2 last:border-0">
                  <span className="text-muted">{k}</span>
                  <b className="text-right text-navy">{v}</b>
                </div>
              ))}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setView(null)} className="rounded-lg border border-slate-300 px-4 py-1.5 text-xs text-navy">Close</button>
              {paidOf(view) > 0 && (
                <button type="button" onClick={() => printReceipt(view)} className="flex items-center gap-1 rounded-lg bg-brand px-4 py-1.5 text-xs text-white">
                  <Printer className="size-3.5" /> Print Receipt
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}