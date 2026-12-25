"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, Search, Printer, Users, Calendar } from "lucide-react";
import { supabase } from "@/components/supabaseClient";
import { normGrade } from "@/components/gradeData";
import { ensureFees } from "@/components/feeGenerator";
import { SPECIAL_DISCOUNT, isSpecial } from "@/components/feeRules";
import { useProfile } from "@/components/profileContext";
import { VoucherCard, VoucherData, useCurrentSession } from "@/components/FeeVoucher";
import { SchoolInfo, useSchoolInfo } from "@/components/useSchoolInfo";
import { summarizeMonthly } from "@/components/feeVoucherData";
import { reserveChallanNumbers } from "@/components/challanNumbers";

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
// "Dec 2026" from "2026-12"
function ymLabel(k: string) {
  const d = new Date(k + "-01T12:00:00");
  return isNaN(d.getTime()) ? k : d.toLocaleDateString("en-GB", { month: "short", year: "numeric" });
}
const nameOf = (s: any) => String(s?.name ?? s?.full_name ?? s?.student_name ?? "Unnamed student");
const fatherOf = (s: any) => String(s?.father_name ?? s?.father ?? "");
const rollOf = (s: any) => String(s?.roll_number ?? s?.roll_no ?? "");
const classOf = (s: any) => [normGrade(s?.grade), s?.section].filter(Boolean).join(" - ") || "-";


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


// Today's date (like: Wednesday, 14 October 2026)
function DateNow() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 60000);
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

