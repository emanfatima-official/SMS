"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, FileText, Search, Printer, User, Building2, ChevronDown, Calendar } from "lucide-react";
import { supabase } from "@/components/supabaseClient";
import { GRADES, normGrade } from "@/components/gradeData";
import { campuses } from "@/components/campusData";
import { ensureFees } from "@/components/feeGenerator";
import { SPECIAL_DISCOUNT, isSpecial } from "@/components/feeRules";
import { useProfile } from "@/components/profileContext";
import { VoucherCard, VoucherData, useCurrentSession } from "@/components/FeeVoucher";
import { SchoolInfo, useSchoolInfo } from "@/components/useSchoolInfo";
import { summarizeMonthly } from "@/components/feeVoucherData";
import { reserveChallanNumbers } from "@/components/challanNumbers";

const TEMPLATES = ["School Fee Challan", "Tuition Fee Challan"];

const COPIES = [
  {
    title: "Copy 1 - Student Copy",
    head: "Instructions for Student:",
    border: "#93c5fd",
    bg: "#dbeafe",
    notes: ["Accept this challan with the total amount.", "Do not write anything on the challan.", "Keep the bank's receipt as proof of payment."],
  },
  {
    title: "Copy 2 - Student Copy",
    head: "Instructions for Student:",
    border: "#86efac",
    bg: "#dcfce7",
    notes: ["Keep this copy for your record.", "Do not lose this challan.", "Payment confirmation will be updated after bank verification."],
  },
  {
    title: "Copy 3 - School Copy",
    head: "Instructions for School:",
    border: "#c4b5fd",
    bg: "#ede9fe",
    notes: ["Keep this copy for school records.", "Attach with student's payment file.", "Verify and update payment status in system."],
  },
];

// Code 39 patterns: n = narrow, w = wide (bar, space, bar, ...)
const C39: Record<string, string> = {
  "0": "nnnwwnwnn", "1": "wnnwnnnnw", "2": "nnwwnnnnw", "3": "wnwwnnnnn", "4": "nnnwwnnnw",
  "5": "wnnwwnnnn", "6": "nnwwwnnnn", "7": "nnnwnnwnw", "8": "wnnwnnwnn", "9": "nnwwnnwnn",
  A: "wnnnnwnnw", B: "nnwnnwnnw", C: "wnwnnwnnn", D: "nnnnwwnnw", E: "wnnnwwnnn", F: "nnwnwwnnn",
  G: "nnnnnwwnw", H: "wnnnnwwnn", I: "nnwnnwwnn", J: "nnnnwwwnn", K: "wnnnnnnww", L: "nnwnnnnww",
  M: "wnwnnnnwn", N: "nnnnwnnww", O: "wnnnwnnwn", P: "nnwnwnnwn", Q: "nnnnnnwww", R: "wnnnnnwwn",
  S: "nnwnnnwwn", T: "nnnnwnwwn", U: "wwnnnnnnw", V: "nwwnnnnnw", W: "wwwnnnnnn", X: "nwnnwnnnw",
  Y: "wwnnwnnnn", Z: "nwwnwnnnn", "*": "nwnnwnwnn",
};

function Barcode({ value }: { value: string }) {
  const text = "*" + value.toUpperCase().replace(/[^0-9A-Z]/g, "") + "*";
  const rects: { x: number; w: number }[] = [];
  let x = 0;
  for (const ch of text) {
    const pat = C39[ch];
    if (!pat) continue;
    for (let i = 0; i < 9; i++) {
      const w = pat[i] === "w" ? 3 : 1;
      if (i % 2 === 0) rects.push({ x, w });
      x += w;
    }
    x += 1;
  }
  return (
    <svg viewBox={`0 0 ${x} 40`} preserveAspectRatio="none" style={{ width: 190, height: 38 }}>
      {rects.map((r, i) => (
        <rect key={i} x={r.x} y={0} width={r.w} height={40} fill="#111" />
      ))}
    </svg>
  );
}

const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
function below1000(n: number): string {
  const out: string[] = [];
  if (n >= 100) {
    out.push(ones[Math.floor(n / 100)] + " Hundred");
    n %= 100;
  }
  if (n >= 20) {
    out.push(tens[Math.floor(n / 10)] + (n % 10 ? " " + ones[n % 10] : ""));
  } else if (n > 0) {
    out.push(ones[n]);
  }
  return out.join(" ");
}
function inWords(n: number): string {
  n = Math.round(n);
  if (n <= 0) return "Rupees Zero Only";
  const parts: string[] = [];
  const m = Math.floor(n / 1000000);
  const t = Math.floor((n % 1000000) / 1000);
  const r = n % 1000;
  if (m) parts.push(below1000(m) + " Million");
  if (t) parts.push(below1000(t) + " Thousand");
  if (r) parts.push(below1000(r));
  return "Rupees " + parts.join(" ") + " Only";
}

