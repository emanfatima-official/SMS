"use client";
import { CSSProperties, useState } from "react";
import { useSchoolInfo } from "@/components/useSchoolInfo";
import { CAMPUS_CONTACTS } from "@/components/FeeVoucher";
import { tokenTimeText } from "@/components/slipToken";

// The school logo. Put the logo file in the project's "public" folder and write its name here
// (for example "images/logo.png" for public/logo.png). If the file is not found, the MMHS circle is shown instead.
const LOGO_SRC = "/images/logo.png";

// The campus phone numbers printed at the top of every challan (one line)
const CAMPUS_PHONES = [
  { name: "Badar Colony", phone: "0306-2738938" },
  { name: "Abbas Park", phone: "0301-4508431" },
  { name: "Mega Road", phone: "0301-6452054" },
];

export interface ChallanData {
  no: string;
  studentName: string;
  registrationNo: string;
  rollNo: string;
  className: string;
  section?: string; // shown next to the class, like "One - RED"
  fatherName: string;
  campusLabel: string;
  dueDate: string; // YYYY-MM-DD
  heads: { name: string; amount: number }[];
  total: number;
  special: { category: string; concession: number } | null;
  balance?: number; // part payment: what is still pending after this payment
  paidDate?: string; // YYYY-MM-DD: the date the fee was received (only Collect Fee sends this)
  // only the New Application page sends this: shows a small note under the total
  adjustment?: { original: number; payable: number; reasons: string[] };
  // only the New Application page sends this: printed at the bottom of the challan
  remarks?: string;
  // only Collect Fee sends these two: the campus where the fee was received (replaces the stamp) and how it was paid
  receivedAt?: string;
  payMode?: string; // "Cash" or "Online Payment"
  // only Collect Fee sends these: the token number of the day (1, 2, 3 ...) and the time the slip was made
  tokenNo?: number;
  tokenTime?: string;
}

// the big slip (1 or 2 copies): how much larger the letters are than the small slip, and how tall each copy is on the paper
const BIG_SCALE = 1.0;
const BIG_HEIGHT_MM = 188; // the slip fills the A5 / A4-landscape page (about 194mm usable height)

