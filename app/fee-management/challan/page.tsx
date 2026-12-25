"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, FileText, Search, Printer, User, Users, Building2, ChevronDown, Calendar } from "lucide-react";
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

function sameText(a: unknown, b: unknown) {
  return String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
}
function toISO(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function money(n: number) {
  return "Rs. " + Math.round(n).toLocaleString("en-US");
}
const pendingOf = (r: any) => Math.max(0, Number(r.amount || 0) - Number(r.paid_amount || 0));
// only the monthly fee is shown on this challan (a fee type of "Monthly Fee" or "Tuition Fee")
const isMonthly = (r: any) => /monthly|tuition/i.test(String(r.fee_type ?? ""));
// the month of a fee record, like "2026-12"
const monthKey = (r: any) => String(r.period || r.due_date || "").slice(0, 7);
const nameOf = (s: any) => String(s?.name ?? s?.full_name ?? s?.student_name ?? "Unnamed student");
const fatherOf = (s: any) => String(s?.father_name ?? s?.father ?? "");
const rollOf = (s: any) => String(s?.roll_number ?? s?.roll_no ?? "");
const classOf = (s: any) => [normGrade(s?.grade), s?.section].filter(Boolean).join(" - ") || "-";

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

// The voucher of ONE student for the given pending monthly fee rows
function voucherFor(s: any, rows: any[], dueOverride: string): VoucherData {
  const total = rows.reduce((t, r) => t + pendingOf(r), 0);
  const dues = rows.map((r) => String(r.due_date || "").slice(0, 10)).filter(Boolean).sort();
  const category = String(s.special_category ?? "");
  const sum = summarizeMonthly(rows);
  return {
    no: "", // filled in from the database counter just before printing
    registrationno: String(s.registration_number ?? ""),
    campus: String(s.campus ?? ""),
    rollNo: rollOf(s) || "-",
    studentName: nameOf(s),
    fatherName: fatherOf(s) || "-",
    className: normGrade(s.grade) || "-",
    section: String(s.section ?? ""),
    dueDate: dueOverride || dues[0] || toISO(new Date()),
    paymentDate: toISO(new Date()),
    feeMonth: sum.feeMonth,
    feeMonthName: sum.feeMonthName,
    tuitionFee: sum.tuitionFee,
    pendingMonthNames: sum.pendingMonthNames,
    dueAmount: sum.dueAmount,
    arrears: 0,
    total,
    special: isSpecial(category) ? { category, concession: Number(s.concession) || SPECIAL_DISCOUNT } : null,
  };
}

// Challan of every student in the list (one challan per student).
// Only students whose fee of THIS month is still pending get a challan.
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

  const curMonth = toISO(new Date()).slice(0, 7);
    const items: { sid: string; d: VoucherData }[] = [];
  let skipped = 0;
  list.forEach((s) => {
    const rows = [
      ...(byId.get(String(s.id ?? "")) || []),
      ...(byName.get(nameOf(s).trim().toLowerCase()) || []).filter((r) => !r.roll_no || sameText(r.roll_no, rollOf(s))),
    ];
    const total = rows.reduce((t, r) => t + pendingOf(r), 0);
    // a challan is made only if the fee of THIS month is still pending
    if (total <= 0 || !rows.some((r) => monthKey(r) === curMonth)) {
      skipped++;
      return;
    }
       items.push({ sid: String(s.id ?? ""), d: voucherFor(s, rows, dueOverride) });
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
  const { profile, isAdmin, campus: myCampus } = useProfile();
  // a user of "All Campuses" (or the admin) works with every campus
  const seeAll = isAdmin || (!!profile && (!myCampus || /^all\b/i.test(myCampus)));
  const [bkCampusSel, setBkCampusSel] = useState<string | null>(null);
  const bkCampus = bkCampusSel ?? (seeAll ? "" : myCampus);
  const setBkCampus = (v: string) => setBkCampusSel(v);
  const [bkClass, setBkClass] = useState("");
  const [bkSection, setBkSection] = useState("");
  const [bkCopies, setBkCopies] = useState(1);
  const [bkBusy, setBkBusy] = useState("");
  const [bkItems, setBkItems] = useState<VoucherData[] | null>(null);
    const [bkMsg, setBkMsg] = useState("");
  // the challans of the class are shown here first (preview). The ticked students are printed.
  const [bkPreview, setBkPreview] = useState<{ sid: string; d: VoucherData }[] | null>(null);
  const [bkSel, setBkSel] = useState<Record<string, boolean>>({});
  // how many copies of each voucher the print window shows (set by the class print or the family print)
  const [printCopies, setPrintCopies] = useState(1);
  // the voucher number of the student that was printed last (from the database counter)
  const [issuedNo, setIssuedNo] = useState("");
  // set when the Generate & Print button is pressed: the print window opens only after the new number is on the voucher
  const [printReq, setPrintReq] = useState(false);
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
    if (!printReq || !issuedNo) return;
    const t = setTimeout(() => {
      window.print();
      setPrintReq(false);
    }, 500);
    return () => clearTimeout(t);
  }, [printReq, issuedNo]);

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
  const curMonth = toISO(new Date()).slice(0, 7);
  const thisMonthPending = usable.some((r) => monthKey(r) === curMonth);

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
      const no = (await reserveChallanNumbers(1))[0];
      if (!no) return alert("Could not create the voucher number.");
      setIssuedNo(no);
      setPrintReq(true); // the print window opens after the page shows the new number
    } catch (e) {
      return alert("Could not create the voucher number: " + (e instanceof Error ? e.message : String(e)));
    }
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
        paymentDate: toISO(new Date()),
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
        const inactive = (s: any) => ["passed out", "inactive"].includes(String(s.status ?? "").toLowerCase()) || !!s.is_free;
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
      await Promise.all(list.slice(i, i + 8).map((s) => (seeAll || sameText(s.campus, myCampus) ? ensureFees(s) : Promise.resolve())));
    }
    // 2) read the fees again and build the challans
    setBkBusy("Preparing challans...");
    const fresh = await fetchAll("student_fees");
    setFees(fresh);
    const { items, skipped } = buildBulk(list, fresh, dueInput); // the due date chosen in the Due Date field
    setBkBusy("");
    if (items.length === 0) {
      setBkPreview(null);
      return setBkMsg(`No pending monthly fee found for ${list.length} student(s), so nothing was generated.`);
    }
    // nothing is printed yet: the challans are shown in a preview first
    setBkPreview(items);
    setBkSel(Object.fromEntries(items.map((x) => [x.sid, true])));
    setBkMsg(
      `${items.length} challan(s) are ready. Check the preview below, untick the students you do not want, then press Print.` +
        (skipped ? ` ${skipped} student(s) skipped: fee of this month is already paid.` : "")
    );
  }

  // print the ticked challans of the preview (the voucher numbers are taken now, not before)
  async function printSelected() {
    if (!bkPreview) return;
    const chosen = bkPreview.filter((x) => bkSel[x.sid]);
    if (chosen.length === 0) return setBkMsg("Please tick at least one student.");
    setBkBusy("Creating voucher numbers...");
    try {
      const numbers = await reserveChallanNumbers(chosen.length);
      const items = chosen.map((x, i) => ({ ...x.d, no: numbers[i] }));
      setBkBusy("");
      setBkMsg(`${items.length} challan(s) sent to print.`);
      setPrintCopies(bkCopies);
      setBkItems(items);
    } catch (e) {
      setBkBusy("");
      setBkMsg("Could not create the voucher numbers: " + (e instanceof Error ? e.message : String(e)));
    }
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
          .bk-preview { display: none !important; }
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
            <Printer className="size-5 shrink-0" /> {bkBusy ? "Please wait..." : "Preview Challans"}
          </button>
        </div>
        {bkBusy && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{bkBusy}</p>}
        {bkMsg && <p className="mt-3 rounded-lg bg-sky-50 px-3 py-2 text-xs text-navy">{bkMsg}</p>}
        {!seeAll && !!bkCampus && !sameText(bkCampus, myCampus) && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Monthly fee records are created only for <b>{myCampus}</b>. For other campuses, challans are printed only for students who already have a pending monthly fee.
          </p>
        )}
      </section>

           {/* Preview of the class challans: tick the students, then print */}
      {bkPreview && (
        <section className="bk-preview rounded-xl border border-blue-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-sky-50 px-4 py-3">
            <div className="text-sm text-navy">
              <b>Challan Preview</b> - {bkPreview.filter((x) => bkSel[x.sid]).length} of {bkPreview.length} students selected | Total{" "}
              <b>{money(bkPreview.filter((x) => bkSel[x.sid]).reduce((t, x) => t + x.d.total, 0))}</b>
              <span className="block text-xs text-slate-700">
                Untick a student to leave his or her challan out. Voucher numbers are given only when you press Print. If you change the campus, class or due date above, press Preview Challans again.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-navy">
                <input
                  type="checkbox"
                  className="size-4 accent-blue-600"
                  checked={bkPreview.length > 0 && bkPreview.every((x) => bkSel[x.sid])}
                  onChange={(e) => setBkSel(Object.fromEntries(bkPreview.map((x) => [x.sid, e.target.checked])))}
                />
                Select all
              </label>
              <button
                type="button"
                disabled={!!bkBusy || bkPreview.filter((x) => bkSel[x.sid]).length === 0}
                onClick={printSelected}
                className="flex items-center gap-2 rounded-lg border border-brand bg-brand px-5 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
              >
                <Printer className="size-4" /> Print Selected ({bkPreview.filter((x) => bkSel[x.sid]).length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setBkPreview(null);
                  setBkMsg("");
                }}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-navy hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          </div>
          <div className="flex max-h-[75vh] flex-col gap-4 overflow-y-auto pr-1">
            {bkPreview.map((x) => (
              <div key={x.sid} className={"rounded-lg border border-slate-200 p-3 " + (bkSel[x.sid] ? "" : "opacity-40")}>
                <label className="mb-2 flex cursor-pointer items-center gap-3 text-sm text-navy">
                  <input
                    type="checkbox"
                    className="size-4 accent-blue-600"
                    checked={!!bkSel[x.sid]}
                    onChange={(e) => setBkSel((p) => ({ ...p, [x.sid]: e.target.checked }))}
                  />
                  <b>{x.d.studentName}</b>
                  <span className="text-xs text-slate-700">
                    {x.d.className}
                    {x.d.section ? " - " + x.d.section : ""} | Reg {x.d.registrationno || "-"} | {money(x.d.total)}
                  </span>
                </label>
                <div className="mx-auto max-w-3xl">
                  <VoucherCopies d={{ ...x.d, no: "On print" }} copies={1} school={school} session={session} />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Select student */}
      <section className="rounded-xl bg-white p-4 shadow-sm">
        <label className="mb-1 block text-xs font-medium text-brand">Select Student</label>
        <div className="relative">
          <div className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2.5 text-sm">
            <Search className="size-4 text-brand" />
            <input
              className="w-full bg-transparent outline-none"
              placeholder={student ? `${nameOf(student)} (selected) - search to change` : "Search by student name, registration no or father name..."}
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
                      {classOf(s)} {s.registration_number ? "| Reg " + s.registration_number : ""} {s.campus ? "| " + s.campus : ""}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </section>

            {!student || student.is_free ? (
        <section className="rounded-xl bg-white p-10 text-center text-sm text-slate-700 shadow-sm">
          {student?.is_free ? (
            <>
              <b className="block text-lg text-navy">{nameOf(student)}</b>
              <span className="block text-xs">
                Reg No: {student.registration_number || "-"} | {classOf(student)} | {student.campus || "-"}
              </span>
              <span className="mt-4 inline-block rounded-lg bg-emerald-50 px-5 py-3 text-base font-semibold text-emerald-700">
                Free student, has no fees. No challan is generated.
              </span>
            </>
          ) : (
            "Select a student to see the fee challan."
          )}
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
                <span className="block">Father Name: {fatherOf(student) || "-"}</span>
                {student.registration_number && <span className="block">Registration No: {student.registration_number}</span>}
                <span className="block">Class: {classOf(student)}</span>
                {student.family_code && (
                  <Link
                    href={"/fee-management/family?code=" + encodeURIComponent(String(student.family_code))}
                    className="mt-1 flex w-fit items-center gap-1 rounded-full bg-blue-100 px-3 py-0.5 text-xs font-medium text-brand hover:bg-blue-200"
                  >
                    <Users className="size-3" /> Family {String(student.family_code)} - open Family Code page
                  </Link>
                )}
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

      {/* All challans of the class or of the family (only visible in the print window) */}
      {bkItems && (
        <div className="bulk-print">
          {bkItems.map((d, i) => (
            <div key={d.no} className="bulk-item">
              <VoucherCopies d={d} copies={printCopies} school={school} session={session} />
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