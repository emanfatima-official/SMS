"use client";
import { CSSProperties, ReactNode, useEffect, useState } from "react";
import { supabase } from "@/components/supabaseClient";
import { SchoolInfo, useSchoolInfo } from "@/components/useSchoolInfo";
import { voucherDate, shortSession } from "@/components/feeVoucherData";

// The contact numbers printed on every voucher. Change them here, in this one place.
export const CAMPUS_CONTACTS = [
  { name: "Badar Colony", phone: "0300-8465065", method: "Raast ID", person: "Abdullah Khush Bakhat" },
  { name: "Mega Road", phone: "0300-8465065", method: "Raast ID", person: "Abdullah Khush Bakhat" },
  { name: "Abbas Park", phone: "0301-4295656", method: "JazzCash", person: "Ali Baidar Bakht" },
];
const LOGO = "/images/logo.png";

// "Bader" was a wrong spelling: the correct one is "Badar". These two helpers also understand the old spelling,
// so the voucher is right even for a student whose campus is still saved with the old spelling.
const fixSpelling = (s: string) => s.replace(/bader/gi, "Badar");
const campusKey = (s: string) => fixSpelling(s).toLowerCase().replace(/campus/g, "").replace(/\s+/g, " ").trim();
// the contact number of a campus (the same number that is printed in the strip under the header)
export function phoneOfCampus(campus?: string): string {
  if (!campus) return "";
  const k = campusKey(campus);
  return CAMPUS_CONTACTS.find((c) => campusKey(c.name) === k)?.phone || "";
}

// Everything on the voucher comes from this data. Nothing is typed in by hand.
export interface VoucherData {
  no: string; // Challan No (from the database counter)
  registrationno: string; // registration_number: the student's id in the database
  campus?: string; // the campus of the student
  rollNo?: string; // no longer printed on the voucher (kept optional so old callers still work)
  studentName: string;
  fatherName: string;
  className: string;
  section?: string;
  dueDate: string; // YYYY-MM-DD
  paymentDate?: string; // YYYY-MM-DD: printed as the "Issue Date" (the date the challan is made)
  feeMonth: string; // like "Dec-26"
  feeMonthName: string; // like "December"
  tuitionFee: number;
  pendingMonthNames: string[]; // the earlier months that are still unpaid, like ["Jul-26", "Aug-26"]
  dueAmount: number; // Pending Fee: the amount of those earlier months
  feeLabel?: string; // the box of this month's fee, default "<Fee Month> Fee"
  arrears: number; // Arrears/Fine
  total: number;
  totalLabel?: string; // default "Total Payable:"
  otherHeads?: { name: string; amount: number }[]; // Annual Charges, Registration Fee, ...
  balance?: number; // part payment: what is still pending after this payment
  special?: { category: string; concession: number } | null;
  adjustment?: { original: number; payable: number; reasons: string[] };
  remarks?: string;
  issuedAt?: string; // the campus where this voucher was made / the fee was received (replaces the stamp)
  payMode?: string; // how the fee was paid: "Cash" or "Online Payment" (use payModeLabel)
}

// every way of paying except cash is shown as "Online Payment" (JazzCash, EasyPaisa, bank ...)
export function payModeLabel(method?: string): string {
  const m = String(method ?? "").trim();
  if (!m) return "";
  return /^cash$/i.test(m) ? "Cash" : "Online Payment";
}

const DEFAULT_LABELS = ["Bank Copy", "Student Copy", "School Copy", "Office Copy"];

// ---- Spacing: change these numbers to fit more or fewer vouchers on one A4 page ----
// A4 portrait, 8mm margin = 281mm of height. 4 vouchers need each one to be under ~66mm.
// If 4 do not fit: lower CELL_PAD_Y / HEADER_PAD_Y / VOUCHER_GAP. If there is spare room: raise them.
const CELL_PAD_Y = 2; // up/down padding of every table cell (px)
const HEADER_PAD_Y = 4; // up/down padding of the header (px)
const VOUCHER_GAP = 10; // space between two vouchers (px)
const DEFAULT_NOTE = "Dear Parents, kindly pay the school fee by the due date to avoid late payment charges.";

