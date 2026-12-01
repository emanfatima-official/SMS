"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import { Building2, Clock, Target, Wallet, ArrowUpRight, ArrowDownLeft, Scale } from "lucide-react";
import { campuses } from "@/components/campusData";
import { supabase } from "@/components/supabaseClient";
import { useProfile } from "@/components/profileContext";
import { ADMIN_COLLECTED_AT } from "@/components/feeCollection";

const campusList = campuses.filter((c) => !/^\s*all\b/i.test(c.name));
const card = "rounded-xl bg-white p-4 shadow-sm";
const box = "flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy";

const RANGES = [
  { v: "24h", t: "Last 24 Hours", hours: 24 },
  { v: "7d", t: "Last 1 Week", hours: 24 * 7 },
  { v: "30d", t: "Last 1 Month", hours: 24 * 30 },
];

// "Bader Colony" and "Bader Colony Campus" are treated as the same campus
const cn = (v: unknown) => String(v ?? "").toLowerCase().replace(/campus/g, "").replace(/\s+/g, " ").trim();
const same = (a: unknown, b: unknown) => !!cn(a) && cn(a) === cn(b);

function money(n: number) {
  return "Rs. " + Math.round(n).toLocaleString("en-US");
}
function toISO(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function fmtDay(s: string) {
  const d = new Date(s + "T12:00:00");
  return isNaN(d.getTime()) ? "-" : d.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric" });
}

const amountOf = (r: any) => Number(r.amount || 0);
const paidOf = (r: any) => Number(r.paid_amount || 0);
const isPaid = (r: any) => String(r.status || "").toLowerCase() === "paid" || (amountOf(r) > 0 && paidOf(r) >= amountOf(r));
const pendingOf = (r: any) => (isPaid(r) ? 0 : Math.max(0, amountOf(r) - paidOf(r)));

// the database returns at most 1000 rows per request, so read the table page by page
async function readAll(table: string, cols: string): Promise<{ rows: any[]; error: string }> {
  const rows: any[] = [];
  for (let p = 0; p < 100; p++) {
    const { data, error } = await supabase.from(table).select(cols).order("id").range(p * 1000, p * 1000 + 999);
    if (error) return { rows, error: table + ": " + error.message };
    rows.push(...((data || []) as any[]));
    if (!data || data.length < 1000) break;
  }
  return { rows, error: "" };
}

// where a collection receipt belongs, seen from one campus
type Kind = "hereOwn" | "hereOthers" | "elsewhere" | "byOwner" | null;

export default function DailyCollection() {
  // a campus user starts on their own campus (they can still choose another campus to look at)
  const { isAdmin, campus: myCampus } = useProfile();
  const [sel, setSel] = useState<string | null>(null);
  const campus = sel ?? (isAdmin ? campusList[0]?.name ?? "" : myCampus);

  const [range, setRange] = useState("24h");
  const [collections, setCollections] = useState<any[]>([]);
  const [fees, setFees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      const [c, f] = await Promise.all([
        readAll("fee_collections", "id,receipt_no,student_name,student_campus,collected_campus,amount,paid_date,created_at"),
        readAll("student_fees", "id,campus,amount,paid_amount,status,due_date"),
      ]);
      setCollections(c.rows);
      setFees(f.rows);
      setError([c.error, f.error].filter(Boolean).join(" | "));
      setLoading(false);
    }
    load();
  }, []);

  const hours = RANGES.find((r) => r.v === range)?.hours ?? 24;
  const since = Date.now() - hours * 3600000;
  const sinceISO = toISO(new Date(since));
  const todayISO = toISO(new Date());

  const timeOf = (r: any) => {
    const t = new Date(r.created_at || String(r.paid_date || "") + "T12:00:00").getTime();
    return isNaN(t) ? 0 : t;
  };
  const dayOf = (r: any) => String(r.paid_date || "").slice(0, 10) || toISO(new Date(timeOf(r)));
  const isOwnerPlace = (v: unknown) => !!cn(ADMIN_COLLECTED_AT) && cn(v) === cn(ADMIN_COLLECTED_AT);

  function kindOf(r: any): Kind {
    const mineStudent = same(r.student_campus, campus);
    const mineHere = same(r.collected_campus, campus);
    if (mineHere && mineStudent) return "hereOwn";
    if (mineHere) return "hereOthers";
    if (mineStudent && isOwnerPlace(r.collected_campus)) return "byOwner";
    if (mineStudent) return "elsewhere";
    return null;
  }

  const inRange = collections.filter((r) => timeOf(r) >= since);
  const tagged = inRange.map((r) => ({ r, k: kindOf(r) })).filter((x) => x.k !== null) as { r: any; k: Exclude<Kind, null> }[];

  const sumKind = (k: Kind) => tagged.filter((x) => x.k === k).reduce((s, x) => s + amountOf(x.r), 0);
  const countKind = (k: Kind) => tagged.filter((x) => x.k === k).length;
  const hereOwn = sumKind("hereOwn");
  const hereOthers = sumKind("hereOthers");
  const elsewhere = sumKind("elsewhere");
  const byOwner = sumKind("byOwner");
  const receivedHere = hereOwn + hereOthers;

  // fees that should be collected: the fee records of this campus whose due date is in this period
  const campusFees = fees.filter((r) => same(r.campus, campus));
  const dueRows = campusFees.filter((r) => {
    const d = String(r.due_date || "").slice(0, 10);
    return d && d >= sinceISO && d <= todayISO;
  });
  const dueTotal = dueRows.reduce((s, r) => s + amountOf(r), 0);
  const duePending = dueRows.reduce((s, r) => s + pendingOf(r), 0);
  const allPending = campusFees.reduce((s, r) => s + pendingOf(r), 0);

  // day by day
  const byDay = new Map<string, { receipts: number; hereOwn: number; hereOthers: number; elsewhere: number }>();
  tagged.forEach(({ r, k }) => {
    if (k === "byOwner") return;
    const d = dayOf(r);
    const cur = byDay.get(d) || { receipts: 0, hereOwn: 0, hereOthers: 0, elsewhere: 0 };
    cur.receipts += 1;
    cur[k] += amountOf(r);
    byDay.set(d, cur);
  });
  const days = Array.from(byDay.entries()).sort((a, b) => (a[0] < b[0] ? 1 : -1));

  // account with every other campus
  const others = campusList
    .filter((c) => !same(c.name, campus))
    .map((c) => {
      const weHold = tagged.filter((x) => x.k === "hereOthers" && same(x.r.student_campus, c.name)).reduce((s, x) => s + amountOf(x.r), 0);
      const theyHold = tagged.filter((x) => x.k === "elsewhere" && same(x.r.collected_campus, c.name)).reduce((s, x) => s + amountOf(x.r), 0);
      return { name: c.name, weHold, theyHold, net: weHold - theyHold };
    });

  const cards = [
    {
      title: "Fees to Collect",
      value: money(dueTotal),
      icon: Target,
      tone: "bg-blue-100 text-brand",
      lines: [`Still pending from these: ${money(duePending)}`, `All-time pending of the campus: ${money(allPending)}`],
    },
    {
      title: "Collected at This Campus",
      value: money(hereOwn),
      icon: Wallet,
      tone: "bg-emerald-100 text-emerald-700",
      lines: [`Own students, ${countKind("hereOwn")} receipt(s)`],
    },
    {
      title: "Own Students Paid at Other Campuses",
      value: money(elsewhere),
      icon: ArrowUpRight,
      tone: "bg-amber-100 text-amber-700",
      lines: [`${countKind("elsewhere")} receipt(s)`, ...(byOwner > 0 ? [`Collected by the owner: ${money(byOwner)}`] : [])],
    },
    {
      title: "Other Campuses' Fees Collected Here",
      value: money(hereOthers),
      icon: ArrowDownLeft,
      tone: "bg-violet-100 text-violet-700",
      lines: [`Students of other campuses, ${countKind("hereOthers")} receipt(s)`],
    },
    {
      title: "Total Received at This Campus",
      value: money(receivedHere),
      icon: Scale,
      tone: "bg-sky-100 text-sky-700",
      lines: ["Own students + other campuses' students"],
    },
  ];

  const totals = days.reduce(
    (t, [, d]) => ({ receipts: t.receipts + d.receipts, hereOwn: t.hereOwn + d.hereOwn, hereOthers: t.hereOthers + d.hereOthers, elsewhere: t.elsewhere + d.elsewhere }),
    { receipts: 0, hereOwn: 0, hereOthers: 0, elsewhere: 0 }
  );

  return (
    <section className={card}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h3 className="text-lg font-semibold text-navy">Daily Fee Collection</h3>
          <p className="text-xs text-muted">What was collected at a campus, and what was paid at other campuses.</p>
        </div>
        <div className={box}>
          <Building2 className="size-4 text-brand" />
          <select className="bg-transparent text-xs outline-none" value={campus} onChange={(e) => setSel(e.target.value)}>
            {campusList.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
        </div>
        <div className={box}>
          <Clock className="size-4 text-brand" />
          <select className="bg-transparent text-xs outline-none" value={range} onChange={(e) => setRange(e.target.value)}>
            {RANGES.map((r) => <option key={r.v} value={r.v}>{r.t}</option>)}
          </select>
        </div>
      </div>

      {error && <p className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">Could not load: {error}</p>}

      <div className="grid grid-cols-5 gap-3">
        {cards.map((c) => (
          <div key={c.title} className="rounded-xl border border-slate-200 p-3">
            <div className="mb-2 flex items-center gap-2">
              <span className={"grid size-9 shrink-0 place-items-center rounded-full " + c.tone}>
                <c.icon className="size-4" />
              </span>
              <span className="text-xs font-medium leading-tight text-navy">{c.title}</span>
            </div>
            <div className="text-xl font-bold text-navy">{loading ? "-" : c.value}</div>
            {c.lines.map((l) => (
              <div key={l} className="text-[0.65rem] text-muted">{loading ? "" : l}</div>
            ))}
          </div>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-[1.5fr_1fr] gap-4">
        {/* day by day */}
        <div>
          <h4 className="mb-2 text-sm font-semibold text-navy">Day by Day</h4>
          <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-blue-50">
                <tr>
                  {["Date", "Receipts", "Own Students (Here)", "Other Campuses (Here)", "Own Students (Elsewhere)", "Received Here"].map((h) => (
                    <th key={h} className="px-2 py-2 font-normal text-brand">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading && <tr><td colSpan={6} className="p-4 text-center text-muted">Loading...</td></tr>}
                {!loading && days.length === 0 && (
                  <tr><td colSpan={6} className="p-4 text-center text-muted">No fee was collected in this period.</td></tr>
                )}
                {days.map(([d, v]) => (
                  <tr key={d} className="border-b border-slate-100">
                    <td className="px-2 py-2 text-navy">{fmtDay(d)}</td>
                    <td className="px-2 py-2">{v.receipts}</td>
                    <td className="px-2 py-2">{money(v.hereOwn)}</td>
                    <td className="px-2 py-2">{money(v.hereOthers)}</td>
                    <td className="px-2 py-2">{money(v.elsewhere)}</td>
                    <td className="px-2 py-2 font-medium text-navy">{money(v.hereOwn + v.hereOthers)}</td>
                  </tr>
                ))}
                {days.length > 0 && (
                  <tr className="bg-blue-50 font-semibold text-navy">
                    <td className="px-2 py-2">Total</td>
                    <td className="px-2 py-2">{totals.receipts}</td>
                    <td className="px-2 py-2">{money(totals.hereOwn)}</td>
                    <td className="px-2 py-2">{money(totals.hereOthers)}</td>
                    <td className="px-2 py-2">{money(totals.elsewhere)}</td>
                    <td className="px-2 py-2">{money(totals.hereOwn + totals.hereOthers)}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* account with other campuses */}
        <div>
          <h4 className="mb-2 text-sm font-semibold text-navy">Account with Other Campuses</h4>
          <div className="rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-blue-50">
                <tr>
                  {["Campus", "We Hold For Them", "They Hold For Us", "Net"].map((h) => (
                    <th key={h} className="px-2 py-2 font-normal text-brand">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {others.map((o) => (
                  <tr key={o.name} className="border-b border-slate-100">
                    <td className="px-2 py-2 text-navy">{o.name}</td>
                    <td className="px-2 py-2">{money(o.weHold)}</td>
                    <td className="px-2 py-2">{money(o.theyHold)}</td>
                    <td className={"px-2 py-2 font-medium " + (o.net > 0 ? "text-red-500" : o.net < 0 ? "text-emerald-600" : "text-navy")}>
                      {o.net === 0 ? "Settled" : o.net > 0 ? `We owe ${money(o.net)}` : `They owe ${money(-o.net)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[0.65rem] text-muted">
            &quot;We hold for them&quot; is the money collected here for a student of that campus. The income is recorded in that campus&apos;s ledger.
          </p>
        </div>
      </div>

      <p className="mt-3 text-[0.65rem] text-muted">
        This is counted from the Fee Collections list, so fees collected before that list was added are not included.
        &quot;Fees to Collect&quot; counts the fee records whose due date falls in the selected period.
      </p>
    </section>
  );
}