"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { Bell, Building2, Calendar, ChevronDown, Zap, FileText, User, Users, Wallet, Receipt, Lock, X, Search, PlusCircle, Printer, Scale, UserRound, Maximize2 } from "lucide-react";
import { campuses } from "@/components/campusData";
import { supabase } from "@/components/supabaseClient";
import { GRADES, normGrade } from "@/components/gradeData";
import { useProfile } from "@/components/profileContext";

const card = "rounded-xl bg-white p-3 shadow-sm";
const clickCard = "block rounded-xl bg-white p-3 shadow-sm transition hover:shadow-md";
const field = "rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none";
const campusList = campuses.filter((c) => !/^\s*all\b/i.test(c.name));
const FEE_COLORS = ["#1a6dff", "#f5a623", "#12c47a", "#9b4dff", "#ec4899", "#06b6d4"];
const PERIODS = [
  { v: "day", t: "Today" },
  { v: "week", t: "Last 7 Days" },
  { v: "1", t: "Last 30 Days" },
  { v: "3", t: "Last 3 Months" },
  { v: "6", t: "Last 6 Months" },
  { v: "12", t: "Last 12 Months" },
  { v: "all", t: "All Time" },
];
// the ranges of the Fee Collection and the Expenses boxes
const RANGES = [
  { v: "day", t: "Today" },
  { v: "week", t: "Last 7 Days" },
  { v: "month", t: "This Month" },
  { v: "lastmonth", t: "Last Month" },
  { v: "all", t: "All Time" },
];

// Where each dashboard card opens. Change a path here if your page has a different address.
const ROUTES = {
  classes: "/classes",
  expenses: "/ledger",
  studentAttendance: "/attendance",
  teacherAttendance: "/attendance/teachers",
  fees: "/fee-management",
  feeMonths: "/fee-management/student-months",
  addExpense: "/ledger/new",
  studentList: "/student-list",
  feeStatus: "/fee-management/status",
};

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();
const num = (v: unknown) => Number(v) || 0;
const money = (n: number) => "Rs. " + Math.round(n).toLocaleString("en-US");
const pctOf = (n: number, t: number) => (t ? (n / t) * 100 : 0);
const toISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const gradeKey = (g: unknown) => (/^\d+$/.test(String(g ?? "").trim()) ? "Grade " + String(g).trim() : String(g ?? "").trim());
const feeDate = (r: any) => String(r.due_date || r.created_at || "").slice(0, 10);
// the month a fee belongs to (its period, YYYY-MM), or the month of its due date when the period is empty
const feeMonthOfRow = (r: any) => (/^\d{4}-\d{2}$/.test(String(r.period ?? "")) ? String(r.period) : feeDate(r).slice(0, 7));
const pendingOf = (r: any) =>
  norm(r.status) === "paid" || (num(r.amount) > 0 && num(r.paid_amount) >= num(r.amount)) ? 0 : Math.max(0, num(r.amount) - num(r.paid_amount));

// the campus name as it is shown: "Badar Colony", "Abbas Park", "Mega Road"
const campusShort = (c: unknown) => String(c ?? "").replace(/bader/gi, "Badar").replace(/\s*campus\s*$/i, "").trim();
// one key for a campus, whatever the spelling or the word "Campus" in the database
const ck = (c: unknown) => norm(campusShort(c));
// each campus has its own color, the same everywhere on the dashboard
const campusColor = (c: unknown) => {
  const i = campusList.findIndex((x) => ck(x.name) === ck(c));
  return FEE_COLORS[(i < 0 ? 0 : i) % FEE_COLORS.length];
};

// students who passed out, left or are inactive are not counted
const isActiveStudent = (s: any) => !["passed out", "inactive", "left"].includes(norm(s.status));
const fatherOf = (s: any) => String(s?.father_name ?? s?.father ?? "");
// the phone number of the parent: the students table may call the column differently
const PHONE_NAMES = ["fatherphone", "contact", "contactno", "contactnumber", "phone", "phoneno", "mobile", "mobileno", "whatsapp", "guardianphone", "parentphone"];
function phoneOf(s: any): string {
  if (!s) return "";
  const keys = Object.keys(s);
  for (const name of PHONE_NAMES) {
    const k = keys.find((x) => x.toLowerCase().replace(/[^a-z0-9]/g, "") === name);
    if (k && String(s[k] ?? "").trim()) return String(s[k]).trim();
  }
  const loose = keys.find((x) => /phone|mobile|contact|whatsapp/i.test(x) && String(s[x] ?? "").trim());
  return loose ? String(s[loose]).trim() : "";
}

// every user receives the rows of ALL campuses (the dashboard is read only).
// The rows are read page by page (the database gives at most 1000 rows at a time); a sorted read keeps the pages from overlapping.
async function fetchAll(table: string, cols: string, orderBy?: string): Promise<{ rows: any[]; error: string }> {
  const rows: any[] = [];
  for (let p = 0; p < 60; p++) {
    let req = supabase.from(table).select(cols);
    if (orderBy) req = req.order(orderBy);
    const { data, error } = await req.range(p * 1000, p * 1000 + 999);
    if (error) return { rows, error: table + ": " + error.message };
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return { rows, error: "" };
}

// the classes table may not have a campus column yet, so try again without it
async function fetchClasses(): Promise<{ rows: any[]; error: string }> {
  const withCampus = await fetchAll("classes", "grade,section,campus,created_at");
  if (!withCampus.error) return withCampus;
  return fetchAll("classes", "grade,section,created_at");
}

// the expenses: with the category and the description if the ledger has them
async function fetchLedger(): Promise<{ rows: any[]; error: string }> {
  const full = await fetchAll("ledger_entries", "id,entry_date,campus,type,amount,category,description", "id");
  if (!full.error) return full;
  return fetchAll("ledger_entries", "entry_date,campus,type,amount");
}

async function fetchAttendance(fromIso: string): Promise<{ rows: any[]; error: string }> {
  const rows: any[] = [];
  for (let p = 0; p < 40; p++) {
    const { data, error } = await supabase
      .from("attendance")
      .select("person_type,status,campus,date")
      .gte("date", fromIso)
      .order("date", { ascending: false })
      .range(p * 1000, p * 1000 + 999);
    if (error) return { rows, error: "attendance: " + error.message };
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return { rows, error: "" };
}

function Donut({ parts, size = "size-24", inner = "size-16", children }: { parts: [number, string][]; size?: string; inner?: string; children: React.ReactNode }) {
  const sum = parts.reduce((s, p) => s + p[0], 0);
  let acc = 0;
  const bg = sum
    ? `conic-gradient(${parts.filter((p) => p[0] > 0).map(([v, c]) => { const s = acc; acc += (v / sum) * 100; return `${c} ${s}% ${acc}%`; }).join(", ")})`
    : "conic-gradient(#e2e8f0 0 100%)";
  return (
    <div className={"grid shrink-0 place-items-center rounded-full " + size} style={{ background: bg }}>
      <span className={"grid place-content-center rounded-full bg-white text-center " + inner}>{children}</span>
    </div>
  );
}

function AttendanceCard({ title, icon, rows, loading, href, today, day }: { title: string; icon?: React.ReactNode; rows: any[]; loading: boolean; href: string; today: string; day: string }) {
  // "day" = the date chosen at the top of the dashboard, otherwise a whole month
  const [mode, setMode] = useState("day");
  const base = today ? new Date(today + "T12:00:00") : new Date();
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(base.getFullYear(), base.getMonth() - i, 1);
    return {
      v: d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"),
      t: d.toLocaleDateString("en-GB", { month: "long", year: "numeric" }),
    };
  });

  const shown = mode === "day" ? rows.filter((r) => String(r.date) === day) : rows.filter((r) => String(r.date).slice(0, 7) === mode);

  const count = (s: string) => shown.filter((r) => norm(r.status) === s).length;
  const present = count("present"), absent = count("absent"), late = count("late"), leave = count("leave");
  const total = shown.length;
  const days = new Set(shown.map((r) => String(r.date))).size;
  const dayText = day ? new Date(day + "T12:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "";
  const sub = loading
    ? "\u00A0"
    : mode === "day"
      ? day === today ? "Today" : dayText
      : days + (days === 1 ? " day" : " days") + " marked";

  return (
    <div className={clickCard + " h-full min-w-0"}>
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-base font-semibold text-navy">{icon}{title}</h3>
        <select className={field} value={mode} onChange={(e) => setMode(e.target.value)} aria-label="Select period">
          <option value="day">Selected Date</option>
          {months.map((m) => <option key={m.v} value={m.v}>{m.t}</option>)}
        </select>
      </div>
      <Link href={href} className="block">
        <p className="mb-2 text-[0.65rem] text-slate-700">{sub}</p>
        {!loading && total === 0 ? (
          <p className="py-8 text-center text-xs text-slate-700">{mode === "day" ? "No attendance was marked on this date." : "No attendance marked in this month."}</p>
        ) : (
          <div className="flex items-center justify-around">
            <Donut parts={[[present, "#12c47a"], [late, "#f5a623"], [absent, "#ef4444"], [leave, "#1a6dff"]]}>
              <span className="text-[0.55rem] text-slate-700">Total</span>
              <b className="text-base text-navy">{loading ? "-" : total.toLocaleString()}</b>
            </Donut>
            <ul className="space-y-2 text-xs">
              <li className="flex items-center gap-1.5"><i className="inline-block size-2.5 rounded-full bg-emerald-500" />Present <b className="ml-1">{present} ({pctOf(present, total).toFixed(0)}%)</b></li>
              <li className="flex items-center gap-1.5"><i className="inline-block size-2.5 rounded-full bg-red-500" />Absent <b className="ml-1">{absent} ({pctOf(absent, total).toFixed(0)}%)</b></li>
              <li className="flex items-center gap-1.5"><i className="inline-block size-2.5 rounded-full bg-amber-400" />Late <b className="ml-1">{late} ({pctOf(late, total).toFixed(0)}%)</b></li>
              {leave > 0 && <li className="flex items-center gap-1.5"><i className="inline-block size-2.5 rounded-full bg-blue-500" />Leave <b className="ml-1">{leave}</b></li>}
            </ul>
          </div>
        )}
      </Link>
    </div>
  );
}

// ---------- A bar chart: day by day, one bar for each campus ----------
// a rounded step for the side scale (so the scale reads like 60K, 120K, 180K, 240K)
function niceStep(max: number) {
  if (max <= 0) return 15000;
  const rough = max / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(rough)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * mag >= rough) return m * mag;
  return 10 * mag;
}
const axisText = (n: number) => (n >= 1000000 ? +(n / 1000000).toFixed(1) + "M" : n >= 1000 ? +(n / 1000).toFixed(1) + "K" : String(n));