// ---- Colors: the header is light and every text is black ----
const TEXT = "#000";
const HEADER_BG = "#dce8f8"; // light blue header
const SOFT_BG = "#eef3fa"; // label cells and the total
const OUTER_BORDER = "#9db4d6";
const LINE = "1px solid #c3d1e6";
const labelStyle: CSSProperties = { border: LINE, background: SOFT_BG, color: TEXT, padding: `${CELL_PAD_Y}px 7px`, fontSize: 11.5, fontWeight: 600, textAlign: "left", lineHeight: 1.15 };
const valueStyle: CSSProperties = { border: LINE, background: "#fff", color: TEXT, padding: `${CELL_PAD_Y}px 8px`, fontSize: 13.5, fontWeight: 500, textAlign: "center", lineHeight: 1.2 };
const fullRow: CSSProperties = { border: LINE, background: "#fff", padding: "3px 8px", textAlign: "center", lineHeight: 1.2 };

const num = (n: number) => Math.round(Number(n) || 0).toLocaleString("en-US");

// "Jul-26" or "July 2026" -> its month and year (so the months can be put in order)
const MONTH_SHORT = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
function parseMonthName(s: string) {
  const m = /^([A-Za-z]{3})[a-z]*[\s-]*'?(\d{2,4})$/.exec(s.trim());
  if (!m) return null;
  const mi = MONTH_SHORT.indexOf(m[1].toLowerCase());
  if (mi < 0) return null;
  let y = Number(m[2]);
  if (y < 100) y += 2000;
  return { y, m: mi, label: s.trim() };
}
// The pending months written on the voucher:
// up to 3 months: every month by name, like "Oct-26, Nov-26 (2 months)"
// more than 3 months: a range, like "Jan-26 - Jul-26 (7 months)"
function pendingMonthsText(names: string[]): string {
  if (!names.length) return "None";
  const count = names.length;
  const countText = ` (${count} ${count === 1 ? "month" : "months"})`;
  if (count <= 3) return names.join(", ") + countText;
  const items = names.map(parseMonthName);
  if (items.some((p) => !p)) return `${names[0]} - ${names[names.length - 1]}${countText}`;
  const list = (items as { y: number; m: number; label: string }[]).sort((a, b) => a.y * 12 + a.m - (b.y * 12 + b.m));
  const runs: (typeof list)[] = [];
  list.forEach((p) => {
    const run = runs[runs.length - 1];
    const last = run?.[run.length - 1];
    if (last && last.y * 12 + last.m + 1 === p.y * 12 + p.m) run.push(p);
    else runs.push([p]);
  });
  return runs.map((r) => (r.length === 1 ? r[0].label : `${r[0].label} - ${r[r.length - 1].label}`)).join(", ") + countText;
}

function L({ children, span, style }: { children: ReactNode; span?: number; style?: CSSProperties }) {
  return <td colSpan={span} style={{ ...labelStyle, ...style }}>{children}</td>;
}
function V({ children, span, style }: { children: ReactNode; span?: number; style?: CSSProperties }) {
  return <td colSpan={span} style={{ ...valueStyle, ...style }}>{children}</td>;
}
function Pair({ name, amount }: { name: string; amount: number }) {
  return (
    <>
      <L>{name}:</L>
      <V>{num(amount)}</V>
    </>
  );
}

// the current session (like 2026-2027), chosen by the owner in Settings > Academic Year
export function useCurrentSession(): string {
  const [name, setName] = useState("");
  useEffect(() => {
    supabase
      .from("academic_years")
      .select("name")
      .eq("is_current", true)
      .maybeSingle()
      .then(({ data }) => setName(data?.name || ""));
  }, []);
  return name;
}