// The Family Code page: find or create a family code, add / remove the brothers and sisters,
// and print one challan for every child (this was inside the Get Challan page before).
export default function FamilyCodePage() {
  const [students, setStudents] = useState<any[]>([]);
  const [fees, setFees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  // the due date printed on the challans: by default the 10th of this month
  const [dueInput, setDueInput] = useState(() => {
    const n = new Date();
    return toISO(new Date(n.getFullYear(), n.getMonth(), 10));
  });
  const { profile, isAdmin, campus: myCampus, can } = useProfile();
  // a user of "All Campuses" (or the admin) works with every campus
  const seeAll = isAdmin || (!!profile && (!myCampus || /^all\b/i.test(myCampus)));
  const [bkItems, setBkItems] = useState<VoucherData[] | null>(null);
  const [printCopies, setPrintCopies] = useState(1);
  const school = useSchoolInfo();
  const session = useCurrentSession();
  const curMonth = toISO(new Date()).slice(0, 7);

  // ---- Family challans: brothers and sisters, even from different campuses ----
  const [famInput, setFamInput] = useState("");
  const [famCode, setFamCode] = useState(""); // the family that is open now
  const [famSel, setFamSel] = useState<Record<string, boolean>>({}); // ticked children
  const [famMonthMode, setFamMonthMode] = useState("all"); // "all", "current" or a month like "2026-11"
  const [famMonths, setFamMonths] = useState<Record<string, string[]>>({}); // months chosen by hand for one child
  const [famCopies, setFamCopies] = useState(1);
  const [famBusy, setFamBusy] = useState("");
  const [famMsg, setFamMsg] = useState("");
  const [famAddQ, setFamAddQ] = useState("");
  // adding or removing children of a family needs the permission to collect fees
  const canManageFamily = isAdmin || can("fees.collect", "edit");


  useEffect(() => {
    async function load() {
      const [s, f] = await Promise.all([fetchAll("students"), fetchAll("student_fees")]);
      setStudents(s);
      setFees(f);
      setLoading(false);
    }
    load();
  }, []);

  // a family code can come in the address (?code=FAM-0012), for example from the Get Challan page
  useEffect(() => {
    if (loading) return;
    const code = new URLSearchParams(window.location.search).get("code");
    if (code) openFamily(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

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

  // ======================= Family challans =======================
  // the children of the open family (all campuses)
  const famMembers = famCode
    ? students
        .filter((s) => sameText(s.family_code, famCode))
        .sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
    : [];
  // is the "family_code" column missing in the database? (the students are loaded with all their columns)
  const famColumnMissing = students.length > 0 && !("family_code" in students[0]);

  // the pending monthly fee rows of one child, oldest month first
  const pendingMonthsOf = (s: any) =>
    fees
      .filter(
        (r) =>
          isMonthly(r) &&
          pendingOf(r) > 0 &&
          ((r.student_id && String(r.student_id) === String(s.id)) || (!r.student_id && sameText(r.student_name, nameOf(s))))
      )
      .sort((a, b) => (monthKey(a) < monthKey(b) ? -1 : 1));

  // the months that are ticked for one child: chosen by hand, or decided by the Month option at the top
  const monthsOfChild = (s: any): string[] => {
    const manual = famMonths[String(s.id)];
    if (manual) return manual;
    const keys = pendingMonthsOf(s).map(monthKey);
    if (famMonthMode === "all") return keys;
    const target = famMonthMode === "current" ? curMonth : famMonthMode;
    return keys.filter((k) => k === target);
  };
  const rowsOfChild = (s: any) => {
    const chosen = monthsOfChild(s);
    return pendingMonthsOf(s).filter((r) => chosen.includes(monthKey(r)));
  };

  // every month that is pending for at least one child (for the Month option at the top)
  const famMonthOptions = Array.from(new Set(famMembers.flatMap((s) => pendingMonthsOf(s).map(monthKey)))).sort();

  const famChosen = famMembers.filter((s) => famSel[String(s.id)]).map((s) => ({ s, rows: rowsOfChild(s) }));
  const famReady = famChosen.filter((x) => x.rows.length > 0);
  const famTotal = famReady.reduce((t, x) => t + x.rows.reduce((u, r) => u + pendingOf(r), 0), 0);

  function toggleChildMonth(s: any, key: string) {
    const now = monthsOfChild(s);
    const next = now.includes(key) ? now.filter((k) => k !== key) : [...now, key];
    setFamMonths((p) => ({ ...p, [String(s.id)]: next }));
  }
  function toggleAllChildren(on: boolean) {
    const m: Record<string, boolean> = {};
    famMembers.forEach((s) => {
      if (pendingMonthsOf(s).length > 0) m[String(s.id)] = on;
    });
    setFamSel(m);
  }

  // open a family: its children are listed, and the monthly fee of the children of the user's own campus is created if it is missing
  async function openFamily(codeIn?: string) {
    const code = (codeIn ?? famInput).trim().toUpperCase();
    setFamMsg("");
    if (!code) return setFamMsg("Please enter a family code.");
    setFamInput(code);
    setFamCode(code);
    setFamSel({});
    setFamMonths({});
    setFamMonthMode("all");
    const members = students.filter((s) => sameText(s.family_code, code));
    if (members.length === 0) {
      return setFamMsg(
        canManageFamily
          ? `No student has the family code ${code} yet. You can add the children below.`
          : `No student has the family code ${code}.`
      );
    }
    setFamBusy("Loading the fee of the children...");
        await Promise.all(members.map((s) => (!s.is_free && (seeAll || sameText(s.campus, myCampus)) ? ensureFees(s) : Promise.resolve())));
    const ids = members.map((s) => String(s.id));
    const { data } = await supabase.from("student_fees").select("*").in("student_id", ids);
    if (data) setFees((prev) => [...prev.filter((r) => !ids.includes(String(r.student_id))), ...data]);
    setFamBusy("");
  }

  // a new family code: FAM-0001, FAM-0002, ...
  function newFamilyCode() {
    const nums = students
      .map((s) => /^FAM-(\d+)$/i.exec(String(s.family_code ?? "").trim())?.[1])
      .filter(Boolean)
      .map(Number);
    const code = "FAM-" + String((nums.length ? Math.max(...nums) : 0) + 1).padStart(4, "0");
    setFamInput(code);
    setFamCode(code);
    setFamSel({});
    setFamMonths({});
    setFamMsg(`New family code ${code}. Search a child below and add him or her. Tell the parents this code.`);
  }

  async function setStudentFamily(s: any, code: string | null) {
    const { error } = await supabase.from("students").update({ family_code: code }).eq("id", s.id);
    if (error) {
      setFamMsg("Could not save the family code: " + error.message);
      return false;
    }
    setStudents((prev) => prev.map((x) => (String(x.id) === String(s.id) ? { ...x, family_code: code } : x)));
    return true;
  }
  async function addToFamily(s: any) {
    if (!famCode) return;
    const old = String(s.family_code ?? "").trim();
    if (old && !sameText(old, famCode) && !confirm(`${nameOf(s)} is already in family ${old}. Move to ${famCode}?`)) return;
    if (await setStudentFamily(s, famCode)) {
      setFamMsg(`${nameOf(s)} was added to family ${famCode}.`);
      setFamAddQ("");
            if (!s.is_free && (seeAll || sameText(s.campus, myCampus))) await ensureFees(s);
      const { data } = await supabase.from("student_fees").select("*").eq("student_id", s.id);
      if (data) setFees((prev) => [...prev.filter((r) => String(r.student_id) !== String(s.id)), ...data]);
    }
  }
  async function removeFromFamily(s: any) {
    if (!confirm(`Remove ${nameOf(s)} from family ${famCode}?`)) return;
    if (await setStudentFamily(s, null)) {
      setFamSel((p) => ({ ...p, [String(s.id)]: false }));
      setFamMsg(`${nameOf(s)} was removed from the family.`);
    }
  }

  // one separate voucher for every ticked child, with the months chosen for that child
  async function printFamily() {
    setFamMsg("");
    if (famReady.length === 0) return setFamMsg("Tick at least one child that has a month selected.");
    setFamBusy("Preparing vouchers...");
    const items = famReady.map((x) => voucherFor(x.s, x.rows, dueInput));
    try {
      const numbers = await reserveChallanNumbers(items.length);
      items.forEach((it, i) => {
        it.no = numbers[i];
      });
    } catch (e) {
      setFamBusy("");
      return setFamMsg("Could not create the voucher numbers: " + (e instanceof Error ? e.message : String(e)));
    }
    const left = famChosen.length - famReady.length;
    setFamBusy("");
    setFamMsg(`${items.length} voucher(s) sent to print.` + (left > 0 ? ` ${left} ticked child(ren) skipped: no month selected.` : ""));
    setPrintCopies(famCopies);
    setBkItems(items);
  }

  const famAddMatches =
    famCode && famAddQ.trim().length >= 2
      ? students
          .filter(
            (s) =>
              !sameText(s.family_code, famCode) &&
              [nameOf(s), fatherOf(s), String(s.registration_number ?? "")].some((v) => v.toLowerCase().includes(famAddQ.trim().toLowerCase()))
          )
          .slice(0, 6)
      : [];

  return (
    <main className="flex flex-col gap-4 p-5">
      <style>{`
        @page { size: A4 portrait; margin: 4mm; }
        @media print {
          body * { visibility: hidden !important; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .bulk-print { display: block !important; position: absolute; left: 0; top: 0; width: 100%; }
          .bulk-print, .bulk-print * { visibility: visible !important; }
          .bulk-item { break-inside: avoid; page-break-inside: avoid; }
          .bulk-item + .bulk-item { margin-top: 6px; }
        }
        .bulk-print { display: none; }
      `}</style>

      {/* Header */}
      <section className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <div className="grid size-14 shrink-0 place-items-center rounded-xl bg-brand text-white">
            <Users className="size-8" />
          </div>
          <div>
            <h1 className="text-3xl font-bold text-navy">Family Code</h1>
            <p className="text-sm text-navy">Create a family code, find a family, and print the challans of all brothers and sisters.</p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <DateNow />
          <Link href="/fee-management" className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm text-navy shadow-sm">
            <ArrowLeft className="size-4" /> Back to Fee Management
          </Link>
        </div>
      </section>

      {/* Family challans: brothers and sisters, even from different campuses */}
      <section id="family-section" className="rounded-xl bg-white p-4 shadow-sm">
        <div className="mb-3">
          <h2 className="flex items-center gap-2 text-base font-semibold text-navy">
            <Users className="size-5 text-brand" /> Family Challans (Brothers &amp; Sisters)
          </h2>
          <p className="text-xs text-slate-700">
            Enter the family code and all the children of the family appear, even if they study at different campuses. Tick the children and choose the months. One separate voucher is made for every ticked child.
          </p>
        </div>

        {famColumnMissing && (
          <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
            The family code is not set up in the database yet. In Supabase (SQL Editor) run: <b>alter table public.students add column if not exists family_code text;</b>
          </p>
        )}

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-brand">Family Code</label>
            <div className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-navy">
              <Users className="size-4 shrink-0 text-brand" />
              <input
                className="w-44 bg-transparent uppercase outline-none"
                placeholder="e.g. FAM-0012"
                value={famInput}
                onChange={(e) => setFamInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") openFamily();
                }}
              />
            </div>
          </div>
          <button
            type="button"
            disabled={loading || !!famBusy}
            onClick={() => openFamily()}
            className="flex items-center gap-2 rounded-lg border border-brand bg-brand px-5 py-2.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            <Search className="size-4" /> Find Family
          </button>
          {canManageFamily && (
            <button
              type="button"
              onClick={newFamilyCode}
              className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm text-navy hover:bg-blue-50"
            >
              + New Family Code
            </button>
          )}
        </div>

        {famBusy && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{famBusy}</p>}
        {famMsg && <p className="mt-3 rounded-lg bg-sky-50 px-3 py-2 text-xs text-navy">{famMsg}</p>}

        {famCode && (
          <div className="mt-4">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <h3 className="text-sm font-semibold text-navy">
                Family {famCode} - {famMembers.length} {famMembers.length === 1 ? "child" : "children"}
              </h3>
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-brand">Month</label>
                  <select
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy outline-none"
                    value={famMonthMode}
                    onChange={(e) => {
                      setFamMonthMode(e.target.value);
                      setFamMonths({});
                    }}
                  >
                    <option value="all">All pending months</option>
                    <option value="current">This month only ({ymLabel(curMonth)})</option>
                    {famMonthOptions
                      .filter((k) => k !== curMonth)
                      .map((k) => (
                        <option key={k} value={k}>{ymLabel(k)} only</option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-brand">Due Date</label>
                  <input type="date" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy outline-none" value={dueInput} onChange={(e) => setDueInput(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-brand">Copies</label>
                  <select
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy outline-none"
                    value={famCopies}
                    onChange={(e) => setFamCopies(Number(e.target.value))}
                  >
                    <option value={1}>1 Copy</option>
                    <option value={2}>2 Copies</option>
                    <option value={3}>3 Copies</option>
                  </select>
                </div>
              </div>
            </div>

            {famMembers.length > 0 && (
              <label className="mb-2 flex w-fit cursor-pointer items-center gap-2 text-xs font-medium text-navy">
                <input
                  type="checkbox"
                  className="size-4 accent-blue-600"
                  checked={famMembers.filter((s) => pendingMonthsOf(s).length > 0).length > 0 && famMembers.filter((s) => pendingMonthsOf(s).length > 0).every((s) => famSel[String(s.id)])}
                  onChange={(e) => toggleAllChildren(e.target.checked)}
                />
                Select all children
              </label>
            )}

            <div className="flex flex-col gap-2">
              {famMembers.map((s) => {
                const id = String(s.id);
                const pend = pendingMonthsOf(s);
                const picked = monthsOfChild(s);
                const childTotal = pend.filter((r) => picked.includes(monthKey(r))).reduce((t, r) => t + pendingOf(r), 0);
                return (
                  <div key={id} className="flex items-start gap-3 rounded-lg border border-slate-200 p-3">
                    <input
                      type="checkbox"
                      className="mt-1 size-4 shrink-0 accent-blue-600"
                      disabled={pend.length === 0}
                      checked={!!famSel[id]}
                      onChange={(e) => setFamSel((p) => ({ ...p, [id]: e.target.checked }))}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                        <b className="text-sm text-navy">{nameOf(s)}</b>
                        <span className="text-xs text-slate-700">Father: {fatherOf(s) || "-"}</span>
                      </div>
                      <div className="text-xs text-slate-700">
                        Reg {s.registration_number || "-"} | {classOf(s)} | {s.campus || "-"}
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-2">
                                                {pend.length === 0 && (
                          <span className="text-xs text-emerald-700">{s.is_free ? "Free student, has no fees" : "No pending monthly fee"}</span>
                        )}
                        {pend.map((r) => {
                          const k = monthKey(r);
                          return (
                            <label key={String(r.id)} className="flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-300 px-2.5 py-0.5 text-xs text-navy">
                              <input
                                type="checkbox"
                                className="size-3.5 accent-blue-600"
                                checked={picked.includes(k)}
                                onChange={() => toggleChildMonth(s, k)}
                              />
                              {ymLabel(k)} - {money(pendingOf(r))}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-sm font-semibold text-navy">{money(childTotal)}</div>
                      {canManageFamily && (
                        <button type="button" onClick={() => removeFromFamily(s)} className="mt-1 text-[0.7rem] text-red-500 hover:underline">
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* add a child to this family */}
            {canManageFamily && (
              <div className="relative mt-3 max-w-md">
                <label className="mb-1 block text-xs font-medium text-brand">Add a child to this family</label>
                <div className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm">
                  <Search className="size-4 text-brand" />
                  <input
                    className="w-full bg-transparent outline-none"
                    placeholder="Search by name, father name or registration no..."
                    value={famAddQ}
                    onChange={(e) => setFamAddQ(e.target.value)}
                  />
                </div>
                {famAddMatches.length > 0 && (
                  <div className="absolute left-0 right-0 z-20 mt-1 max-h-64 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                    {famAddMatches.map((s) => (
                      <button
                        key={String(s.id)}
                        type="button"
                        onClick={() => addToFamily(s)}
                        className="flex w-full items-center justify-between gap-3 border-b border-slate-100 px-3 py-2 text-left text-xs hover:bg-blue-50"
                      >
                        <span>
                          <b className="text-navy">{nameOf(s)}</b>
                          <span className="block text-slate-700">Father: {fatherOf(s) || "-"} | {classOf(s)}</span>
                        </span>
                        <span className="text-right text-slate-700">
                          {s.registration_number || "-"}
                          <span className="block">{s.campus || "-"}{s.family_code ? " | " + s.family_code : ""}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-sky-50 px-4 py-3">
              <div className="text-sm text-navy">
                <b>{famReady.length}</b> {famReady.length === 1 ? "child" : "children"} ready | Total <b>{money(famTotal)}</b>
                <span className="block text-xs text-slate-700">A separate voucher is made for each child.</span>
              </div>
              <button
                type="button"
                disabled={loading || !!famBusy || famReady.length === 0}
                onClick={printFamily}
                className="flex items-center gap-2 rounded-lg border border-brand bg-brand px-6 py-2.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
              >
                <Printer className="size-5" /> Generate &amp; Print ({famReady.length})
              </button>
            </div>
          </div>
        )}
      </section>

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