function BarChart({
  data,
  names,
  loading,
  selected,
  onBarClick,
  unit = "money",
  highlightKey,
}: {
  data: { key: string; label: string; values: number[] }[];
  names: string[];
  loading: boolean;
  selected?: { key: string; idx: number } | null;
  onBarClick?: (key: string, idx: number) => void;
  unit?: "money" | "count";
  highlightKey?: string;
}) {
  const max = Math.max(0, ...data.flatMap((m) => m.values));
  const step = niceStep(max);
  const axisMax = step * 4;
  const ticks = [0, 1, 2, 3, 4].map((i) => i * step);
  const H = 170;
  return (
    <div className="min-w-0">
      <div className="flex">
        <div className="relative mr-2 w-10 shrink-0" style={{ height: H }}>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 translate-y-1/2 text-[0.6rem] text-slate-700" style={{ bottom: (t / axisMax) * 100 + "%" }}>
              {axisText(t)}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative border-b border-l border-slate-300" style={{ height: H }}>
            {ticks.slice(1).map((t) => (
              <div key={t} className="absolute inset-x-0 border-t border-slate-200" style={{ bottom: (t / axisMax) * 100 + "%" }} />
            ))}
            <div className="absolute inset-0 flex">
              {data.map((m) => (
                <div key={m.key} className={"flex h-full min-w-0 flex-1 items-end justify-center gap-0.5 px-0.5" + (highlightKey === m.key ? " rounded-t bg-blue-100/70" : "")}>
                  {m.values.map((v, i) => {
                    const isSel = !!selected && selected.key === m.key && selected.idx === i;
                    return (
                      <div
                        key={i}
                        title={`${names[i]} - ${m.label}: ${unit === "count" ? v.toLocaleString() : money(v)}`}
                        onClick={onBarClick ? () => onBarClick(m.key, i) : undefined}
                        className={"w-2.5 max-w-[30%] rounded-t " + (onBarClick ? "cursor-pointer hover:opacity-80 " : "") + (isSel ? "outline outline-2 outline-offset-1 outline-slate-700" : "")}
                        style={{ height: loading ? 0 : (v / axisMax) * 100 + "%", minHeight: v > 0 ? 2 : 0, background: campusColor(names[i]) }}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
          <div className="flex">
            {data.map((m) => (
              <div key={m.key} className={"min-w-0 flex-1 whitespace-nowrap pt-1 text-center text-[0.58rem] " + (highlightKey === m.key ? "font-bold text-navy" : "text-slate-700")}>{m.label}</div>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-navy">
        {names.map((n) => (
          <span key={n} className="flex items-center gap-1.5">
            <i className="inline-block size-2.5 rounded-full" style={{ background: campusColor(n) }} />
            {n}
          </span>
        ))}
      </div>
    </div>
  );
}

interface Activity { title: string; name: string; ts: string; hasTime: boolean; tag: string; tagColor: string; campus: string; dayKey?: string; by?: string }

export default function Dashboard() {
  // who is logged in: the admin starts on All Campuses, a campus user starts on their own campus.
  // Everyone can switch the dropdown to look at other campuses (the dashboard is read only).
  const { profile, isAdmin, campus: myCampus, can } = useProfile();

  const [teachers, setTeachers] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [fees, setFees] = useState<any[]>([]);
  const [attendance, setAttendance] = useState<any[]>([]);
  const [apps, setApps] = useState<any[]>([]);
  // the time at which each fee receipt was entered (receipt no -> time stamp), read from the fee collection records
  const [receiptTimes, setReceiptTimes] = useState<Record<string, string>>({});
  // who collected each fee receipt (receipt no -> name of the user)
  const [receiptBy, setReceiptBy] = useState<Record<string, string>>({});
  const [ledger, setLedger] = useState<any[]>([]);
  // the monthly fee of every class (from the Fee Structure)
  const [structure, setStructure] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);
  const [now, setNow] = useState<Date | null>(null);
  // null = nothing picked yet, so the default is used (admin: All Campuses, campus user: own campus)
  const [campusSel, setCampusSel] = useState<string | null>(null);
  const campus = campusSel ?? (isAdmin ? "" : myCampus);
  // true while a campus user is looking at any campus other than their own (or at All Campuses)
  // the admin and the All-Campuses account may look at every campus, so they never get this notice
  const seeAll = isAdmin || (!!profile && (!myCampus || /^all\b/i.test(myCampus)));
  const viewingOthers = !seeAll && norm(campus) !== norm(myCampus);
  // the Class-wise Fee Collection table at the bottom
  const [period, setPeriod] = useState("day");
  // the date chosen at the top of the dashboard ("" = today)
  const [dateSel, setDateSel] = useState("");
  // the range of the Fee Collection box and of the Expenses box
  const [colRange, setColRange] = useState("day");
  const [expRange, setExpRange] = useState("day");
  // the Net Balance box starts with Today; the other days can be chosen from its drop down
  const [netRange, setNetRange] = useState("day");
  const [ownerRows, setOwnerRows] = useState<any[]>([]);
  // how many days the two charts show (the days end at the chosen date)
  const [chartDays, setChartDays] = useState("10");
  // the range of the Expenses chart: 1 = Today (the chosen date), y = Yesterday, 7, 10, month = this month up to the chosen date
  const [expPeriod, setExpPeriod] = useState("10");
  // the full screen Fee Collection report (opened from the Fee Collection chart)
  const [feeRep, setFeeRep] = useState<null | { from: string; to: string; campusKey: string }>(null);
  const [repSearch, setRepSearch] = useState("");
  const [repLimit, setRepLimit] = useState(100);
  // the bar of the expenses chart that was clicked (to see which expenses it is made of)
  const [expSel, setExpSel] = useState<{ key: string; idx: number } | null>(null);
  // the Fees Received by Month chart: the month the fee belongs to, the month it was received in ("" = the default), and what the bars show
  const [feeSelState, setFeeSelState] = useState("");
  const [rcvSelState, setRcvSelState] = useState("");
  const [lateMetric, setLateMetric] = useState<"count" | "amount">("count");
  // the list of students that is open on the screen: all students, or the students of one campus
  const [studentList, setStudentList] = useState<{ title: string; campusKey: string } | null>(null);
  const [listSearch, setListSearch] = useState("");
  const [listLimit, setListLimit] = useState(100);

  useEffect(() => {
    setNow(new Date());
  }, []);

  const todayIso = now ? toISO(now) : "";
  const day = dateSel || todayIso;
  const isToday = day === todayIso;
  const dayLabel = day ? new Date(day + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "";
  const dayShort = day ? new Date(day + "T12:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "";

  useEffect(() => {
    // wait until we know who is logged in
    if (!profile) return;
    async function load() {
      setLoading(true);
      const from = new Date();
      from.setDate(from.getDate() - 365);
      const [t, c, f, a, ap, le, st, fs] = await Promise.all([
        fetchAll("teachers", "*"),
        fetchClasses(),
        fetchAll("student_fees", "id,student_id,student_name,grade,campus,fee_type,period,amount,paid_amount,status,due_date,paid_date,receipt_no,created_at", "id"),
        fetchAttendance(toISO(from)),
        fetchAll("applications", "*"),
        fetchLedger(),
        fetchAll("students", "*", "id"),
        fetchAll("fee_structure", "grade,monthly_fee"),
      ]);
      setTeachers(t.rows);
      setClasses(c.rows);
      setFees(f.rows);
      setApps(ap.rows);
      setLedger(le.rows);
      // money taken by the owner (only Approved entries); if this cannot be read it is counted as 0
      try {
        const ow = await fetchAll("owner_withdrawals", "withdraw_date,campus,amount,status", "id");
        setOwnerRows(ow.error ? [] : ow.rows.filter((r) => norm(r.status) === "approved"));
      } catch {
        setOwnerRows([]);
      }
      setStudents(st.rows);
      setAttendance(a.rows);
      // the time of each receipt; if this table has no time column the times are just not shown
      try {
        let rc = await fetchAll("fee_collections", "receipt_no,created_at,collected_by_name");
        // if the name column is missing, still read the times
        if (rc.error) rc = await fetchAll("fee_collections", "receipt_no,created_at");
        const tm: Record<string, string> = {};
        const by: Record<string, string> = {};
        if (!rc.error) {
          rc.rows.forEach((x) => {
            const k = String(x.receipt_no ?? "");
            const t = String(x.created_at ?? "");
            if (k && t && (!tm[k] || t < tm[k])) tm[k] = t;
            if (k && x.collected_by_name) by[k] = String(x.collected_by_name);
          });
        }
        setReceiptTimes(tm);
        setReceiptBy(by);
      } catch {
        setReceiptTimes({});
        setReceiptBy({});
      }
      const s: Record<string, number> = {};
      fs.rows.forEach((r) => {
        s[normGrade(r.grade)] = num(r.monthly_fee);
      });
      setStructure(s);
      setErrors([t.error, c.error, f.error, a.error, ap.error, le.error, st.error, fs.error].filter(Boolean));
      setLoading(false);
    }
    load();
  }, [profile?.id, isAdmin, myCampus]);

  const inCampus = (r: any) => !campus || ck(r.campus) === ck(campus);
  const show = (n: number) => (loading ? "-" : n.toLocaleString());
  // true if a fee record was paid on the chosen date
  const paidOnDay = (r: any) => String(r.paid_date || "").slice(0, 10) === day;

  // ---- date ranges (everything is counted by the date the fee was paid, or the date of the expense) ----
  const monthKeyOf = (y: number, m: number) => new Date(y, m, 1).getFullYear() + "-" + String(new Date(y, m, 1).getMonth() + 1).padStart(2, "0");
  const dayY = day ? Number(day.slice(0, 4)) : new Date().getFullYear();
  const dayM = day ? Number(day.slice(5, 7)) - 1 : new Date().getMonth();
  const dayD = day ? Number(day.slice(8, 10)) : new Date().getDate();
  const weekStart = toISO(new Date(dayY, dayM, dayD - 6));
  const thisMonthKey = monthKeyOf(dayY, dayM);
  const lastMonthKey = monthKeyOf(dayY, dayM - 1);
  const makeRange = (range: string) => (dateStr: string) => {
    const d = String(dateStr || "").slice(0, 10);
    if (!d) return false;
    if (range === "week") return d >= weekStart && d <= day;
    if (range === "month") return d.slice(0, 7) === thisMonthKey && d <= day;
    if (range === "lastmonth") return d.slice(0, 7) === lastMonthKey;
    if (range === "all") return d <= day;
    return d === day;
  };
  const monthName = (key: string) => new Date(key + "-01T12:00:00").toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const rangeText = (range: string) =>
    range === "week" ? "in the last 7 days"
    : range === "month" ? "in " + monthName(thisMonthKey)
    : range === "lastmonth" ? "in " + monthName(lastMonthKey)
    : range === "all" ? "so far"
    : isToday ? "today" : "on " + dayShort;
  const inColRange = makeRange(colRange);
  const inExpRange = makeRange(expRange);
  const cutoff = (() => {
    if (period === "all" || period === "day" || period === "week" || !now) return "";
    const d = new Date(now);
    d.setMonth(d.getMonth() - Number(period));
    return toISO(d);
  })();

  // the campuses that are shown (all of them, or the one chosen at the top)
  const shownCampuses = campusList.filter((c) => !campus || ck(c.name) === ck(campus));
  const campusNames = shownCampuses.map((c) => campusShort(c.name));

  // ---------- Students ----------
  const activeStudents = students.filter(isActiveStudent);
  const totalActive = activeStudents.filter(inCampus).length;
  const activeOf = (c: unknown) => activeStudents.filter((s) => ck(s.campus) === ck(c));
  // classes and sections (from the classes table; if it has no campus column, every class is counted)
  const classesHaveCampus = classes.some((c) => "campus" in c);
  const scopedClasses = classesHaveCampus ? classes.filter(inCampus) : classes;
  const totalClasses = new Set(scopedClasses.map((c) => gradeKey(c.grade)).filter(Boolean)).size;
  const totalSections = new Set(scopedClasses.map((c) => gradeKey(c.grade) + "|" + norm(c.section)).filter((k) => !k.startsWith("|"))).size;

  // ---------- Fee Collection of the three campuses, with the percentage ----------
  // percentage = the fees collected in this month / the monthly fee of the active students of the campus (Free students pay nothing)
  const campusStats = shownCampuses.map((c) => {
    const mine = activeOf(c.name);
    const expected = mine.filter((s) => !s.is_free).reduce((t, s) => t + num(s.monthly_fee), 0);
    const ofCampus = fees.filter((r) => ck(r.campus) === ck(c.name));
    const collected = ofCampus.filter((r) => inColRange(r.paid_date)).reduce((t, r) => t + num(r.paid_amount), 0);
    // the percentage follows the range chosen in the dropdown: what was collected in that range / the monthly fee of the campus
    // (All Time: the monthly fee is counted for every month of the session so far, March to the chosen month)
    const monthsInRange = colRange === "all" ? Math.max(1, dayY * 12 + dayM - (2026 * 12 + 2) + 1) : 1;
    return { name: campusShort(c.name), students: mine.length, expected, collected, pct: pctOf(collected, expected * monthsInRange) };
  });
  const totalCollected = campusStats.reduce((t, c) => t + c.collected, 0);

  // ---------- Expenses of the three campuses ----------
  const isExpense = (e: any) => norm(e.type) === "expense";
  const expenseStats = shownCampuses.map((c) => ({
    name: campusShort(c.name),
    amount: ledger.filter((e) => isExpense(e) && ck(e.campus) === ck(c.name) && inExpRange(e.entry_date)).reduce((t, e) => t + num(e.amount), 0),
  }));
  const totalExpenses = expenseStats.reduce((t, c) => t + c.amount, 0);
  const maxExpense = Math.max(1, ...expenseStats.map((c) => c.amount));

  // ---------- Cash in Hand and Net Balance (same rules as the Ledger page) ----------
  // Cash in Hand = all income - all expenses - owner withdrawals (Approved), for the chosen campus, of all time
  const ledgerOfCampus = ledger.filter(inCampus);
  const ownerOfCampus = ownerRows.filter(inCampus);
  const allIncome = ledgerOfCampus.filter((e) => norm(e.type) === "income").reduce((t, e) => t + num(e.amount), 0);
  const allExpense = ledgerOfCampus.filter(isExpense).reduce((t, e) => t + num(e.amount), 0);
  const ownerAll = ownerOfCampus.reduce((t, w) => t + num(w.amount), 0);
  const cashInHand = allIncome - allExpense - ownerAll;
  // Net Balance = income - expenses - owner withdrawals, only in the range chosen in the box
  const inNetRange = makeRange(netRange);
  const netIncome = ledgerOfCampus.filter((e) => norm(e.type) === "income" && inNetRange(e.entry_date)).reduce((t, e) => t + num(e.amount), 0);
  const netExpense = ledgerOfCampus.filter((e) => isExpense(e) && inNetRange(e.entry_date)).reduce((t, e) => t + num(e.amount), 0);
  const netOwner = ownerOfCampus.filter((w) => inNetRange(w.withdraw_date)).reduce((t, w) => t + num(w.amount), 0);
  const netBalance = netIncome - netExpense - netOwner;

  // ---------- The two charts: the last days up to the chosen date, one bar for each campus ----------
  const nDays = Number(chartDays) || 10;
  const dayList = Array.from({ length: nDays }, (_, i) => {
    const d = new Date(dayY, dayM, dayD - (nDays - 1 - i));
    return { key: toISO(d), label: d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) };
  });
  const feeByDay = new Map<string, number>();
  fees.forEach((r) => {
    const d = String(r.paid_date || "").slice(0, 10);
    if (!d || num(r.paid_amount) <= 0) return;
    const k = ck(r.campus) + "|" + d;
    feeByDay.set(k, (feeByDay.get(k) || 0) + num(r.paid_amount));
  });
  const expByDay = new Map<string, number>();
  ledger.forEach((e) => {
    if (!isExpense(e)) return;
    const d = String(e.entry_date || "").slice(0, 10);
    if (!d) return;
    const k = ck(e.campus) + "|" + d;
    expByDay.set(k, (expByDay.get(k) || 0) + num(e.amount));
  });
  const feeChart = dayList.map((d) => ({ ...d, values: shownCampuses.map((c) => feeByDay.get(ck(c.name) + "|" + d.key) || 0) }));
  // the days of the Expenses chart (it has its own drop down)
  const expDayList = (() => {
    const mk = (offset: number) => {
      const d = new Date(dayY, dayM, dayD + offset);
      return { key: toISO(d), label: d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) };
    };
    if (expPeriod === "1") return [mk(0)];
    if (expPeriod === "y") return [mk(-1)];
    if (expPeriod === "month") return Array.from({ length: dayD }, (_, i) => mk(i + 1 - dayD));
    const n = expPeriod === "7" ? 7 : 10;
    return Array.from({ length: n }, (_, i) => mk(i - (n - 1)));
  })();
  const expChart = expDayList.map((d) => ({ ...d, values: shownCampuses.map((c) => expByDay.get(ck(c.name) + "|" + d.key) || 0) }));
  // the expenses that make the bar that was clicked
  const expDetail = (() => {
    if (!expSel) return null;
    const c = shownCampuses[expSel.idx];
    if (!c) return null;
    const rows = ledger
      .filter((e) => isExpense(e) && ck(e.campus) === ck(c.name) && String(e.entry_date || "").slice(0, 10) === expSel.key)
      .sort((a, b) => num(b.amount) - num(a.amount));
    return { campus: campusShort(c.name), key: expSel.key, rows, total: rows.reduce((t, e) => t + num(e.amount), 0) };
  })();

  // ---------- Fees Received by Month: the fees of one month, and the month each of them was received in ----------
  // default: last month's fees, received this month
  const feeSel = feeSelState || lastMonthKey;
  const rcvSel = rcvSelState || thisMonthKey;
  // received month -> campus -> how many fees and how much money (only the fees of the chosen fee month)
  const lateData = useMemo(() => {
    const out = new Map<string, Map<string, { count: number; amount: number }>>();
    fees.forEach((r) => {
      const paid = num(r.paid_amount);
      const rm = String(r.paid_date || "").slice(0, 7);
      if (paid <= 0 || !/^\d{4}-\d{2}$/.test(rm) || feeMonthOfRow(r) !== feeSel) return;
      const byCampus = out.get(rm) || new Map<string, { count: number; amount: number }>();
      const cur = byCampus.get(ck(r.campus)) || { count: 0, amount: 0 };
      cur.count += 1;
      cur.amount += paid;
      byCampus.set(ck(r.campus), cur);
      out.set(rm, byCampus);
    });
    return out;
  }, [fees, feeSel]);
  // the months of the two dropdowns: every month that has a fee or a payment
  const monthChoices = useMemo(() => {
    const a = new Set<string>();
    fees.forEach((r) => {
      const fm = feeMonthOfRow(r);
      if (/^\d{4}-\d{2}$/.test(fm)) a.add(fm);
      const rm = String(r.paid_date || "").slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(rm)) a.add(rm);
    });
    return Array.from(a);
  }, [fees]);
  const monthList = Array.from(new Set([...monthChoices, feeSel, rcvSel])).sort();
  const lateMonths = Array.from(new Set([...Array.from(lateData.keys()), rcvSel])).sort().slice(-12);
  const lateAgg = (rm: string, c: { name: string }) => lateData.get(rm)?.get(ck(c.name)) || { count: 0, amount: 0 };
  const lateChart = lateMonths.map((rm) => ({
    key: rm,
    label: new Date(rm + "-01T12:00:00").toLocaleDateString("en-GB", { month: "short", year: "2-digit" }),
    values: shownCampuses.map((c) => (lateMetric === "count" ? lateAgg(rm, c).count : lateAgg(rm, c).amount)),
  }));
  const lateSel = shownCampuses.map((c) => ({ name: campusShort(c.name), ...lateAgg(rcvSel, c) }));
  const lateCount = lateSel.reduce((t, c) => t + c.count, 0);
  const lateAmount = lateSel.reduce((t, c) => t + c.amount, 0);

  // ---------- Teachers ----------
  const activeTeachers = teachers.filter((t) => !["left", "inactive", "resigned", "terminated"].includes(norm(t.status)));
  const teachersOf = (c: unknown) => activeTeachers.filter((t) => ck(t.campus) === ck(c));

  // ---------- Attendance (the chosen date, or a month chosen inside the card) ----------
  const attOf = (type: string) =>
    attendance.filter((r) => inCampus(r) && (r.person_type || "student") === type && String(r.date) <= todayIso);
  const studentAtt = attOf("student");
  const teacherAtt = attOf("teacher");
  const staffAtt = attOf("staff");
  const teachersPresent = teacherAtt.filter((r) => String(r.date) === day && norm(r.status) === "present").length;

  // ---------- Class-wise fee collection ----------
  // Every class (P.G to Ten) is always listed, also when it has no fees.
  // Today / Last 7 Days:  Collected = fees paid in that time, Pending = fees still unpaid (due up to the chosen date), Total Fee = Collected + Pending.
  // The other periods:    Total Fee = fees that fall due in the period, Collected = what was paid of them, Pending = what is still unpaid of them.
  const windowMode = period === "day" || period === "week";
  const inWeekPaid = makeRange("week");
  const byClass = new Map<string, { total: number; paid: number; pending: number }>();
  GRADES.forEach((g) => byClass.set(g, { total: 0, paid: 0, pending: 0 }));
  const bucket = (r: any) => {
    const k = gradeKey(r.grade) || "No Class";
    const cur = byClass.get(k) || { total: 0, paid: 0, pending: 0 };
    byClass.set(k, cur);
    return cur;
  };
  fees.filter((r) => inCampus(r)).forEach((r) => {
    if (windowMode) {
      const paidIn = period === "day" ? paidOnDay(r) : inWeekPaid(r.paid_date);
      const got = paidIn ? num(r.paid_amount) : 0;
      const owed = feeDate(r) <= day ? pendingOf(r) : 0;
      if (got <= 0 && owed <= 0) return;
      const cur = bucket(r);
      cur.paid += got;
      cur.pending += owed;
      cur.total += got + owed;
    } else if (!cutoff || feeDate(r) >= cutoff) {
      const cur = bucket(r);
      cur.total += num(r.amount);
      cur.paid += num(r.paid_amount);
      cur.pending += pendingOf(r);
    }
  });
  const classFees = Array.from(byClass.entries())
    .filter(([k, v]) => GRADES.includes(k) || v.total > 0 || v.paid > 0 || v.pending > 0)
    .sort((a, b) => {
      const ia = GRADES.indexOf(a[0]), ib = GRADES.indexOf(b[0]);
      return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
    });

  // overall total of the class-wise table
  const grand = classFees.reduce((t, [, v]) => ({ total: t.total + v.total, paid: t.paid + v.paid, pending: t.pending + v.pending }), { total: 0, paid: 0, pending: 0 });
  const longDate = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  const periodLabel =
    period === "day" ? (isToday ? "Today (" + dayShort + ")" : dayShort)
    : period === "week" ? "Last 7 Days (" + longDate(weekStart) + " to " + dayShort + ")"
    : PERIODS.find((x) => x.v === period)?.t || "";
  const periodNote =
    period === "day" || period === "week"
      ? "Collected = fees paid " + (period === "day" ? (isToday ? "today" : "on " + dayShort) : "in the last 7 days") + ". Pending = fees still unpaid up to " + dayShort + ". Total Fee = Collected + Pending."
      : "Total Fee = fees that fall due in this period. Collected = paid of them. Pending = still unpaid of them.";

  function printClassFees() {
    const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const line = (name: string, v: { total: number; paid: number; pending: number }, cls = "") =>
      `<tr class="${cls}"><td class="l">${esc(name)}</td><td>${money(v.total)}</td><td>${money(v.paid)}</td><td>${money(v.pending)}</td><td>${pctOf(v.paid, v.total).toFixed(0)}%</td><td>${pctOf(v.pending, v.total).toFixed(0)}%</td></tr>`;
    const body = classFees.map(([cls, v]) => line(cls, v)).join("") + line("TOTAL", grand, "t");
    const w = window.open("", "_blank");
    if (!w) {
      alert("Please allow pop-ups to print this report.");
      return;
    }
    w.document.write(`<html><head><title>Class-wise Fee Collection</title><style>
      @page{size:A4 portrait;margin:12mm}
      body{font-family:Arial,sans-serif;color:#0a1f5c;margin:0}
      h1{text-align:center;font-size:18px;margin:0 0 2px} h2{text-align:center;font-size:14px;margin:0 0 8px}
      .m{display:flex;justify-content:space-between;font-size:11px;margin-bottom:8px}
      .s{display:flex;gap:8px;margin-bottom:10px}
      .s div{flex:1;border:1px solid #9db4e6;border-radius:6px;padding:6px 8px;font-size:11px} .s b{display:block;font-size:15px;margin-top:2px}
      table{width:100%;border-collapse:collapse;font-size:12px}
      th,td{border:1px solid #9db4e6;padding:6px 8px;text-align:right} th{background:#e9efff} td.l,th.l{text-align:left}
      tr.t td{background:#f1f5ff;font-weight:bold}
      .n{font-size:10px;color:#555;margin-top:8px}
    </style></head><body>
      <h1>Muslim Model High School Pattoki</h1><h2>Class-wise Fee Collection</h2>
      <div class="m"><span>Period: <b>${esc(periodLabel)}</b></span><span>Campus: <b>${esc(campus || "All Campuses")}</b></span><span>Printed on: ${esc(new Date().toLocaleString("en-GB"))}</span></div>
      <div class="s"><div>Total Fee<b>${money(grand.total)}</b></div><div>Collected<b>${money(grand.paid)}</b></div><div>Pending<b>${money(grand.pending)}</b></div><div>Pending %<b>${pctOf(grand.pending, grand.total).toFixed(0)}%</b></div></div>
      <table><thead><tr><th class="l">Class</th><th>Total Fee</th><th>Collected</th><th>Pending</th><th>% Collected</th><th>% Pending</th></tr></thead><tbody>${body}</tbody></table>
      <div class="n">${esc(periodNote)}</div>
    </body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  }

  // ---------- The list of students that is open on the screen ----------
  const listRows = (() => {
    if (!studentList) return [];
    const q = listSearch.trim().toLowerCase();
    return activeStudents
      .filter((s) => !studentList.campusKey || ck(s.campus) === studentList.campusKey)
      .filter((s) => !q || [String(s.name ?? ""), fatherOf(s), String(s.registration_number ?? "")].some((v) => v.toLowerCase().includes(q)))
      .sort((a, b) => String(a.name ?? "").localeCompare(String(b.name ?? "")));
  })();
  // the actual fee of a student and the discount (the Fee Structure fee minus the fee of the student)
  const feeInfo = (s: any) => {
    if (s.is_free) return { fee: "Free", discount: "-" };
    const own = num(s.monthly_fee);
    const full = structure[normGrade(s.grade)];
    const discount = full != null && own < full ? money(full - own) : "-";
    return { fee: own > 0 ? money(own) : "-", discount };
  };
  function openList(title: string, campusKey: string) {
    setStudentList({ title, campusKey });
    setListSearch("");
    setListLimit(100);
  }

  // ---------- Recent activity of the chosen date (real records) ----------
  const activity: Activity[] = [];
  // a fee row without a campus takes the campus of its student
  const studentCampus = new Map<string, string>(students.map((x) => [String(x.id), String(x.campus ?? "")]));
  const receipts = new Map<string, { name: string; grade: string; total: number; date: string; campus: string; time: string; by: string }>();
  fees.filter((r) => inCampus(r) && r.paid_date && num(r.paid_amount) > 0).forEach((r) => {
    const k = r.receipt_no || r.id;
    const cur = receipts.get(k) || { name: r.student_name, grade: gradeKey(r.grade), total: 0, date: String(r.paid_date), campus: String(r.campus || studentCampus.get(String(r.student_id)) || ""), time: receiptTimes[String(r.receipt_no ?? "")] || "", by: receiptBy[String(r.receipt_no ?? "")] || "" };
    cur.total += num(r.paid_amount);
    receipts.set(k, cur);
  });
  receipts.forEach((r) =>
    activity.push({ title: "Fee Received", name: `${r.name} (${r.grade || "-"}) - ${money(r.total)}`, ts: r.time || r.date, hasTime: !!r.time, dayKey: r.date.slice(0, 10), tag: "Paid", tagColor: "bg-emerald-100 text-emerald-700", campus: r.campus, by: r.by })
  );
  apps.filter(inCampus).forEach((a) =>
    activity.push({
      title: "New Application",
      name: `${a.name} (${gradeKey(a.grade) || "-"})`,
      ts: String(a.created_at || ""),
      hasTime: true,
      tag: a.status === "Approved" ? "Admitted" : a.status || "Pending",
      tagColor: a.status === "Approved" ? "bg-blue-100 text-brand" : "bg-violet-100 text-violet-700",
      campus: String(a.campus ?? ""),
      by: String(a.created_by_name ?? ""),
    })
  );
  teachers.filter(inCampus).forEach((t) =>
    activity.push({ title: "New Teacher Added", name: String(t.name ?? t.full_name ?? t.teacher_name ?? "Teacher"), ts: String(t.created_at || ""), hasTime: true, tag: "Staff", tagColor: "bg-blue-100 text-brand", campus: String(t.campus ?? ""), by: String(t.created_by_name ?? "") })
  );
  // the local date of an activity (a time stamp is converted to the local date, so night entries stay on the right day)
  const activityDay = (a: Activity) => {
    if (a.dayKey) return a.dayKey;
    if (!a.hasTime) return a.ts.slice(0, 10);
    const d = new Date(a.ts);
    return isNaN(d.getTime()) ? "" : toISO(d);
  };
  const recent = activity.filter((a) => a.ts && activityDay(a) === day).sort((a, b) => (a.ts < b.ts ? 1 : -1)).slice(0, 50);
  const fmtWhen = (a: Activity) => {
    const d = new Date(a.hasTime ? a.ts : a.ts + "T12:00:00");
    if (isNaN(d.getTime())) return "";
    const date = d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
    return a.hasTime ? d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }) + "\n" + date : date;
  };

  // ---------- The full screen Fee Collection report (which students paid, how much, how many slips, class by class) ----------
  const fmtD = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  const rep = (() => {
    if (!feeRep) return null;
    type R = { no: string; time: string; date: string; sid: string; name: string; grade: string; campus: string; heads: string[]; total: number; by: string };
    const map = new Map<string, R>();
    fees.forEach((r) => {
      const d = String(r.paid_date || "").slice(0, 10);
      if (!d || num(r.paid_amount) <= 0 || d < feeRep.from || d > feeRep.to || !inCampus(r)) return;
      const cmp = String(r.campus || studentCampus.get(String(r.student_id)) || "");
      if (feeRep.campusKey && ck(cmp) !== feeRep.campusKey) return;
      const k = String(r.receipt_no || r.id);
      const cur = map.get(k) || { no: String(r.receipt_no || "-"), time: receiptTimes[String(r.receipt_no ?? "")] || "", date: d, sid: String(r.student_id ?? r.student_name), name: String(r.student_name ?? ""), grade: gradeKey(r.grade), campus: cmp, heads: [], total: 0, by: receiptBy[String(r.receipt_no ?? "")] || "" };
      cur.total += num(r.paid_amount);
      cur.heads.push(String(r.fee_type ?? "Fee") + (r.period ? " (" + r.period + ")" : ""));
      map.set(k, cur);
    });
    const list = Array.from(map.values()).sort((a, b) => ((b.time || b.date) < (a.time || a.date) ? -1 : 1));
    const group = (keyOf: (r: R) => string) => {
      const g = new Map<string, { students: Set<string>; slips: number; amount: number }>();
      list.forEach((r) => {
        const k = keyOf(r) || "-";
        const cur = g.get(k) || { students: new Set<string>(), slips: 0, amount: 0 };
        cur.students.add(r.sid);
        cur.slips += 1;
        cur.amount += r.total;
        g.set(k, cur);
      });
      return Array.from(g.entries());
    };
    const gi = (g: string) => { const i = GRADES.findIndex((x) => normGrade(x) === normGrade(g)); return i < 0 ? 999 : i; };
    const byClass = group((r) => r.grade).sort((a, b) => gi(a[0]) - gi(b[0]));
    const byCampus = group((r) => campusShort(r.campus));
    const total = list.reduce((t, r) => t + r.total, 0);
    const students = new Set(list.map((r) => r.sid)).size;
    return { list, byClass, byCampus, total, students, slips: list.length };
  })();
  // opens the report for the range chosen in the Fee Collection box (and for one campus when its row is clicked)
  function openFeeReport(campusKey: string) {
    let from = day, to = day;
    if (colRange === "week") from = weekStart;
    else if (colRange === "month") from = thisMonthKey + "-01";
    else if (colRange === "lastmonth") {
      from = lastMonthKey + "-01";
      to = toISO(new Date(Number(lastMonthKey.slice(0, 4)), Number(lastMonthKey.slice(5, 7)), 0));
    } else if (colRange === "all") from = "2000-01-01";
    setFeeRep({ from, to, campusKey });
    setRepSearch("");
    setRepLimit(100);
  }
  const repPeriodText = feeRep ? (feeRep.from === feeRep.to ? fmtD(feeRep.from) : fmtD(feeRep.from) + " - " + fmtD(feeRep.to)) : "";
  const repCampusText = feeRep && feeRep.campusKey ? (campusList.find((c) => ck(c.name) === feeRep.campusKey)?.name || feeRep.campusKey) : campus || "All Campuses";

  function printFeeReport() {
    if (!rep) return;
    const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const grp = (rows: [string, { students: Set<string>; slips: number; amount: number }][]) =>
      rows.map(([n, v]) => `<tr><td class="l">${esc(n)}</td><td>${v.students.size}</td><td>${v.slips}</td><td>${money(v.amount)}</td></tr>`).join("") +
      `<tr class="t"><td class="l">TOTAL</td><td>${rep.students}</td><td>${rep.slips}</td><td>${money(rep.total)}</td></tr>`;
    const rows = rep.list
      .map((r, i) => `<tr><td>${i + 1}</td><td class="l">${esc(r.time ? new Date(r.time).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }) : "-")}</td><td class="l">${esc(r.no)}</td><td class="l">${esc(r.name)}</td><td class="l">${esc(r.grade || "-")}</td><td class="l">${esc(campusShort(r.campus))}</td><td class="l">${esc(r.heads.join(", "))}</td><td class="l">${esc(r.by || "-")}</td><td>${money(r.total)}</td></tr>`)
      .join("");
    const w = window.open("", "_blank");
    if (!w) {
      alert("Please allow pop-ups to print this report.");
      return;
    }
    w.document.write(`<html><head><title>Fee Collection Report</title><style>
      @page{size:A4 landscape;margin:10mm}
      body{font-family:Arial,sans-serif;color:#0a1f5c;margin:0}
      h1{text-align:center;font-size:18px;margin:0 0 2px} h2{text-align:center;font-size:14px;margin:0 0 8px} h3{font-size:13px;margin:12px 0 4px}
      .m{display:flex;justify-content:space-between;font-size:11px;margin-bottom:8px}
      .s{display:flex;gap:8px;margin-bottom:6px}
      .s div{flex:1;border:1px solid #9db4e6;border-radius:6px;padding:6px 8px;font-size:11px} .s b{display:block;font-size:15px;margin-top:2px}
      table{width:100%;border-collapse:collapse;font-size:11px}
      th,td{border:1px solid #9db4e6;padding:4px 6px;text-align:right} th{background:#e9efff} td.l,th.l{text-align:left}
      tr.t td{background:#f1f5ff;font-weight:bold}
    </style></head><body>
      <h1>Muslim Model High School Pattoki</h1><h2>Fee Collection Report</h2>
      <div class="m"><span>Period: <b>${esc(repPeriodText)}</b></span><span>Campus: <b>${esc(repCampusText)}</b></span><span>Printed on: ${esc(new Date().toLocaleString("en-GB"))}</span></div>
      <div class="s"><div>Total Collected<b>${money(rep.total)}</b></div><div>Fee Slips<b>${rep.slips}</b></div><div>Students<b>${rep.students}</b></div></div>
      <h3>Class-wise</h3>
      <table><thead><tr><th class="l">Class</th><th>Students</th><th>Slips</th><th>Amount</th></tr></thead><tbody>${grp(rep.byClass)}</tbody></table>
      <h3>Campus-wise</h3>
      <table><thead><tr><th class="l">Campus</th><th>Students</th><th>Slips</th><th>Amount</th></tr></thead><tbody>${grp(rep.byCampus)}</tbody></table>
      <h3>Fee slips</h3>
      <table><thead><tr><th>#</th><th class="l">Time</th><th class="l">Receipt</th><th class="l">Student</th><th class="l">Class</th><th class="l">Campus</th><th class="l">Fee</th><th class="l">Collected by</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table>
    </body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  }

  const rangeSelect = (value: string, onChange: (v: string) => void) => (
    <select className={field} value={value} onChange={(e) => onChange(e.target.value)} aria-label="Select range">
      {RANGES.map((r) => (
        <option key={r.v} value={r.v}>{r.v === "day" && !isToday ? "Selected Date" : r.t}</option>
      ))}
    </select>
  );

  return (
    <main className="flex w-full min-w-0 flex-col gap-3 px-4 pb-4 pt-2">
      {/* One row: welcome on the left, date + campus + bell + profile on the right (wraps on a narrow window) */}
      <header className="flex flex-wrap items-center justify-between gap-3 lg:flex-nowrap">
        <div className="min-w-0 shrink lg:flex-1">
          <h1 className="text-2xl font-bold leading-tight text-navy">Welcome Back, {profile?.fullName || "Admin"}!</h1>
          <p className="text-xs text-slate-700">Here&apos;s what&apos;s happening at Muslim Model High School Pattoki.</p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {/* date button: choose a date and the whole dashboard shows the data of that date */}
          <label className="relative flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-navy hover:bg-blue-50">
            <Calendar className="size-3.5 text-brand" />
            <span>{dayLabel}{isToday ? " (Today)" : ""}</span>
            <ChevronDown className="size-3.5 text-slate-700" />
            <input
              type="date"
              aria-label="Select date"
              value={day}
              max={todayIso}
              onChange={(e) => setDateSel(e.target.value)}
              onClick={(e) => {
                try {
                  (e.currentTarget as any).showPicker?.();
                } catch {
                  /* the browser does not support showPicker, the normal date field still works */
                }
              }}
              className="absolute inset-0 size-full cursor-pointer opacity-0"
            />
          </label>
          {!isToday && (
            <button type="button" onClick={() => setDateSel("")} className="rounded-lg border border-brand px-2 py-1.5 text-xs font-medium text-brand hover:bg-blue-50">
              Today
            </button>
          )}
          {/* every user gets the dropdown; a campus user starts on their own campus */}
          <label className="flex items-center gap-1 rounded-lg border border-violet-600 bg-violet-600 px-2 py-1.5 text-xs font-medium text-white">
            <Building2 className="size-3.5 text-white" />
            <select className="bg-transparent text-white outline-none" value={campus} onChange={(e) => { setCampusSel(e.target.value); setExpSel(null); }}>
              <option value="" className="text-black">All Campuses</option>
              {campusList.map((c) => <option key={c.name} value={c.name} className="text-black">{c.name}</option>)}
            </select>
          </label>
          <Bell className="size-5 text-navy" />
          <div className="flex items-center gap-2">
            <div className="grid size-10 place-items-center rounded-full bg-navy text-white">{(profile?.fullName || "A").trim()[0]?.toUpperCase()}</div>
            <div className="leading-tight">
              <b className="text-sm">{profile?.fullName || "Admin"}</b>
              <small className="block text-xs text-slate-700">{isAdmin ? "Administrator" : "Campus Staff"}</small>
            </div>
          </div>
        </div>
      </header>

      {viewingOthers && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <Lock className="size-4 shrink-0" />
          <span>
            You are viewing {campus ? <b>{campus}</b> : <b>all campuses</b>}. You can only view the data of other campuses.
            Only <b>{myCampus}</b> can be changed.
          </span>
        </div>
      )}

      {errors.length > 0 && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          Some data could not be loaded: {errors.join(" | ")}
        </div>
      )}

      {/* The six main boxes (3 rows x 2) on the left, Quick Actions and Recent Activity on the right.
          minmax(0, ...) keeps the three columns in their 1 : 1 : 0.75 shape, whatever is inside them. */}
      {/* On top: Cash in Hand and Net Balance */}
      <section className="grid w-full grid-cols-2 gap-3">
        <div className={clickCard + " flex items-center gap-3"}>
          <div className="grid size-12 shrink-0 place-items-center rounded-full bg-emerald-100">
            <Wallet className="size-5 text-emerald-600" />
          </div>
          <div>
            <h3 className="text-xs font-semibold text-navy">Cash in Hand</h3>
            <div className={"text-2xl font-bold " + (cashInHand < 0 ? "text-red-600" : "text-navy")}>{loading ? "-" : money(cashInHand)}</div>
            <p className="text-[0.65rem] text-slate-700">All income - expenses - owner withdrawals (all time) - {campus ? campusShort(campus) : "all campuses"}</p>
          </div>
        </div>
        <div className={clickCard + " flex items-center gap-3"}>
          <div className="grid size-12 shrink-0 place-items-center rounded-full bg-blue-100">
            <Scale className="size-5 text-brand" />
          </div>
          <div className="flex-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-navy">Net Balance</h3>
              {rangeSelect(netRange, setNetRange)}
            </div>
            <div className={"text-2xl font-bold " + (netBalance < 0 ? "text-red-600" : "text-navy")}>{loading ? "-" : money(netBalance)}</div>
            <p className="text-[0.65rem] text-slate-700">Income - expenses - owner withdrawals {rangeText(netRange)} - {campus ? campusShort(campus) : "all campuses"}</p>
          </div>
        </div>
      </section>

      <section className="grid w-full grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.75fr)] gap-3">
        {/* Row 1, left: Fee Collection of the three campuses */}
        <div className={clickCard + " col-start-1 row-start-1 flex h-full min-w-0 flex-col"}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-semibold text-navy"><Wallet className="size-4 text-brand" /> Fee Collection</h3>
            {rangeSelect(colRange, setColRange)}
          </div>
          <div role="button" tabIndex={0} onClick={() => openFeeReport("")} onKeyDown={(e) => { if (e.key === "Enter") openFeeReport(""); }} className="flex flex-1 cursor-pointer flex-col justify-center" title="Click to open the full report">
            <div className="flex items-center justify-between gap-2">
              <div className="text-3xl font-bold text-navy">{loading ? "-" : money(totalCollected)}</div>
              <span className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[0.7rem] font-medium text-brand"><Maximize2 className="size-3.5" /> Full Report</span>
            </div>
            <p className="mb-3 text-[0.65rem] text-slate-700">Fees collected {rangeText(colRange)} - {campus ? campusShort(campus) : "all campuses"}</p>
            <div className="flex flex-col gap-2.5">
              {campusStats.map((c) => (
                <div key={c.name} className="text-xs" onClick={(e) => { e.stopPropagation(); openFeeReport(ck(c.name)); }}>
                  <div className="mb-0.5 flex items-center justify-between gap-2 text-navy">
                    <span className="flex items-center gap-1.5 font-medium">
                      <i className="inline-block size-2.5 rounded-full" style={{ background: campusColor(c.name) }} />
                      {c.name}
                    </span>
                    <span className="flex items-center gap-2">
                      <b>{loading ? "-" : money(c.collected)}</b>
                      <span
                        className="rounded-full px-1.5 py-0.5 text-[0.62rem] font-medium"
                        style={{ background: campusColor(c.name) + "22", color: campusColor(c.name) }}
                        title="Fees collected this month / monthly fee of the active students of the campus"
                      >
                        {loading ? "-" : c.pct.toFixed(0) + "%"}
                      </span>
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full" style={{ width: Math.min(100, c.pct) + "%", background: campusColor(c.name) }} />
                  </div>
                  <div className="mt-0.5 text-[0.6rem] text-slate-600">{c.students.toLocaleString()} active students</div>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[0.6rem] text-slate-600">
              % = fees collected {rangeText(colRange)} / monthly fee of the active students of the campus{colRange === "all" ? " (for all the months so far)" : ""}.
            </p>
            <p className="mt-1 text-[0.6rem] font-medium text-brand">Click here (or on a campus) to see the full report: students, slips and amounts.</p>
          </div>
        </div>

        {/* Row 1, middle: Expenses of the three campuses */}
        <div className={clickCard + " col-start-2 row-start-1 flex h-full min-w-0 flex-col"}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-semibold text-navy"><Receipt className="size-4 text-brand" /> Expenses</h3>
            {rangeSelect(expRange, setExpRange)}
          </div>
          <Link href={ROUTES.expenses} className="flex flex-1 flex-col justify-center">
            <div className="text-3xl font-bold text-navy">{loading ? "-" : money(totalExpenses)}</div>
            <p className="mb-3 text-[0.65rem] text-slate-700">Expenses {rangeText(expRange)} - {campus ? campusShort(campus) : "all campuses"} (from the Ledger)</p>
            <div className="flex flex-col gap-2.5">
              {expenseStats.map((c) => (
                <div key={c.name} className="text-xs">
                  <div className="mb-0.5 flex items-center justify-between text-navy">
                    <span className="flex items-center gap-1.5 font-medium">
                      <i className="inline-block size-2.5 rounded-full" style={{ background: campusColor(c.name) }} />
                      {c.name}
                    </span>
                    <b>{loading ? "-" : money(c.amount)}</b>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full" style={{ width: (c.amount / maxExpense) * 100 + "%", background: campusColor(c.name) }} />
                  </div>
                </div>
              ))}
            </div>
          </Link>
        </div>

        {/* Right column (3 rows tall): Quick Actions + Recent Activity. Recent Activity scrolls inside its own box. */}
        <div className="relative col-start-3 row-span-4 row-start-1 min-w-0">
          <div className="absolute inset-0 flex flex-col gap-3">
            <div className={card + " shrink-0"}>
              <h3 className="mb-2 flex items-center gap-2 text-base font-semibold text-navy"><Zap className="size-4" /> Quick Actions</h3>
              <div className="flex flex-col gap-2">
                {/* 1) Collect Fee: the main action, bigger and bold so it stands out */}
                <Link href="/fee-management/collect" className="flex items-center gap-3 rounded-lg border-2 border-brand bg-blue-100 p-4 text-left shadow-sm transition hover:shadow-md">
                  <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-brand text-white"><FileText className="size-6" /></span>
                  <div>
                    <b className="block text-base font-bold text-navy">Collect Fee</b>
                    <small className="block text-[0.7rem] font-medium leading-tight text-slate-800">Record and manage fee payments.</small>
                  </div>
                </Link>
                {/* 1b) Fee Reports: opens the Fee Reports page of Fee Management */}
                <Link href="/fee-management/reports" className="flex items-center gap-3 rounded-lg bg-violet-50 p-3 text-left">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-violet-600 text-white"><FileText className="size-5" /></span>
                  <div>
                    <b className="block text-xs text-navy">Fee Reports</b>
                    <small className="block text-[0.65rem] leading-tight text-slate-700">View detailed fee reports and summaries.</small>
                  </div>
                </Link>
                {/* 2) Add Expense (only for users who may add ledger entries) */}
                {can("ledger.new") && (
                  <Link href={ROUTES.addExpense} className="flex items-center gap-3 rounded-lg bg-rose-50 p-3 text-left">
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-rose-600 text-white"><PlusCircle className="size-5" /></span>
                    <div>
                      <b className="block text-xs text-navy">Add Expense</b>
                      <small className="block text-[0.65rem] leading-tight text-slate-700">Record a new expense in the ledger.</small>
                    </div>
                  </Link>
                )}
                {/* 3) Student Fee Months */}
                <Link href={ROUTES.feeMonths} className="flex items-center gap-3 rounded-lg bg-violet-50 p-3 text-left">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-violet-600 text-white"><Wallet className="size-5" /></span>
                  <div>
                    <b className="block text-xs text-navy">Student Fee Months</b>
                    <small className="block text-[0.65rem] leading-tight text-slate-700">See the paid and unpaid months of a student.</small>
                  </div>
                </Link>
                {/* 4) Student List: the Student dashboard without the graphs */}
                <Link href={ROUTES.studentList} className="flex items-center gap-3 rounded-lg bg-emerald-50 p-3 text-left">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-emerald-600 text-white"><Users className="size-5" /></span>
                  <div>
                    <b className="block text-xs text-navy">Student List</b>
                    <small className="block text-[0.65rem] leading-tight text-slate-700">Add, view, edit or manage students.</small>
                  </div>
                </Link>
                {/* 5) Student Fee Status (from Fee Management) */}
                <Link href={ROUTES.feeStatus} className="flex items-center gap-3 rounded-lg bg-sky-50 p-3 text-left">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-sky-600 text-white"><UserRound className="size-5" /></span>
                  <div>
                    <b className="block text-xs text-navy">Student Fee Status</b>
                    <small className="block text-[0.65rem] leading-tight text-slate-700">Check fee status by student ID.</small>
                  </div>
                </Link>
              </div>
            </div>

            <div className={card + " flex min-h-0 flex-1 flex-col"}>
              <h3 className="shrink-0 text-base font-semibold text-navy">Recent Activity</h3>
              <p className="mb-2 shrink-0 text-[0.65rem] text-slate-700">{isToday ? "Today" : dayShort}</p>
              <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                {!loading && recent.length === 0 && <p className="py-4 text-center text-xs text-slate-700">No activity on this date.</p>}
                {recent.map((a, i) => (
                  <div key={i} className="flex items-start justify-between gap-2 border-b border-slate-100 py-2 text-xs last:border-0">
                    <div className="min-w-0">
                      <b className="text-navy">{a.title}</b>
                      <div className="text-[0.65rem] text-slate-700">{a.name}</div>
                      {/* who did this activity */}
                      {a.by && <div className="text-[0.65rem] font-medium text-navy">By: {a.by}</div>}
                      {/* the admin sees at which campus each activity happened */}
                      {a.campus && (
                        <span
                          className="mt-1 inline-block rounded-full px-2 py-0.5 text-[0.6rem] font-medium"
                          style={{ background: campusColor(a.campus) + "22", color: campusColor(a.campus) }}
                        >
                          {campusShort(a.campus)}
                        </span>
                      )}
                    </div>
                    <div className="text-right">
                      <div className="whitespace-pre-line text-[0.6rem] text-slate-700">{fmtWhen(a)}</div>
                      <span className={"mt-1 inline-block rounded-full px-2 py-0.5 text-[0.6rem] " + a.tagColor}>{a.tag}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Row 2, left: Fee chart, day by day, one bar for each campus */}
        <div className={clickCard + " col-start-1 row-start-2 flex h-full min-w-0 flex-col"}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-semibold text-navy"><Zap className="size-4 text-brand" /> Fee Collection - Day by Day</h3>
            <select className={field} value={chartDays} onChange={(e) => { setChartDays(e.target.value); setExpSel(null); }} aria-label="Select days">
              <option value="10">Last 10 Days</option>
              <option value="15">Last 15 Days</option>
              <option value="30">Last 30 Days</option>
            </select>
          </div>
          <Link href={ROUTES.fees} className="block flex-1">
            <BarChart data={feeChart} names={campusNames} loading={loading} />
          </Link>
        </div>

        {/* Row 2, middle: Expenses chart. Click a bar to see which expenses it is made of. */}
        <div className={card + " col-start-2 row-start-2 flex h-full min-w-0 flex-col"}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-semibold text-navy"><Receipt className="size-4 text-brand" /> Expenses - Day by Day</h3>
            <select className={field} value={expPeriod} onChange={(e) => { setExpPeriod(e.target.value); setExpSel(null); }} aria-label="Select expenses range">
              <option value="1">Today</option>
              <option value="y">Yesterday</option>
              <option value="7">Last 7 Days</option>
              <option value="10">Last 10 Days</option>
              <option value="month">This Month</option>
            </select>
          </div>
          <p className="mb-1 text-[0.65rem] text-slate-700">Click a bar to see the expenses</p>
          <BarChart
            data={expChart}
            names={campusNames}
            loading={loading}
            selected={expSel}
            onBarClick={(key, idx) => setExpSel(expSel && expSel.key === key && expSel.idx === idx ? null : { key, idx })}
          />
          {expDetail && (
            <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <b className="text-navy">
                  {expDetail.campus} - {new Date(expDetail.key + "T12:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                </b>
                <span className="flex items-center gap-2">
                  <b className="text-navy">{money(expDetail.total)}</b>
                  <button type="button" onClick={() => setExpSel(null)} className="text-slate-600 hover:text-red-500" aria-label="Close"><X className="size-3.5" /></button>
                </span>
              </div>
              {expDetail.rows.length === 0 ? (
                <p className="py-1 text-xs text-slate-700">No expense on this day.</p>
              ) : (
                <div className="max-h-40 overflow-y-auto">
                  {expDetail.rows.map((e, i) => (
                    <div key={e.id ?? i} className="flex items-start justify-between gap-3 border-b border-slate-200 py-1.5 text-xs last:border-0">
                      <span className="min-w-0 text-slate-800">
                        <b className="text-navy">{String(e.category ?? "").trim() || "Expense"}</b>
                        {String(e.description ?? "").trim() && <span className="block text-[0.68rem] text-slate-700">{String(e.description)}</span>}
                      </span>
                      <b className="shrink-0 text-navy">{money(num(e.amount))}</b>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Row 3, wide (right above Classes and Teachers): the fees of one month, by the month they were received in */}
        <div className={card + " col-span-2 col-start-1 row-start-3 min-w-0"}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-semibold text-navy"><Calendar className="size-4 text-brand" /> Fees Received by Month</h3>
            <div className="flex flex-wrap items-center gap-2 text-xs text-navy">
              <span>Fee of</span>
              <select className={field} value={feeSel} onChange={(e) => setFeeSelState(e.target.value)} aria-label="Fee of the month">
                {monthList.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
              </select>
              <span>received in</span>
              <select className={field} value={rcvSel} onChange={(e) => setRcvSelState(e.target.value)} aria-label="Received in the month">
                {monthList.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
              </select>
              <div className="flex overflow-hidden rounded-lg border border-slate-300 text-[0.7rem]">
                {([["count", "No. of fees"], ["amount", "Amount"]] as const).map(([v, t]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setLateMetric(v)}
                    className={"px-2.5 py-1.5 " + (lateMetric === v ? "bg-brand text-white" : "bg-white text-navy hover:bg-blue-50")}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-[15rem_minmax(0,1fr)] gap-4">
            <div className="flex flex-col justify-center rounded-xl bg-blue-50 p-3">
              <p className="text-xs font-medium text-navy">
                {monthName(feeSel)} fees received in {monthName(rcvSel)}
              </p>
              <p className="mb-2 text-[0.65rem] text-slate-700">{campus ? campusShort(campus) : "All campuses"}</p>
              <div>
                <b className="text-3xl text-navy">{loading ? "-" : lateCount.toLocaleString()}</b>
                <span className="ml-1 text-xs text-slate-700">fees</span>
              </div>
              <b className="text-lg text-navy">{loading ? "-" : money(lateAmount)}</b>
              {shownCampuses.length > 1 && (
                <div className="mt-2 flex flex-col gap-1 text-[0.68rem] text-navy">
                  {lateSel.map((c) => (
                    <span key={c.name} className="flex items-center gap-1.5">
                      <i className="inline-block size-2 shrink-0 rounded-full" style={{ background: campusColor(c.name) }} />
                      {c.name}: <b>{loading ? "-" : c.count.toLocaleString()}</b> ({loading ? "-" : money(c.amount)})
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div className="min-w-0">
              <BarChart
                data={lateChart}
                names={campusNames}
                loading={loading}
                unit={lateMetric === "count" ? "count" : "money"}
                highlightKey={rcvSel}
                onBarClick={(key) => setRcvSelState(key)}
              />
              <p className="mt-2 text-center text-[0.62rem] text-slate-600">
                The bars show in which month the fees of {monthName(feeSel)} were received. Click a bar to choose that month.
              </p>
            </div>
          </div>
        </div>

        {/* Row 4, left: Classes - the active students of the school and of every campus */}
        <div className={card + " col-start-1 row-start-4 flex h-full min-w-0 flex-col"}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-semibold text-navy"><Users className="size-4 text-brand" /> Classes &amp; Students</h3>
            <Link href={ROUTES.classes} className="text-[0.7rem] font-medium text-brand hover:underline">Open Classes</Link>
          </div>
          {/* click: all the active students (of the campus chosen at the top) */}
          <button
            type="button"
            onClick={() => openList(campus ? campusShort(campus) : "All Campuses", campus ? ck(campus) : "")}
            className="w-full rounded-xl bg-blue-50 p-3 text-center transition hover:bg-blue-100"
          >
            <span className="block text-xs font-semibold text-navy">Active Students {campus ? "- " + campusShort(campus) : "(whole school)"}</span>
            <span className="block text-3xl font-bold text-navy">{show(totalActive)}</span>
            <span className="block text-[0.65rem] text-slate-700">
              {show(totalClasses)} classes | {show(totalSections)} sections | click to see the list
            </span>
          </button>
          {!campus && (
          <div className="mt-2 grid grid-cols-3 gap-2">
            {shownCampuses.map((c) => (
              <button
                key={c.name}
                type="button"
                onClick={() => openList(campusShort(c.name), ck(c.name))}
                className="rounded-lg border p-2 text-center transition hover:shadow-md"
                style={{ borderColor: campusColor(c.name) + "66", background: campusColor(c.name) + "12" }}
              >
                <span className="block text-[0.68rem] font-medium text-navy">{campusShort(c.name)}</span>
                <span className="block text-xl font-bold" style={{ color: campusColor(c.name) }}>{show(activeOf(c.name).length)}</span>
                <span className="block text-[0.58rem] text-slate-600">students</span>
              </button>
            ))}
          </div>
          )}
        </div>

        {/* Row 4, middle: Teachers */}
        <div className={card + " col-start-2 row-start-4 flex h-full min-w-0 flex-col"}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-semibold text-navy"><User className="size-4 text-brand" /> Teachers</h3>
            <Link href={ROUTES.teacherAttendance} className="text-[0.7rem] font-medium text-brand hover:underline">Attendance</Link>
          </div>
          <div className="rounded-xl bg-violet-50 p-3 text-center">
            <span className="block text-xs font-semibold text-navy">Total Teachers {campus ? "- " + campusShort(campus) : ""}</span>
            <span className="block text-3xl font-bold text-navy">{show(activeTeachers.filter(inCampus).length)}</span>
            <span className="block text-[0.65rem] text-slate-700">
              {isToday ? "Present today" : "Present on " + dayShort}: <b>{show(teachersPresent)}</b>
            </span>
          </div>
          {!campus && (
          <div className="mt-2 grid grid-cols-3 gap-2">
            {shownCampuses.map((c) => (
              <div key={c.name} className="rounded-lg border p-2 text-center" style={{ borderColor: campusColor(c.name) + "66", background: campusColor(c.name) + "12" }}>
                <span className="block text-[0.68rem] font-medium text-navy">{campusShort(c.name)}</span>
                <span className="block text-xl font-bold" style={{ color: campusColor(c.name) }}>{show(teachersOf(c.name).length)}</span>
                <span className="block text-[0.58rem] text-slate-600">teachers</span>
              </div>
            ))}
          </div>
          )}
        </div>

        {/* More details: the attendance of the students, the teachers and the supporting staff */}
        <div className="col-span-3 col-start-1 row-start-5 grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] gap-3">
          <AttendanceCard title="Student Attendance" icon={<Calendar className="size-4 text-brand" />} rows={studentAtt} today={todayIso} day={day} loading={loading} href={ROUTES.studentAttendance} />
          <AttendanceCard title="Teacher Attendance" icon={<User className="size-4 text-brand" />} rows={teacherAtt} today={todayIso} day={day} loading={loading} href={ROUTES.teacherAttendance} />
          <AttendanceCard title="Supporting Staff Attendance" icon={<User className="size-4 text-brand" />} rows={staffAtt} today={todayIso} day={day} loading={loading} href={ROUTES.teacherAttendance} />
        </div>

        {/* More details: Class-wise Fee Collection */}
        <div className={card + " col-span-3 col-start-1 row-start-6 min-w-0"}>
          <div className="mb-2 flex items-center">
            <h3 className="mr-auto text-base font-semibold text-navy">Class-wise Fee Collection</h3>
            <button type="button" onClick={printClassFees} className="mr-2 flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-brand hover:bg-blue-50">
              <Printer className="size-4" /> Print
            </button>
            <select className={field} value={period} onChange={(e) => setPeriod(e.target.value)}>
              {PERIODS.map((p) => <option key={p.v} value={p.v}>{p.v === "day" && !isToday ? "Selected Date" : p.t}</option>)}
            </select>
          </div>
          <p className="mb-2 text-[0.65rem] text-slate-700">{periodNote} - {campus ? campusShort(campus) : "all campuses"}</p>
          {/* Overall total of all the classes */}
          <div className="mb-3 grid grid-cols-4 gap-3">
            {[
              { t: "Total Fee", v: money(grand.total), c: "text-navy bg-blue-50" },
              { t: "Total Collected", v: money(grand.paid), c: "text-emerald-700 bg-emerald-50" },
              { t: "Total Pending", v: money(grand.pending), c: "text-red-600 bg-red-50" },
              { t: "Pending %", v: pctOf(grand.pending, grand.total).toFixed(0) + "%", c: "text-amber-700 bg-amber-50" },
            ].map((x) => (
              <div key={x.t} className={"rounded-lg px-3 py-2 " + x.c}>
                <div className="text-[0.65rem] font-medium text-slate-700">{x.t}</div>
                <div className="text-lg font-bold">{loading ? "-" : x.v}</div>
              </div>
            ))}
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-blue-50">
              <tr>{["Class", "Total Fee", "Collected", "Pending", "% Collected", "% Pending"].map((h) => <th key={h} className="p-2 font-semibold text-navy">{h}</th>)}</tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={6} className="p-3 text-center text-slate-700">Loading...</td></tr>}
              {!loading && classFees.length === 0 && <tr><td colSpan={6} className="p-3 text-center text-slate-700">No fee records found.</td></tr>}
              {classFees.map(([cls, v]) => {
                const p = pctOf(v.paid, v.total);
                return (
                  <tr key={cls} className="border-b border-slate-100">
                    <td className="p-2">{cls}</td>
                    <td className="p-2">{money(v.total)}</td>
                    <td className="p-2">{money(v.paid)}</td>
                    <td className="p-2">{money(v.pending)}</td>
                    <td className="p-2">
                      <span className={"rounded-full px-2.5 py-0.5 " + (p >= 80 ? "bg-emerald-100 text-emerald-700" : p >= 50 ? "bg-amber-100 text-amber-700" : "bg-red-100 text-red-600")}>{p.toFixed(0)}%</span>
                    </td>
                    <td className="p-2 font-medium text-red-600">{pctOf(v.pending, v.total).toFixed(0)}%</td>
                  </tr>
                );
              })}
              {!loading && classFees.length > 0 && (
                <tr className="bg-slate-100 font-semibold text-navy">
                  <td className="p-2">Total</td>
                  <td className="p-2">{money(grand.total)}</td>
                  <td className="p-2 text-emerald-700">{money(grand.paid)}</td>
                  <td className="p-2 text-red-600">{money(grand.pending)}</td>
                  <td className="p-2">{pctOf(grand.paid, grand.total).toFixed(0)}%</td>
                  <td className="p-2 text-red-600">{pctOf(grand.pending, grand.total).toFixed(0)}%</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* The list of students (on the screen only, nothing is printed) */}
      {studentList && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setStudentList(null)}>
          <div className="flex max-h-[88vh] w-full max-w-5xl flex-col rounded-xl bg-white shadow-lg" onClick={(e) => e.stopPropagation()}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
              <div>
                <h3 className="text-lg font-bold text-navy">Active Students - {studentList.title}</h3>
                <p className="text-xs text-slate-700">{listRows.length.toLocaleString()} students</p>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-xs">
                  <Search className="size-4 text-brand" />
                  <input
                    className="w-56 bg-transparent outline-none"
                    placeholder="Search name, father or reg no..."
                    value={listSearch}
                    onChange={(e) => {
                      setListSearch(e.target.value);
                      setListLimit(100);
                    }}
                  />
                </div>
                <button type="button" onClick={() => setStudentList(null)} className="rounded-lg border border-slate-300 p-1.5 text-navy hover:bg-slate-50" aria-label="Close">
                  <X className="size-4" />
                </button>
              </div>
            </div>
            <div className="overflow-auto p-4">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-blue-50">
                  <tr>
                    {["#", "Student", "Father Name", "Phone", "Class", "Fee", "Discount"].map((h) => (
                      <th key={h} className="whitespace-nowrap px-2 py-2 font-semibold text-navy">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {listRows.slice(0, listLimit).map((s, i) => {
                    const fi = feeInfo(s);
                    return (
                      <tr key={String(s.id ?? i)} className="border-b border-slate-100">
                        <td className="px-2 py-1.5 text-slate-600">{i + 1}</td>
                        <td className="whitespace-nowrap px-2 py-1.5 font-medium text-navy">{String(s.name ?? "-")}</td>
                        <td className="whitespace-nowrap px-2 py-1.5">{fatherOf(s) || "-"}</td>
                        <td className="whitespace-nowrap px-2 py-1.5">{phoneOf(s) || "-"}</td>
                        <td className="whitespace-nowrap px-2 py-1.5">{[normGrade(s.grade), s.section].filter(Boolean).join(" - ") || "-"}</td>
                        <td className={"whitespace-nowrap px-2 py-1.5 " + (s.is_free ? "font-medium text-violet-700" : "")}>{fi.fee}</td>
                        <td className="whitespace-nowrap px-2 py-1.5 text-amber-700">{fi.discount}</td>
                      </tr>
                    );
                  })}
                  {listRows.length === 0 && <tr><td colSpan={7} className="p-4 text-center text-slate-700">No students found.</td></tr>}
                </tbody>
              </table>
              {listRows.length > listLimit && (
                <div className="mt-3 text-center">
                  <button type="button" onClick={() => setListLimit(listLimit + 200)} className="rounded-lg border border-brand px-4 py-1.5 text-xs font-medium text-brand hover:bg-blue-50">
                    Show more ({(listRows.length - listLimit).toLocaleString()} left)
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* The full screen Fee Collection report */}
      {feeRep && rep && (
        <div className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-slate-50">
          <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-5 py-3 shadow-sm">
            <div className="mr-auto">
              <h2 className="text-lg font-bold text-navy">Fee Collection Report</h2>
              <p className="text-xs text-slate-700">{repPeriodText} - {repCampusText}</p>
            </div>
            <label className="flex items-center gap-1.5 text-xs text-navy">From
              <input type="date" className={field} value={feeRep.from} max={feeRep.to} onChange={(e) => e.target.value && setFeeRep({ ...feeRep, from: e.target.value })} />
            </label>
            <label className="flex items-center gap-1.5 text-xs text-navy">To
              <input type="date" className={field} value={feeRep.to} min={feeRep.from} onChange={(e) => e.target.value && setFeeRep({ ...feeRep, to: e.target.value })} />
            </label>
            <select className={field} value={feeRep.campusKey} onChange={(e) => setFeeRep({ ...feeRep, campusKey: e.target.value })} aria-label="Campus">
              <option value="">{campus ? campusShort(campus) : "All Campuses"}</option>
              {shownCampuses.length > 1 && shownCampuses.map((c) => <option key={c.name} value={ck(c.name)}>{c.name}</option>)}
            </select>
            <button type="button" onClick={printFeeReport} className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-brand hover:bg-blue-50"><Printer className="size-4" /> Print</button>
            <button type="button" onClick={() => setFeeRep(null)} className="flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs text-white"><X className="size-4" /> Close</button>
          </div>

          <div className="mx-auto flex w-full max-w-[90rem] flex-col gap-4 p-5">
            <div className="grid grid-cols-3 gap-3">
              {[
                ["Total Collected", money(rep.total)],
                ["Fee Slips Generated", rep.slips.toLocaleString()],
                ["Students Who Paid", rep.students.toLocaleString()],
              ].map(([t, v]) => (
                <div key={t} className="rounded-xl bg-white p-4 shadow-sm">
                  <p className="text-xs text-slate-700">{t}</p>
                  <b className="text-2xl text-navy">{v}</b>
                </div>
              ))}
            </div>

            <div className={"grid gap-4 " + (rep.byCampus.length > 1 ? "grid-cols-2" : "grid-cols-1")}>
              {([["Class-wise", "Class", rep.byClass], ["Campus-wise", "Campus", rep.byCampus]] as const)
                .filter(([t]) => t === "Class-wise" || rep.byCampus.length > 1)
                .map(([title, first, rows]) => (
                  <div key={title} className="rounded-xl bg-white p-4 shadow-sm">
                    <h3 className="mb-2 text-sm font-semibold text-navy">{title}</h3>
                    <table className="w-full text-left text-xs">
                      <thead className="bg-blue-50">
                        <tr>
                          <th className="px-2 py-1.5 font-semibold text-navy">{first}</th>
                          <th className="px-2 py-1.5 text-right font-semibold text-navy">Students</th>
                          <th className="px-2 py-1.5 text-right font-semibold text-navy">Slips</th>
                          <th className="px-2 py-1.5 text-right font-semibold text-navy">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.length === 0 && <tr><td colSpan={4} className="p-3 text-center text-slate-700">No fee was collected in this period.</td></tr>}
                        {rows.map(([n, v]) => (
                          <tr key={n} className="border-b border-slate-100">
                            <td className="px-2 py-1.5 text-navy">{n}</td>
                            <td className="px-2 py-1.5 text-right">{v.students.size}</td>
                            <td className="px-2 py-1.5 text-right">{v.slips}</td>
                            <td className="px-2 py-1.5 text-right font-medium text-navy">{money(v.amount)}</td>
                          </tr>
                        ))}
                        {rows.length > 0 && (
                          <tr className="bg-blue-50 font-bold text-navy">
                            <td className="px-2 py-1.5">Total</td>
                            <td className="px-2 py-1.5 text-right">{rep.students}</td>
                            <td className="px-2 py-1.5 text-right">{rep.slips}</td>
                            <td className="px-2 py-1.5 text-right">{money(rep.total)}</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                ))}
            </div>

            <div className="rounded-xl bg-white p-4 shadow-sm">
              <div className="mb-2 flex items-center gap-3">
                <h3 className="mr-auto text-sm font-semibold text-navy">Fee Slips ({rep.slips.toLocaleString()})</h3>
                <div className={field + " flex w-72 items-center gap-2"}>
                  <Search className="size-3.5 text-slate-700" />
                  <input className="w-full bg-transparent text-xs outline-none" placeholder="Search student, class or receipt no..." value={repSearch} onChange={(e) => { setRepSearch(e.target.value); setRepLimit(100); }} />
                </div>
              </div>
              {(() => {
                const q = repSearch.trim().toLowerCase();
                const rows = rep.list.filter((r) => !q || [r.name, r.grade, r.no, r.by].some((v) => v.toLowerCase().includes(q)));
                return (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-blue-50">
                          <tr>
                            {["#", "Date / Time", "Receipt No", "Student", "Class", "Campus", "Fee", "Collected By", "Amount"].map((h) => (
                              <th key={h} className={"whitespace-nowrap px-2 py-1.5 font-semibold text-navy" + (h === "Amount" ? " text-right" : "")}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {rows.length === 0 && <tr><td colSpan={9} className="p-4 text-center text-slate-700">No fee slips found.</td></tr>}
                          {rows.slice(0, repLimit).map((r, i) => (
                            <tr key={r.no + i} className="border-b border-slate-100">
                              <td className="px-2 py-1.5 text-slate-600">{i + 1}</td>
                              <td className="whitespace-nowrap px-2 py-1.5">
                                {r.time ? new Date(r.time).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }) + ", " : ""}{fmtD(r.date)}
                              </td>
                              <td className="whitespace-nowrap px-2 py-1.5">{r.no}</td>
                              <td className="whitespace-nowrap px-2 py-1.5 font-medium text-navy">{r.name}</td>
                              <td className="whitespace-nowrap px-2 py-1.5">{r.grade || "-"}</td>
                              <td className="whitespace-nowrap px-2 py-1.5">{campusShort(r.campus)}</td>
                              <td className="px-2 py-1.5 text-slate-700">{r.heads.join(", ")}</td>
                              <td className="whitespace-nowrap px-2 py-1.5">{r.by || "-"}</td>
                              <td className="whitespace-nowrap px-2 py-1.5 text-right font-semibold text-navy">{money(r.total)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {rows.length > repLimit && (
                      <div className="mt-3 text-center">
                        <button type="button" onClick={() => setRepLimit(repLimit + 200)} className="rounded-lg border border-brand px-4 py-1.5 text-xs font-medium text-brand">
                          Show more ({(rows.length - repLimit).toLocaleString()} left)
                        </button>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}