function sameText(a: unknown, b: unknown) {
  return String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
}
function num(n: number) {
  return Math.round(n).toLocaleString("en-US");
}
function toISO(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function fmtDate(s: string) {
  const d = new Date(s + "T12:00:00");
  return isNaN(d.getTime()) ? "-" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}
function challanNo(id: string) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 1000000;
  return "FC" + new Date().getFullYear() + String(h).padStart(6, "0");
}
const pendingOf = (r: any) => Math.max(0, Number(r.amount || 0) - Number(r.paid_amount || 0));
// only the monthly fee is shown on this challan (a fee type of "Monthly Fee" or "Tuition Fee")
const isMonthly = (r: any) => /monthly|tuition/i.test(String(r.fee_type ?? ""));
// the month of a fee record, like "2026-12"
const monthKey = (r: any) => String(r.period || r.due_date || "").slice(0, 7);
const nameOf = (s: any) => String(s?.name ?? s?.full_name ?? s?.student_name ?? "Unnamed student");
const fatherOf = (s: any) => String(s?.father_name ?? s?.father ?? "");
const rollOf = (s: any) => String(s?.roll_number ?? s?.roll_no ?? "");

function fineMonthNames(rows: any[]) {
  const months = new Map<string, string>();
  const monthLabels = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  for (const row of rows || []) {
    const raw = [row?.fee_month, row?.month, row?.for_month, row?.month_name, row?.due_date, row?.date, row?.period]
      .find((v) => v !== null && v !== undefined && String(v).trim() !== "");
    if (!raw) continue;

    const value = String(raw).trim();
    let d: Date | null = null;

    if (/^\d{4}-\d{2}$/.test(value)) {
      const [y, m] = value.split("-");
      d = new Date(Number(y), Number(m) - 1, 1);
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      d = new Date(value + "T12:00:00");
    } else if (/^\d{4}\/\d{2}(\/\d{2})?$/.test(value)) {
      const [y, m, day] = value.split(/[\/]/);
      d = new Date(Number(y), Number(m) - 1, Number(day || 1));
    } else if (/^[A-Za-z]{3,9}\s*\d{4}$/i.test(value)) {
      d = new Date(value + " 1");
    } else if (/^[A-Za-z]{3,9}$/i.test(value)) {
      const mon = monthLabels.findIndex((m) => m.toLowerCase() === value.slice(0, 3).toLowerCase());
      if (mon >= 0) {
        d = new Date(new Date().getFullYear(), mon, 1);
      }
    } else if (/\d{4}/.test(value)) {
      d = new Date(value);
    }

    if (!d || Number.isNaN(d.getTime())) continue;

    const key = `${d.getFullYear()}-${d.getMonth()}`;
    if (!months.has(key)) {
      months.set(key, `${monthLabels[d.getMonth()]} ${d.getFullYear()}`);
    }
  }

  return Array.from(months.values()).sort((a, b) => {
    const [ma, ya] = a.split(" ");
    const [mb, yb] = b.split(" ");
    const da = new Date(Number(ya), monthLabels.indexOf(ma), 1);
    const db = new Date(Number(yb), monthLabels.indexOf(mb), 1);
    return da.getTime() - db.getTime();
  }).join(", ");
}

// Today's date (like: Wednesday, 14 October 2026)
function DateNow() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 60000); // so the date changes after midnight
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);
  const date = now
    ? now.toLocaleDateString("en-US", { weekday: "long" }) + ", " + now.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
    : "";
  return (
    <div className="flex shrink-0 items-center gap-2 whitespace-nowrap text-sm text-slate-700">
      <Calendar className="size-5 text-brand" /> {date}
    </div>
  );
}

const campusList = campuses.filter((c) => !/^\s*all\b/i.test(c.name));