const COPIES = [
  {
    title: "Copy 1 - School Copy",
    head: "Instructions for School:",
    border: "#93c5fd",
    bg: "#dbeafe",
    notes: ["Accept this challan with the total amount.", "Do not write anything on the challan.", "Keep the school's receipt as proof of payment."],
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

function Barcode({ value, scale = 1 }: { value: string; scale?: number }) {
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
    <svg viewBox={`0 0 ${x} 40`} preserveAspectRatio="none" style={{ width: 190 * scale, height: 38 * scale }}>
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
  if (n >= 20) out.push(tens[Math.floor(n / 10)] + (n % 10 ? " " + ones[n % 10] : ""));
  else if (n > 0) out.push(ones[n]);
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

const num = (n: number) => Math.round(n).toLocaleString("en-US");
function fmtDate(s: string) {
  const d = new Date(s + "T12:00:00");
  return isNaN(d.getTime()) ? "-" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

// Same number as the one in Get Challan, because it is made from the student id in the same way
export function challanNo(id: string) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 1000000;
  return "FC" + new Date().getFullYear() + String(h).padStart(6, "0");
}

export default function ChallanSheet({ data, copies = 3, hideRoll = false }: { data: ChallanData; copies?: number; hideRoll?: boolean }) {
  const shown = COPIES.slice(0, copies);
  const school = useSchoolInfo();
  const remarks = String(data.remarks ?? "").trim();
  // if the logo file is missing, the MMHS circle is shown instead
  const [logoOk, setLogoOk] = useState(true);

  // 1 or 2 copies = a big slip that fills the page (larger letters, the details in 2 columns).
  // 3 copies = the small slip as before. Change BIG_SCALE to make the letters larger or smaller.
  const big = copies <= 2;
  const k = big ? BIG_SCALE : 1;
  // a font size in rem, scaled for the big slip
  const fs = (rem: number, extra?: CSSProperties): CSSProperties => ({ fontSize: rem * k + "rem", ...extra });

  const sec = String(data.section ?? "").trim();
  const classText = (data.className || "-") + (sec ? " - " + sec : "");
  const campusText = (c: string) => c.replace(/bader/gi, "Badar");

  // the details at the top: big slip = 4 or 5 lines of two columns, small slip = one detail per line (as before)
  const pairs: [string, string, string, string][] = [
    ["Registration No", data.registrationNo || "-", "Challan No.", data.no],
    ["Student Name", data.studentName, "Father Name", data.fatherName || "-"],
    ["Class", classText, "Campus", data.campusLabel ? campusText(data.campusLabel) : "-"],
    ["Due Date", fmtDate(data.dueDate), data.paidDate ? "Payment Date" : "", data.paidDate ? fmtDate(data.paidDate) : ""],
  ];
  if (data.receivedAt || data.payMode) {
    pairs.push([data.receivedAt ? "Received At" : "", data.receivedAt ? campusText(data.receivedAt) : "", data.payMode ? "Payment Mode" : "", data.payMode || ""]);
  }
  // (the Token No and the time are already shown in the title bar of the big slip)
  if (!hideRoll) pairs.push(["Roll No", data.rollNo || "-", "", ""]);

  const infoRows: string[][] = [
    ["Challan No.", data.no],
    ["Student Name", data.studentName],
    ["Father Name", data.fatherName || "-"],
    ["Registration No", data.registrationNo || "-"],
  ];
  if (data.tokenNo) {
    infoRows.push(["Token No", String(data.tokenNo)]);
    infoRows.push(["Slip Time", tokenTimeText(data.tokenTime) || "-"]);
  }
  if (!hideRoll) infoRows.push(["Roll No", data.rollNo || "-"]);
  infoRows.push(["Class", classText]);
  infoRows.push(["Due Date", fmtDate(data.dueDate)]);
  if (data.paidDate) infoRows.push(["Payment Date", fmtDate(data.paidDate)]);
  if (data.receivedAt) infoRows.push(["Received At", campusText(data.receivedAt)]);
  if (data.payMode) infoRows.push(["Payment Mode", data.payMode]);

  const cellPad = big ? "0.2rem 0.45rem" : undefined;
    // the Registration No and Student Name are written like the other lines (not bigger / bolder)
  const strong = (_label: string) => false;

  return (
    <>
      <style>{`
        @page { size: A4 landscape; margin: 8mm; }
        @media print {
          body * { visibility: hidden !important; }
          #challan-print, #challan-print * { visibility: visible !important; }
          #challan-print { position: absolute; left: 0; top: 0; width: 100%; }
          #challan-print.big { gap: 6mm; }
          #challan-print.big .ch-copy { min-height: ${BIG_HEIGHT_MM}mm; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>

      <div id="challan-print" className={"grid gap-4" + (big ? " big" : "")} style={{ gridTemplateColumns: `repeat(${copies}, minmax(0, 1fr))` }}>
        {shown.map((c) => (
          <div key={c.title} className="ch-copy flex flex-col overflow-hidden rounded-xl bg-white" style={{ border: `2px solid ${c.border}`, breakInside: "avoid" }}>
            <div className="flex items-center justify-between gap-2 px-3 py-2 font-semibold text-navy" style={{ ...fs(0.875), background: c.bg }}>
              <span>{c.title}</span>
              {data.tokenNo ? (
                <span className="rounded-md border border-navy bg-white px-2 font-extrabold" style={fs(1.1)}>
                  Token # {data.tokenNo}
                  {data.tokenTime ? <span className="ml-2 font-semibold" style={fs(0.7)}>{tokenTimeText(data.tokenTime)}</span> : null}
                </span>
              ) : null}
            </div>
            <div className={"p-3 " + (big ? "flex flex-1 flex-col justify-between" : "")}>
              <div className="border-b border-slate-200 pb-2">
                <div className="flex items-center gap-3">
                  {logoOk ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={LOGO_SRC}
                      alt="Muslim Model High School"
                      className="shrink-0 rounded-full object-contain"
                      style={{ width: 56 * (big ? 1.2 : 1), height: 56 * (big ? 1.2 : 1) }}
                      onError={() => setLogoOk(false)}
                    />
                  ) : (
                    <div className="grid size-14 shrink-0 place-items-center rounded-full bg-blue-100 text-xs font-bold text-brand">MMHS</div>
                  )}
                  <div>
                    <b className="block text-navy" style={fs(0.875)}>{school.school_name}</b>
                    {data.campusLabel && <i className="block text-brand" style={fs(0.7)}>{campusText(data.campusLabel)}</i>}
                    {school.tagline && <i className="block text-brand" style={fs(0.65)}>{school.tagline}</i>}
                  </div>
                </div>
                {/* the three campuses with their phone numbers, in one line */}
                <p className="mt-1.5 text-center font-semibold leading-tight text-slate-700" style={fs(copies === 1 ? 0.68 : copies === 2 ? 0.5 : 0.45)}>
                  <span className="block whitespace-nowrap">
                    {CAMPUS_PHONES.map((p) => `${p.name}: ${p.phone}`).join(" | ")}
                  </span>
                </p>
              </div>

              <h4 className="my-2 text-center font-bold text-navy" style={fs(1)}>FEE CHALLAN</h4>

              {big ? (
                <table className="w-full border-collapse text-navy" style={{ ...fs(0.76), tableLayout: "fixed" }}>
                  <colgroup>
                    <col style={{ width: "27%" }} />
                    <col style={{ width: "27%" }} />
                    <col style={{ width: "22%" }} />
                    <col style={{ width: "24%" }} />
                  </colgroup>
                  <tbody>
                    {pairs.map((p, i) => {
                      const st = strong(p[0]);
                      const big1: CSSProperties = st ? { fontSize: 0.95 * k + "rem", fontWeight: 800 } : { fontWeight: 600 };
                      const wide = !p[2] && !p[3];
                      return (
                        <tr key={i}>
                          <td className="whitespace-nowrap border border-slate-600 bg-blue-50" style={{ padding: cellPad, ...big1 }}>{p[0]}</td>
                          <td className="border border-slate-600" colSpan={wide ? 3 : 1} style={{ padding: cellPad, wordBreak: "break-word", ...big1 }}>{p[1]}</td>
                          {!wide && <td className="whitespace-nowrap border border-slate-600 bg-blue-50 font-semibold" style={{ padding: cellPad }}>{p[2]}</td>}
                          {!wide && <td className="border border-slate-600 font-semibold" style={{ padding: cellPad, wordBreak: "break-word" }}>{p[3]}</td>}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <table className="w-full text-[0.72rem] text-navy">
                  <tbody>
                    {infoRows.map(([kk, v]) => (
                      <tr key={kk} className={strong(kk) ? "font-extrabold" : ""} style={strong(kk) ? { fontSize: "0.82rem" } : undefined}>
                        <td className="w-24 py-0.5">{kk}</td>
                        <td className="w-3">:</td>
                        <td>{v}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {/* the fee: bigger on the big slip */}
              <table className="mt-2 w-full border border-slate-600 font-semibold text-navy" style={fs(0.78)}>
                <thead>
                  <tr className="bg-blue-100">
                    <th className="w-10 border border-slate-600 px-1 text-left font-semibold" style={{ paddingTop: big ? 5 : 2, paddingBottom: big ? 5 : 2 }}>S.No.</th>
                    <th className="border border-slate-600 px-1 text-left font-semibold" style={{ paddingTop: big ? 5 : 2, paddingBottom: big ? 5 : 2 }}>Fee Head</th>
                    <th className="border border-slate-600 px-1 text-right font-semibold" style={{ paddingTop: big ? 5 : 2, paddingBottom: big ? 5 : 2 }}>Amount (Rs.)</th>
                  </tr>
                </thead>
                <tbody>
                  {data.heads.map((h, i) => (
                    <tr key={h.name}>
                      <td className="border border-slate-600 px-1 text-center" style={{ paddingTop: big ? 4 : 2, paddingBottom: big ? 4 : 2 }}>{i + 1}</td>
                      <td className="border border-slate-600 px-1" style={{ paddingTop: big ? 4 : 2, paddingBottom: big ? 4 : 2 }}>{h.name}</td>
                      <td className="border border-slate-600 px-1 text-right" style={{ paddingTop: big ? 4 : 2, paddingBottom: big ? 4 : 2 }}>{num(h.amount)}</td>
                    </tr>
                  ))}
                  <tr className="bg-blue-100 font-bold">
                    <td className="border border-slate-600 px-1" style={{ paddingTop: big ? 4 : 2, paddingBottom: big ? 4 : 2 }} />
                    <td className="border border-slate-600 px-1" style={{ paddingTop: big ? 4 : 2, paddingBottom: big ? 4 : 2 }}>{data.balance ? "Amount Received" : "Total Amount"}</td>
                    <td className="border border-slate-600 px-1 text-right" style={{ paddingTop: big ? 4 : 2, paddingBottom: big ? 4 : 2 }}>{num(data.total)}</td>
                  </tr>
                  {data.balance ? (
                    <tr className="bg-amber-50 font-semibold text-amber-800">
                      <td className="border border-amber-300 px-1 py-0.5" />
                      <td className="border border-amber-300 px-1 py-0.5">Remaining Balance</td>
                      <td className="border border-amber-300 px-1 py-0.5 text-right">{num(data.balance)}</td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
              <p className="mt-1 text-center font-semibold text-navy" style={fs(0.7)}>({inWords(data.total)})</p>
              {data.adjustment && (
                <div className="mt-1 text-center leading-tight text-slate-600" style={fs(0.58)}>
                  <div>
                    Student&apos;s fee: Rs {num(data.adjustment.original)} | {data.adjustment.payable < data.adjustment.original ? "Reduced" : "Increased"} by Rs {num(Math.abs(data.adjustment.original - data.adjustment.payable))}
                  </div>
                  <div className="whitespace-nowrap font-bold text-navy">Payable amount: Rs {num(data.adjustment.payable)}</div>
                  <div>Reason: {data.adjustment.reasons.join("; ")}</div>
                </div>
              )}

              {data.special && (
                <div className="mt-2 rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-center font-semibold text-emerald-700" style={fs(0.68)}>
                  Special Category Student ({data.special.category}) - Concession Rs {num(data.special.concession)}
                  <div className="font-normal" style={fs(0.58)}>The concession is already adjusted in the fees above.</div>
                </div>
              )}

              <div className="mt-2 flex flex-col items-center">
                <Barcode value={data.no} scale={big ? 1.1 : 1} />
                <b className="text-navy" style={fs(0.7)}>{data.no}</b>
              </div>

              {/* the JazzCash / Raast ID of every campus */}
              <div className="mt-2 grid rounded border border-slate-300 text-center text-black" style={{ gridTemplateColumns: `repeat(${CAMPUS_CONTACTS.length}, 1fr)`, ...fs(copies >= 3 ? 0.5 : 0.58), lineHeight: 1.25 }}>
                {CAMPUS_CONTACTS.map((kc, i) => (
                  <div key={kc.name} className={"px-1 py-0.5 " + (i ? "border-l border-slate-300" : "")}>
                    <div><b>{kc.name}:</b> {kc.phone}</div>
                    <div>{[kc.method, kc.person].filter(Boolean).join(" - ")}</div>
                  </div>
                ))}
              </div>

              <div className="mt-2 flex items-end justify-between gap-3">
                <div className="font-medium text-navy" style={fs(0.66)}>
                  <b>{c.head}</b>
                  <ul className="mt-0.5 list-disc pl-3 text-brand">
                    {c.notes.map((n) => <li key={n}>{n}</li>)}
                  </ul>
                </div>
                <div className="shrink-0 border-t border-slate-500 pt-0.5 text-center italic text-navy" style={{ ...fs(0.6), width: 90 * (big ? 1.3 : 1) }}>
                  Authorized Signature
                </div>
              </div>

              {/* Remarks written on the application, printed at the very bottom of every copy */}
              {remarks && (
                <div className="mt-2 rounded border border-slate-400 px-2 py-1 leading-tight text-navy" style={fs(0.65)}>
                  <b>Remarks:</b> <span className="whitespace-pre-line">{remarks}</span>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}