// ONE voucher. It needs no database call of its own, so a page that prints many vouchers
// can load the school information and the session once and pass them in.
export function VoucherCard({
  data,
  school,
  session,
  label,
  note = DEFAULT_NOTE,
}: {
  data: VoucherData;
  school: SchoolInfo;
  session: string;
  label?: string;
  note?: string;
}) {
  const sec = shortSession(session);
  const heads = (data.otherHeads || []).filter((h) => Number(h.amount) > 0);
  const headRows: { name: string; amount: number }[][] = [];
  for (let i = 0; i < heads.length; i += 3) headRows.push(heads.slice(i, i + 3));
  const remarks = String(data.remarks ?? "").trim();
  // like "Seven - B"
  const classText = [data.className, data.section].filter(Boolean).join(" - ") || "-";
  const left: CSSProperties = { textAlign: "left" };

  return (
    <div style={{ breakInside: "avoid", border: `1px solid ${OUTER_BORDER}`, borderRadius: 6, overflow: "hidden", background: "#fff", color: TEXT, WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" } as CSSProperties}>
      {/* logo, school name, voucher title */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, background: HEADER_BG, color: TEXT, padding: `${HEADER_PAD_Y}px 12px`, borderBottom: LINE }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={LOGO} alt="School logo" style={{ width: 34, height: 34, flexShrink: 0, objectFit: "contain", background: "#fff", borderRadius: "50%", padding: 2 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 21, fontWeight: 800, lineHeight: 1.15, whiteSpace: "nowrap" }}>{school.school_name}</div>
          {data.campus && (
            <div style={{ fontSize: 13, fontWeight: 600, marginTop: 1, whiteSpace: "nowrap" }}>
              {fixSpelling(data.campus)}
              {phoneOfCampus(data.campus) ? ` | ${phoneOfCampus(data.campus)}` : ""}
            </div>
          )}
          {school.tagline && <div style={{ fontSize: 10, marginTop: 1 }}>{school.tagline}</div>}
        </div>
        <div style={{ flexShrink: 0, textAlign: "right" }}>
          <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: 0.6 }}>STUDENT FEE VOUCHER</div>
          <div style={{ fontSize: 10, marginTop: 1 }}>{[sec && `Session ${sec}`, label].filter(Boolean).join("  |  ")}</div>
        </div>
      </div>

      {/* the contact number of each campus */}
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${CAMPUS_CONTACTS.length}, 1fr)`, background: "#f4f7fc", borderBottom: LINE, color: TEXT, fontSize: 11 }}>
        {CAMPUS_CONTACTS.map((c, i) => (
          <div key={c.name} style={{ padding: "2px 6px", textAlign: "center", borderLeft: i ? LINE : "none", lineHeight: 1.25 }}>
            <div style={{ whiteSpace: "nowrap", fontSize: 11 }}><b>{c.name}:</b> {c.phone}</div>
            <div style={{ fontSize: 9.5 }}>{[c.method, c.person].filter(Boolean).join(" - ")}</div>
          </div>
        ))}
      </div>

      {/* the student details: every label has its value right next to it, in two columns */}
      <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
        <colgroup>
          <col style={{ width: "19%" }} />
          <col style={{ width: "31%" }} />
          <col style={{ width: "19%" }} />
          <col style={{ width: "31%" }} />
        </colgroup>
        <tbody>
          <tr>
            <L>Registration No</L>
            <V style={{ ...left, fontWeight: 700, wordBreak: "break-all" }}>{data.registrationno || "-"}</V>
            <L>Challan No.</L>
            <V style={left}>{data.no}</V>
          </tr>
          <tr>
            <L>Student Name</L>
            <V style={left}>{data.studentName || "-"}</V>
            <L>Father Name</L>
            <V style={left}>{data.fatherName || "-"}</V>
          </tr>
          <tr>
            <L>Class</L>
            <V style={left}>{classText}</V>
            <L>Campus</L>
            <V style={left}>{data.campus ? fixSpelling(data.campus) : "-"}</V>
          </tr>
          <tr>
            <L>Issue Date</L>
            <V style={left}>{data.paymentDate ? voucherDate(data.paymentDate) : "-"}</V>
            <L>Due Date</L>
            <V style={left}>{voucherDate(data.dueDate)}</V>
          </tr>
          {(data.issuedAt || data.payMode) && (
            <tr>
              <L>{data.issuedAt ? "Issued At" : ""}</L>
              <V style={{ ...left, fontWeight: 700 }}>{data.issuedAt ? fixSpelling(data.issuedAt) : ""}</V>
              <L>{data.payMode ? "Payment Mode" : ""}</L>
              <V style={{ ...left, fontWeight: 700 }}>{data.payMode || ""}</V>
            </tr>
          )}
        </tbody>
      </table>

      {/* the fee */}
      <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", marginTop: -1 }}>
        <colgroup>
          <col style={{ width: "15%" }} />
          <col style={{ width: "18%" }} />
          <col style={{ width: "15%" }} />
          <col style={{ width: "21%" }} />
          <col style={{ width: "14%" }} />
          <col style={{ width: "17%" }} />
        </colgroup>
        <tbody>
          <tr>
            <L>{data.feeLabel || `${data.feeMonth} Fee`}:</L>
                        <V style={{ fontWeight: 700, fontSize: 15 }}>{num(data.tuitionFee)}</V>
            <L>Pending Fee:</L>
            <V>{num(data.dueAmount)}</V>
            <L>Arrears/Fine:</L>
            <V>{num(data.arrears)}</V>
          </tr>
          {headRows.map((chunk, i) => (
            <tr key={i}>
              {chunk.map((h, j) => (
                <Pair key={h.name + j} name={h.name} amount={h.amount} />
              ))}
              {chunk.length < 3 && <td colSpan={(3 - chunk.length) * 2} style={{ border: LINE, background: "#fff" }} />}
            </tr>
          ))}
          <tr>
            <L>Pending Months:</L>
            <V span={3} style={{ textAlign: "left", fontSize: 13.5, fontWeight: 600 }}>{pendingMonthsText(data.pendingMonthNames)}</V>
            <L>{data.totalLabel || "Total Payable:"}</L>
            <V style={{ fontSize: 16, fontWeight: 700, color: TEXT, background: SOFT_BG }}>Rs. {num(data.total)}</V>
          </tr>
          {data.balance ? (
            <tr>
              <L span={5} style={{ textAlign: "right", background: "#fef3c7", color: TEXT }}>Remaining Balance:</L>
              <V style={{ background: "#fef3c7", color: TEXT, fontWeight: 700 }}>{num(data.balance)}</V>
            </tr>
          ) : null}
          {data.special && (
            <tr>
              <td colSpan={6} style={{ ...fullRow, background: "#ecfdf5", color: TEXT, fontSize: 10.5, fontWeight: 600 }}>
                Special Category Student ({data.special.category}) - Concession Rs {num(data.special.concession)}. The concession is already adjusted in the fees above.
              </td>
            </tr>
          )}
          {data.adjustment && (
            <tr>
              <td colSpan={6} style={{ ...fullRow, color: TEXT, fontSize: 10 }}>
                Student&apos;s fee: Rs {num(data.adjustment.original)} | {data.adjustment.payable < data.adjustment.original ? "Reduced" : "Increased"} by Rs {num(Math.abs(data.adjustment.original - data.adjustment.payable))} | Payable amount: Rs {num(data.adjustment.payable)} | Reason: {data.adjustment.reasons.join("; ")}
              </td>
            </tr>
          )}
          {remarks && (
            <tr>
              <td colSpan={6} style={{ ...fullRow, textAlign: "left", color: TEXT, fontSize: 11, whiteSpace: "pre-line" }}>
                <b>Remarks:</b> {remarks}
              </td>
            </tr>
          )}
          <tr>
            <td colSpan={6} style={{ ...fullRow, color: TEXT, fontSize: 10.5, fontStyle: "italic", padding: "3px 8px" }}>{note}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

// The copies of one student's voucher, one below the other (A4 portrait).
export default function FeeVoucher({
  data,
  copies = 4,
  labels = DEFAULT_LABELS,
  note,
}: {
  data: VoucherData;
  copies?: number;
  labels?: string[];
  note?: string;
}) {
  const school = useSchoolInfo();
  const session = useCurrentSession();
  const shown = labels.slice(0, copies);
  return (
    <>
      <style>{`
        @page { size: A4 portrait; margin: 8mm; }
        @media print {
          body * { visibility: hidden !important; }
          #challan-print, #challan-print * { visibility: visible !important; }
          #challan-print { position: absolute; left: 0; top: 0; width: 100%; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>
      <div id="challan-print" style={{ display: "grid", gap: VOUCHER_GAP }}>
        {shown.map((l) => (
          <VoucherCard key={l} data={data} school={school} session={session} label={l} note={note} />
        ))}
      </div>
    </>
  );
}