// the database returns at most 1000 rows per request, so read the table page by page
async function fetchAll(table: string): Promise<any[]> {
  const all: any[] = [];
  for (let p = 0; p < 100; p++) {
    const { data, error } = await supabase.from(table).select("*").order("id").range(p * 1000, p * 1000 + 999);
    if (error) {
      console.log(error);
      break;
    }
    all.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return all;
}

interface ChallanInfo {
  no: string;
  name: string;
  reg: string;
  roll: string;
  gradeNo: string;
  father: string;
  dueDate: string;
  campusLabel: string;
  heads: { name: string; amount: number }[];
  total: number;
  special: boolean;
   category: string;
  concession: number;
  fineMonths: string; // <-- naya
}
// One student's challan: the copies are printed side by side (Bank, Student, School)
function ChallanCopies({ d, copies, id }: { d: ChallanInfo; copies: number; id?: string }) {
  const shown = COPIES.slice(0, copies);
  return (
    <div id={id} className="grid gap-4" style={{ gridTemplateColumns: `repeat(${copies}, minmax(0, 1fr))` }}>
      {shown.map((c) => (
        <div key={c.title} className="overflow-hidden rounded-xl bg-white" style={{ border: `2px solid ${c.border}` }}>
          <div className="px-3 py-2 text-sm font-semibold text-navy" style={{ background: c.bg }}>{c.title}</div>
          <div className="p-3">
            <div className="flex items-center gap-3 border-b border-slate-200 pb-2">
              <div className="grid size-14 shrink-0 place-items-center rounded-full bg-blue-100 text-xs font-bold text-brand">MMHS</div>
              <div>
                <b className="block text-sm text-navy">Muslim Model High School Pattoki</b>
                {d.campusLabel && <i className="block text-[0.7rem] text-brand">{d.campusLabel}</i>}
                <i className="block text-[0.65rem] text-brand">Knowledge | Discipline | Success</i>
              </div>
            </div>

            <h4 className="my-2 text-center text-base font-bold text-navy">FEE CHALLAN</h4>
            <table className="w-full text-[0.72rem] text-navy">
              <tbody>
                {[
                  ["Challan No.", d.no],
                  ["Student Name", d.name],
                  ["Registration No", d.reg],
                  ["Roll No", d.roll],
                  ["Class", d.gradeNo],
                  ["Father Name", d.father],
                  ["Due Date", fmtDate(d.dueDate)],
                ].map(([k, v]) => (
                  <tr key={String(k)}>
                    <td className="w-24 py-0.5">{k}</td>
                    <td className="w-3">:</td>
                    <td>{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <table className="mt-2 w-full border border-blue-300 text-[0.72rem] text-navy">
              <thead>
                <tr className="bg-blue-100">
                  <th className="w-10 border border-blue-300 px-1 py-0.5 text-left font-semibold">S.No.</th>
                  <th className="border border-blue-300 px-1 py-0.5 text-left font-semibold">Fee Head</th>
                  <th className="border border-blue-300 px-1 py-0.5 text-right font-semibold">Amount (Rs.)</th>
                </tr>
              </thead>
              <tbody>
                {d.heads.map((h, i) => (
                  <tr key={h.name}>
                    <td className="border border-blue-200 px-1 py-0.5 text-center">{i + 1}</td>
                    <td className="border border-blue-200 px-1 py-0.5">{h.name}</td>
                    <td className="border border-blue-200 px-1 py-0.5 text-right">{num(h.amount)}</td>
                  </tr>
                ))}
                <tr className="bg-blue-100 font-semibold">
                  <td className="border border-blue-300 px-1 py-0.5" />
                  <td className="border border-blue-300 px-1 py-0.5">Total Amount</td>
                  <td className="border border-blue-300 px-1 py-0.5 text-right">{num(d.total)}</td>
                </tr>
              </tbody>
            </table>
            <p className="mt-1 text-center text-[0.62rem] text-navy">({inWords(d.total)})</p>

            {d.special && (
              <div className="mt-2 rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-center text-[0.68rem] font-semibold text-emerald-700">
                Special Category Student ({d.category}) - Concession Rs {num(d.concession)}
                <div className="text-[0.58rem] font-normal">The concession is already adjusted in the fees above.</div>
              </div>
            )}

            <div className="mt-2 flex flex-col items-center">
              <Barcode value={d.no} />
              <b className="text-[0.7rem] text-navy">{d.no}</b>
            </div>

            <div className="mt-2 flex items-end justify-between gap-3">
              <div className="text-[0.6rem] text-navy">
                <b>{c.head}</b>
                <ul className="mt-0.5 list-disc pl-3 text-brand">
                  {c.notes.map((n) => <li key={n}>{n}</li>)}
                </ul>
              </div>
              <div className="shrink-0 border-t border-slate-500 pt-0.5 text-center text-[0.6rem] italic text-navy" style={{ width: 90 }}>
                Authorized Signature
              </div>
            </div>

            {d.fineMonths ? <div className="mt-2 text-center text-[0.75rem] font-bold text-navy">Fine for: {d.fineMonths}</div> : null} {/* <-- naya */}
          </div>
        </div>
      ))}
    </div>
  );
}

const VOUCHER_LABELS = ["Bank Copy", "Student Copy", "School Copy"];

// Cut line between two vouchers
function CutLine() {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        color: "#64748b",
        fontSize: 11,
        lineHeight: 1,
        breakInside: "avoid",
      }}
    >
      <span style={{ fontSize: 14 }}>✂</span>
      <div style={{ flex: 1, borderTop: "1.5px dashed #64748b" }} />
      <span style={{ fontSize: 9, letterSpacing: 0.5 }}>CUT HERE</span>
      <div style={{ flex: 1, borderTop: "1.5px dashed #64748b" }} />
    </div>
  );
}

// One student's voucher: the copies are printed one below the other (A4 portrait)
function VoucherCopies({ d, copies, id, school, session }: { d: VoucherData; copies: number; id?: string; school: SchoolInfo; session: string }) {
  const labels = copies === 1 ? ["Student Copy"] : VOUCHER_LABELS.slice(0, copies);
  return (
        <div id={id} style={{ display: "grid", gap: 14 }}>
      {labels.map((l, i) => (
        <div key={l} style={{ display: "grid", gap: 10 }}>
          <VoucherCard data={d} school={school} session={session} label={l} />
          {i < labels.length - 1 && <CutLine />}
        </div>
      ))}
    </div>
  );
}

// Challan of every student in the list (one challan per student). Students without a pending monthly fee are skipped.
function buildBulk(list: any[], fees: any[], dueOverride: string) {
  const byId = new Map<string, any[]>();
  const byName = new Map<string, any[]>();
  fees.forEach((r) => {
    if (!isMonthly(r) || pendingOf(r) <= 0) return;
    if (r.student_id) {
      const k = String(r.student_id);
      byId.set(k, [...(byId.get(k) || []), r]);
    } else {
      const k = String(r.student_name ?? "").trim().toLowerCase();
      byName.set(k, [...(byName.get(k) || []), r]);
    }
  });

  const items: VoucherData[] = [];
  let skipped = 0;
  list.forEach((s) => {
    const rows = [
      ...(byId.get(String(s.id ?? "")) || []),
      ...(byName.get(nameOf(s).trim().toLowerCase()) || []).filter((r) => !r.roll_no || sameText(r.roll_no, rollOf(s))),
    ];
       const total = rows.reduce((t, r) => t + pendingOf(r), 0);
    // a challan is made only if the fee of THIS month is still pending
    const curMonth = toISO(new Date()).slice(0, 7);
    if (total <= 0 || !rows.some((r) => monthKey(r) === curMonth)) {
      skipped++;
      return;
    }
    const dues = rows.map((r) => String(r.due_date || "").slice(0, 10)).filter(Boolean).sort();
    const category = String(s.special_category ?? "");
    const sum = summarizeMonthly(rows);
    items.push({
      no: "", // filled in by printClass from the database counter
      registrationno: String(s.registration_number ?? ""),
      campus: String(s.campus ?? ""),
      rollNo: rollOf(s) || "-",
      studentName: nameOf(s),
      fatherName: fatherOf(s) || "-",
      className: normGrade(s.grade) || "-",
      section: String(s.section ?? ""),
      dueDate: dueOverride || dues[0] || toISO(new Date()),
      feeMonth: sum.feeMonth,
      feeMonthName: sum.feeMonthName,
      tuitionFee: sum.tuitionFee,
      pendingMonthNames: sum.pendingMonthNames,
      dueAmount: sum.dueAmount,
      arrears: 0,
      total,
      special: isSpecial(category) ? { category, concession: Number(s.concession) || SPECIAL_DISCOUNT } : null,
    });
  });
  return { items, skipped };
}

export default function GenerateChallan() {
  const [students, setStudents] = useState<any[]>([]);
  const [fees, setFees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [listOpen, setListOpen] = useState(false);
  const [studentId, setStudentId] = useState("");
  const [template, setTemplate] = useState(TEMPLATES[0]);
    const [copies, setCopies] = useState(1);
  // the due date printed on the challans: by default the 10th of this month, and the user can change it
  const [dueInput, setDueInput] = useState(() => {
    const n = new Date();
    return toISO(new Date(n.getFullYear(), n.getMonth(), 10));
  });

  // print the challans of a whole class
    // the whole-class print starts on the user's own campus (a campus user can still choose another campus)
  const { isAdmin, campus: myCampus } = useProfile();
  const [bkCampusSel, setBkCampusSel] = useState<string | null>(null);
  const bkCampus = bkCampusSel ?? (isAdmin ? "" : myCampus);
  const setBkCampus = (v: string) => setBkCampusSel(v);
  const [bkClass, setBkClass] = useState("");
  const [bkSection, setBkSection] = useState("");
  const [bkCopies, setBkCopies] = useState(1);
  const [bkBusy, setBkBusy] = useState("");
  const [bkItems, setBkItems] = useState<VoucherData[] | null>(null);
  const [bkMsg, setBkMsg] = useState("");
  // the voucher number of the student that was printed last (from the database counter)
  const [issuedNo, setIssuedNo] = useState("");
  // loaded once here and passed to every voucher (a class print can have hundreds)
  const school = useSchoolInfo();
  const session = useCurrentSession();

  useEffect(() => {
    async function load() {
      const [s, f] = await Promise.all([fetchAll("students"), fetchAll("student_fees")]);
      setStudents(s);
      setFees(f);
      setLoading(false);
    }
    load();
  }, []);

  useEffect(() => {
    if (!bkItems || bkItems.length === 0) return;
    const t = setTimeout(() => window.print(), 700);
    return () => clearTimeout(t);
  }, [bkItems]);
  useEffect(() => {
    const done = () => setBkItems(null);
    window.addEventListener("afterprint", done);
    return () => window.removeEventListener("afterprint", done);
  }, []);

  // sections that really exist in the chosen campus and class
  const sectionOptions = Array.from(
    new Set(
      students
        .filter((s) => (!bkCampus || sameText(s.campus, bkCampus)) && (!bkClass || normGrade(s.grade) === bkClass))
        .map((s) => String(s.section ?? "").trim())
        .filter(Boolean)
    )
  ).sort();

  const q = search.trim().toLowerCase();
  const matches = students
    .filter((s) => !q || [nameOf(s), rollOf(s), fatherOf(s), String(s.registration_number ?? "")].some((v) => v.toLowerCase().includes(q)))
    .slice(0, 8);

   const student = students.find((s) => String(s.id ?? "") === studentId);

  // ---------- Fee of the selected student: only the unpaid MONTHLY fee ----------
  const studentFees = student
    ? fees.filter(
        (r) =>
          (r.student_id && String(r.student_id) === String(student.id ?? "")) ||
          (!r.student_id && sameText(r.student_name, nameOf(student)) && (!r.roll_no || sameText(r.roll_no, rollOf(student))))
      )
    : [];
    const usable = studentFees.filter((r) => pendingOf(r) > 0 && isMonthly(r));
  // the fee of this month must be pending, otherwise no challan is made
  const thisMonthPending = usable.some((r) => monthKey(r) === toISO(new Date()).slice(0, 7));

  const headMap = new Map<string, number>();
  usable.forEach((r) => {
    const k = "Monthly Fee";
    headMap.set(k, (headMap.get(k) || 0) + pendingOf(r));
  });
  const heads = Array.from(headMap.entries()).map(([name, amount]) => ({ name, amount }));
  const total = heads.reduce((s, h) => s + h.amount, 0);

  const dues = usable.map((r) => String(r.due_date || "").slice(0, 10)).filter(Boolean).sort();
    const dueDate = dueInput || dues[0] || toISO(new Date());

  const campus = String(student?.campus ?? "");
  const campusLabel = campus ? (/campus/i.test(campus) ? campus : campus + " Campus") : "";
  const gradeNo = normGrade(student?.grade);
  const status = String(student?.status || "Active");

  // special category student: the concession is already taken off the fee records at admission
  const category = String(student?.special_category ?? "");
  const special = isSpecial(category);
  const concession = Number(student?.concession) || SPECIAL_DISCOUNT;

  function pick(id: string) {
    setStudentId(id);
    setIssuedNo("");
    setListOpen(false);
    setSearch("");
  }

  async function printChallan() {
    if (!student) return alert("Please select a student first.");
        if (heads.length === 0) return alert("This student has no pending monthly fee.");
    if (!thisMonthPending) return alert("The fee of this month is already paid, so no challan is generated.");
    // every print takes a new number from the database counter
    try {
      setIssuedNo((await reserveChallanNumbers(1))[0]);
    } catch (e) {
      return alert("Could not create the voucher number: " + (e instanceof Error ? e.message : String(e)));
    }
    setTimeout(() => window.print(), 300); // lets the number appear on the voucher first
  }

  const sum = summarizeMonthly(usable);
  const info: VoucherData | null = student
    ? {
        no: issuedNo || "On print",
        registrationno: String(student.registration_number ?? ""),
        campus: String(student.campus ?? ""),
        rollNo: rollOf(student) || "-",
        studentName: nameOf(student),
        fatherName: fatherOf(student) || "-",
        className: gradeNo || "-",
        section: String(student.section ?? ""),
        dueDate,
        feeMonth: sum.feeMonth,
        feeMonthName: sum.feeMonthName,
        tuitionFee: sum.tuitionFee,
        pendingMonthNames: sum.pendingMonthNames,
        dueAmount: sum.dueAmount,
        arrears: 0,
        total,
        special: special ? { category, concession } : null,
      }
    : null;

  // Month start: create the monthly fee of every student of the class (if missing), then print one challan per student
  async function printClass() {
    const inactive = (s: any) => ["passed out", "inactive"].includes(String(s.status ?? "").toLowerCase());
    const list = students
      .filter((s) => !inactive(s) && (!bkCampus || sameText(s.campus, bkCampus)) && (!bkClass || normGrade(s.grade) === bkClass) && (!bkSection || sameText(s.section, bkSection)))
      .sort((a, b) => {
        const g = GRADES.indexOf(normGrade(a.grade)) - GRADES.indexOf(normGrade(b.grade));
        return g || String(a.section ?? "").localeCompare(String(b.section ?? "")) || (Number(rollOf(a)) || 0) - (Number(rollOf(b)) || 0) || nameOf(a).localeCompare(nameOf(b));
      });
    setBkMsg("");
    if (list.length === 0) return setBkMsg("No students found for these options.");
    if (list.length > 150 && !confirm(`Print challans for up to ${list.length} students?`)) return;

    // 1) the monthly fee of the month, from the Fee Structure
    for (let i = 0; i < list.length; i += 8) {
      setBkBusy(`Preparing fees ${Math.min(i + 8, list.length)}/${list.length}...`);
           // new monthly fee records are created only for the user's own campus (the admin: every campus)
      await Promise.all(list.slice(i, i + 8).map((s) => (isAdmin || sameText(s.campus, myCampus) ? ensureFees(s) : Promise.resolve())));
    }
    // 2) read the fees again and build the challans
    setBkBusy("Preparing challans...");
    const fresh = await fetchAll("student_fees");
    setFees(fresh);
        const { items, skipped } = buildBulk(list, fresh, dueInput); // the due date chosen in the Due Date field
    if (items.length > 0) {
      try {
        const numbers = await reserveChallanNumbers(items.length);
        items.forEach((it, i) => {
          it.no = numbers[i];
        });
      } catch (e) {
        setBkBusy("");
        return setBkMsg("Could not create the voucher numbers: " + (e instanceof Error ? e.message : String(e)));
      }
    }
    setBkBusy("");
    setBkMsg(
      items.length === 0
        ? `No pending monthly fee found for ${list.length} student(s), so nothing was printed.`
        : `${items.length} challan(s) sent to print.` + (skipped ? ` ${skipped} student(s) skipped: fee of this month is already paid.` : "")
    );
    setBkItems(items);
  }

  return (
    <main className="flex flex-col gap-4 p-5" data-bulk={bkItems ? "1" : "0"}>
      <style>{`
                @page { size: A4 portrait; margin: 4mm; }
        @media print {
          body * { visibility: hidden !important; }
          #challan-print, #challan-print * { visibility: visible !important; }
          #challan-print { position: absolute; left: 0; top: 0; width: 100%; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .bulk-print { display: block !important; position: absolute; left: 0; top: 0; width: 100%; }
          .bulk-print, .bulk-print * { visibility: visible !important; }
          .bulk-item { break-inside: avoid; page-break-inside: avoid; }
                             .bulk-item + .bulk-item { margin-top: 6px; }
          main[data-bulk="1"] #challan-print { display: none !important; }
        }
        .bulk-print { display: none; }
      `}</style>

      {/* Header */}
      <section className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <div className="grid size-14 shrink-0 place-items-center rounded-xl bg-brand text-white">
            <FileText className="size-8" />
          </div>
          <div>
            <h1 className="text-3xl font-bold text-navy">Generate Fee Challan</h1>
            <p className="text-sm text-navy">Create and download fee challan for selected student.</p>
          </div>
        </div>
        <Link href="/fee-management" className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm text-navy shadow-sm">
          <ArrowLeft className="size-4" /> Back to Fee Management
        </Link>
      </section>

      {/* Print the challans of a whole class */}
      <section className="rounded-xl bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-navy">Print Challans for a Whole Class</h2>
            <p className="text-xs text-slate-700">
              Use this at the start of every month. The monthly fee of each student is created if it is missing, then one challan per student is printed, class by class.
            </p>
          </div>
          <DateNow />
        </div>

                <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.1fr)_auto] items-end gap-3">
          <div>
            <label className="mb-1 block whitespace-nowrap text-xs font-medium text-brand">Campus</label>
            <div className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-navy">
              <Building2 className="size-4 shrink-0 text-brand" />
              <select className="w-full min-w-0 bg-transparent outline-none" value={bkCampus} onChange={(e) => { setBkCampus(e.target.value); setBkSection(""); }}>
                <option value="">All Campuses</option>
                {campusList.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block whitespace-nowrap text-xs font-medium text-brand">Class</label>
            <div className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-navy">
              <User className="size-4 shrink-0 text-brand" />
              <select className="w-full min-w-0 bg-transparent outline-none" value={bkClass} onChange={(e) => { setBkClass(e.target.value); setBkSection(""); }}>
                <option value="">All Classes</option>
                {GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block whitespace-nowrap text-xs font-medium text-brand">Section</label>
            <div className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-navy">
              <User className="size-4 shrink-0 text-brand" />
              <select className="w-full min-w-0 bg-transparent outline-none" value={bkSection} onChange={(e) => setBkSection(e.target.value)}>
                <option value="">All Sections</option>
                {sectionOptions.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block whitespace-nowrap text-xs font-medium text-brand">No. of Copies</label>
            <div className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-navy">
              <Printer className="size-4 shrink-0 text-brand" />
              <select className="w-full min-w-0 bg-transparent outline-none" value={bkCopies} onChange={(e) => setBkCopies(Number(e.target.value))}>
                <option value={1}>1 Copy</option>
                <option value={2}>2 Copies</option>
                <option value={3}>3 Copies</option>
              </select>
            </div>
          </div>
                    <div>
            <label className="mb-1 block whitespace-nowrap text-xs font-medium text-brand">Due Date</label>
            <div className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-navy">
              <Calendar className="size-4 shrink-0 text-brand" />
              <input type="date" className="w-full min-w-0 bg-transparent outline-none" value={dueInput} onChange={(e) => setDueInput(e.target.value)} />
            </div>
          </div>
          <button
            type="button"
            disabled={loading || !!bkBusy}
            onClick={printClass}
            className="flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-brand bg-brand px-5 py-2.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            <Printer className="size-5 shrink-0" /> {bkBusy ? "Please wait..." : "Print All Challans"}
          </button>
        </div>
        {bkBusy && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{bkBusy}</p>}
               {bkMsg && <p className="mt-3 rounded-lg bg-sky-50 px-3 py-2 text-xs text-navy">{bkMsg}</p>}
        {!isAdmin && !!bkCampus && !sameText(bkCampus, myCampus) && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Monthly fee records are created only for <b>{myCampus}</b>. For other campuses, challans are printed only for students who already have a pending monthly fee.
          </p>
        )}
      </section>

      {/* Select student */}
      <section className="rounded-xl bg-white p-4 shadow-sm">
        <label className="mb-1 block text-xs font-medium text-brand">Select Student</label>
        <div className="relative">
          <div className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2.5 text-sm">
            <Search className="size-4 text-brand" />
            <input
              className="w-full bg-transparent outline-none"
              placeholder={student ? `${nameOf(student)} (selected) - search to change` : "Search by student name, registration no, roll no or father name..."}
              value={search}
              onFocus={() => setListOpen(true)}
              onChange={(e) => {
                setSearch(e.target.value);
                setListOpen(true);
              }}
            />
            <ChevronDown className="size-4 text-navy" />
          </div>
          {listOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setListOpen(false)} />
              <div className="absolute left-0 right-0 top-12 z-20 max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                {loading && <div className="p-3 text-center text-xs text-slate-700">Loading...</div>}
                {!loading && matches.length === 0 && <div className="p-3 text-center text-xs text-slate-700">No students found.</div>}
                {matches.map((s) => (
                  <button key={s.id} type="button" onClick={() => pick(String(s.id))} className="flex w-full items-center justify-between gap-3 border-b border-slate-100 px-3 py-2 text-left text-xs hover:bg-blue-50">
                    <span className="text-navy">{nameOf(s)}</span>
                    <span className="text-slate-700">
                      {normGrade(s.grade)} {s.registration_number ? "| Reg " + s.registration_number : ""} {rollOf(s) ? "| Roll " + rollOf(s) : ""} {s.campus ? "| " + s.campus : ""}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      {!student ? (
        <section className="rounded-xl bg-white p-10 text-center text-sm text-slate-700 shadow-sm">
          Select a student to see the fee challan.
        </section>
      ) : (
        <>
          {/* Student info */}
          <section className="grid grid-cols-[1.6fr_1fr_0.6fr] items-center gap-4 rounded-xl border border-blue-100 bg-sky-50 p-4">
            <div className="flex items-center gap-4">
              <div className="grid size-16 shrink-0 place-items-center rounded-full bg-blue-100 text-brand">
                <User className="size-8" />
              </div>
              <div className="text-sm text-brand">
                <b className="block text-base text-navy">{nameOf(student)}</b>
                <span>{gradeNo || "-"}  |  Roll No: {rollOf(student) || "-"}</span>
                <span className="block">Father Name: {fatherOf(student) || "-"}</span>
                {student.registration_number && <span className="block">Registration No: {student.registration_number}</span>}
                {special && (
                  <span className="mt-1 block w-fit rounded-full bg-emerald-100 px-3 py-0.5 text-xs font-medium text-emerald-700">
                    Special Category: {category}
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-3 border-l border-blue-200 pl-4">
              <Building2 className="size-8 text-brand" />
              <div className="text-sm">
                <span className="text-navy">Campus</span>
                <b className="block font-normal text-brand">{campusLabel || "-"}</b>
              </div>
            </div>
            <div className="border-l border-blue-200 pl-4 text-sm">
              <span className="text-navy">Status</span>
              <span className={"mt-1 block w-fit rounded-full px-3 py-1 text-xs " + (status.toLowerCase() === "active" ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600")}>{status}</span>
            </div>
          </section>

          {/* Options */}
                    <section className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-4 rounded-xl bg-white p-4 shadow-sm">
            <div>
              <label className="mb-1 block whitespace-nowrap text-xs font-medium text-brand">Challan Template</label>
              <div className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-navy">
                <FileText className="size-4 shrink-0 text-brand" />
                <select className="w-full min-w-0 bg-transparent outline-none" value={template} onChange={(e) => setTemplate(e.target.value)}>
                  {TEMPLATES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block whitespace-nowrap text-xs font-medium text-brand">No. of Copies</label>
              <div className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-navy">
                <Printer className="size-4 shrink-0 text-brand" />
                <select className="w-full min-w-0 bg-transparent outline-none" value={copies} onChange={(e) => setCopies(Number(e.target.value))}>
                  <option value={1}>1 Copy</option>
                  <option value={2}>2 Copies</option>
                  <option value={3}>3 Copies</option>
                </select>
              </div>
            </div>
                        <div>
              <label className="mb-1 block whitespace-nowrap text-xs font-medium text-brand">Due Date</label>
              <div className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-navy">
                <Calendar className="size-4 shrink-0 text-brand" />
                <input type="date" className="w-full min-w-0 bg-transparent outline-none" value={dueInput} onChange={(e) => setDueInput(e.target.value)} />
              </div>
            </div>
                        <div>
              <label className="mb-1 block whitespace-nowrap text-xs font-medium text-brand">Due Date</label>
              <div className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-navy">
                <Calendar className="size-4 shrink-0 text-brand" />
                <input type="date" className="w-full min-w-0 bg-transparent outline-none" value={dueInput} onChange={(e) => setDueInput(e.target.value)} />
              </div>
            </div>
            <button
              type="button"
              onClick={printChallan}
              className="flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-brand bg-brand px-6 py-2.5 text-sm font-medium text-white hover:opacity-90"
            >
              <Printer className="size-5 shrink-0" /> Generate &amp; Print
            </button>
          </section>

          {heads.length === 0 && (
            <p className="rounded-lg bg-amber-50 px-4 py-3 text-xs text-amber-800">
              This student has no pending monthly fee. Either the monthly fee is already paid, or no monthly fee record exists yet (its fee type must be Monthly or Tuition).
            </p>
          )}

                    {heads.length > 0 && !thisMonthPending && (
            <p className="rounded-lg bg-amber-50 px-4 py-3 text-xs text-amber-800">
              The fee of this month is already paid, so no challan is generated for this month.
            </p>
          )}

          {/* Challan copies */}
          {info && thisMonthPending && <VoucherCopies id="challan-print" d={info} copies={copies} school={school} session={session} />}
        </>
      )}

      {/* All challans of the class (only visible in the print window) */}
      {bkItems && (
        <div className="bulk-print">
          {bkItems.map((d, i) => (
            <div key={d.no} className="bulk-item">
              <VoucherCopies d={d} copies={bkCopies} school={school} session={session} />
              {/* cut line between one student's challan and the next */}
              {i < bkItems.length - 1 && (
                                <div style={{ padding: "7px 0 4px" }}>
                  <CutLine />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </main>
  );
}