"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import Link from "next/link";
import { Bell, Building2, Calendar, ChevronDown, Zap, FileText, Eye, User, Wallet, Receipt, Lock } from "lucide-react";
import { campuses } from "@/components/campusData";
import { supabase } from "@/components/supabaseClient";
import { GRADES } from "@/components/gradeData";
import { useProfile } from "@/components/profileContext";

const card = "rounded-xl bg-white p-3 shadow-sm";
const clickCard = "block rounded-xl bg-white p-3 shadow-sm transition hover:shadow-md";
const field = "rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none";
const campusList = campuses.filter((c) => !/^\s*all\b/i.test(c.name));
const FEE_COLORS = ["#1a6dff", "#f5a623", "#12c47a", "#9b4dff", "#ec4899", "#06b6d4"];
const PERIODS = [
  { v: "day", t: "Selected Date" },
  { v: "1", t: "Last 30 Days" },
  { v: "3", t: "Last 3 Months" },
  { v: "6", t: "Last 6 Months" },
  { v: "12", t: "Last 12 Months" },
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
};

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();
const num = (v: unknown) => Number(v) || 0;
const money = (n: number) => "Rs. " + Math.round(n).toLocaleString("en-US");
const pctOf = (n: number, t: number) => (t ? (n / t) * 100 : 0);
const toISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const gradeKey = (g: unknown) => (/^\d+$/.test(String(g ?? "").trim()) ? "Grade " + String(g).trim() : String(g ?? "").trim());
// the campus name as it is shown in the activity list: "Badar Colony", "Abbas Park", "Mega Road"
const campusShort = (c: unknown) => String(c ?? "").replace(/bader/gi, "Badar").replace(/\s*campus\s*$/i, "").trim();
// each campus has the same color as in the Fee Collection Overview chart
const campusColor = (c: unknown) => {
  const i = campusList.findIndex((x) => norm(campusShort(x.name)) === norm(campusShort(c)));
  return FEE_COLORS[(i < 0 ? 0 : i) % FEE_COLORS.length];
};
const feeDate = (r: any) => String(r.due_date || r.created_at || "").slice(0, 10);
const pendingOf = (r: any) =>
  norm(r.status) === "paid" || (num(r.amount) > 0 && num(r.paid_amount) >= num(r.amount)) ? 0 : Math.max(0, num(r.amount) - num(r.paid_amount));

// every user receives the rows of ALL campuses (the dashboard is read only)
async function fetchAll(table: string, cols: string): Promise<{ rows: any[]; error: string }> {
  const rows: any[] = [];
  for (let p = 0; p < 40; p++) {
    const { data, error } = await supabase.from(table).select(cols).range(p * 1000, p * 1000 + 999);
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
    <div className={clickCard + " h-full"}>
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

// ---------- Fee Collection Overview: a bar chart, month by month, one bar for each campus ----------
// a rounded step for the side scale (so the scale reads like 60K, 120K, 180K, 240K)
function niceStep(max: number) {
  if (max <= 0) return 15000;
  const rough = max / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(rough)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * mag >= rough) return m * mag;
  return 10 * mag;
}
const axisText = (n: number) => (n >= 1000000 ? +(n / 1000000).toFixed(1) + "M" : n >= 1000 ? +(n / 1000).toFixed(1) + "K" : String(n));

function OverviewChart({ data, names, loading }: { data: { key: string; label: string; values: number[] }[]; names: string[]; loading: boolean }) {
  const max = Math.max(0, ...data.flatMap((m) => m.values));
  const step = niceStep(max);
  const axisMax = step * 4;
  const ticks = [0, 1, 2, 3, 4].map((i) => i * step);
  const H = 170;
  return (
    <div>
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
                <div key={m.key} className="flex h-full min-w-0 flex-1 items-end justify-center gap-0.5 px-1">
                  {m.values.map((v, i) => (
                    <div
                      key={i}
                      title={`${names[i]} - ${m.label}: ${money(v)}`}
                      className="w-3 max-w-[30%] rounded-t"
                      style={{ height: loading ? 0 : (v / axisMax) * 100 + "%", minHeight: v > 0 ? 2 : 0, background: FEE_COLORS[i % FEE_COLORS.length] }}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div className="flex">
            {data.map((m) => (
              <div key={m.key} className="min-w-0 flex-1 pt-1 text-center text-[0.65rem] text-slate-700">{m.label}</div>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-navy">
        {names.map((n, i) => (
          <span key={n} className="flex items-center gap-1.5">
            <i className="inline-block size-2.5 rounded-full" style={{ background: FEE_COLORS[i % FEE_COLORS.length] }} />
            {n}
          </span>
        ))}
      </div>
    </div>
  );
}

interface Activity { title: string; name: string; ts: string; hasTime: boolean; tag: string; tagColor: string; campus: string }

export default function Dashboard() {
  // who is logged in: the admin starts on All Campuses, a campus user starts on their own campus.
  // Everyone can switch the dropdown to look at other campuses (the dashboard is read only).
  const { profile, isAdmin, campus: myCampus } = useProfile();

  const [teachers, setTeachers] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [fees, setFees] = useState<any[]>([]);
  const [attendance, setAttendance] = useState<any[]>([]);
  const [apps, setApps] = useState<any[]>([]);
  const [ledger, setLedger] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);
  const [now, setNow] = useState<Date | null>(null);
  // null = nothing picked yet, so the default is used (admin: All Campuses, campus user: own campus)
  const [campusSel, setCampusSel] = useState<string | null>(null);
  const campus = campusSel ?? (isAdmin ? "" : myCampus);
  // true while a campus user is looking at any campus other than their own (or at All Campuses)
  const viewingOthers = !isAdmin && norm(campus) !== norm(myCampus);
  // "day" = the date chosen at the top: the class-wise table and the fee type chart show that date
  const [period, setPeriod] = useState("day");
  // the date chosen at the top of the dashboard ("" = today)
  const [dateSel, setDateSel] = useState("");
  // how many months the Fee Collection Overview chart shows
  const [ovPeriod, setOvPeriod] = useState("6");
  // the range of the Total Fee Collection box: the chosen date, the last 7 days, this month, last month or all time
  const [colRange, setColRange] = useState("day");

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
    if (!isAdmin && !myCampus) return;
    async function load() {
      setLoading(true);
      const from = new Date();
      from.setDate(from.getDate() - 365);
      const [t, c, f, a, ap, le, st] = await Promise.all([
        fetchAll("teachers", "*"),
        fetchClasses(),
        fetchAll("student_fees", "id,student_name,grade,campus,fee_type,amount,paid_amount,status,due_date,paid_date,receipt_no,created_at"),
        fetchAttendance(toISO(from)),
        fetchAll("applications", "name,grade,status,campus,created_at"),
        fetchAll("ledger_entries", "entry_date,campus,type,amount"),
        fetchAll("students", "id,campus,status"),
      ]);
      setTeachers(t.rows);
      setClasses(c.rows);
      setFees(f.rows);
      setApps(ap.rows);
      setLedger(le.rows);
      setStudents(st.rows);
      setAttendance(a.rows);
      setErrors([t.error, c.error, f.error, a.error, ap.error, le.error, st.error].filter(Boolean));
      setLoading(false);
    }
    load();
  }, [isAdmin, myCampus]);

  const inCampus = (r: any) => !campus || norm(r.campus) === norm(campus);
  const show = (n: number) => (loading ? "-" : n.toLocaleString());
  // true if a fee record was paid on the chosen date
  const paidOnDay = (r: any) => String(r.paid_date || "").slice(0, 10) === day;
  // ---- Total Fee Collection range (everything is counted by the date the fee was paid) ----
  const monthKeyOf = (y: number, m: number) => new Date(y, m, 1).getFullYear() + "-" + String(new Date(y, m, 1).getMonth() + 1).padStart(2, "0");
  const dayY = day ? Number(day.slice(0, 4)) : new Date().getFullYear();
  const dayM = day ? Number(day.slice(5, 7)) - 1 : new Date().getMonth();
  const dayD = day ? Number(day.slice(8, 10)) : new Date().getDate();
  const weekStart = toISO(new Date(dayY, dayM, dayD - 6));
  const thisMonthKey = monthKeyOf(dayY, dayM);
  const lastMonthKey = monthKeyOf(dayY, dayM - 1);
  const inColRange = (r: any) => {
    const d = String(r.paid_date || "").slice(0, 10);
    if (!d) return false;
    if (colRange === "week") return d >= weekStart && d <= day;
    if (colRange === "month") return d.slice(0, 7) === thisMonthKey && d <= day;
    if (colRange === "lastmonth") return d.slice(0, 7) === lastMonthKey;
    if (colRange === "all") return d <= day;
    return d === day;
  };
  const monthName = (key: string) => new Date(key + "-01T12:00:00").toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const colText =
    colRange === "week" ? "in the last 7 days"
    : colRange === "month" ? "in " + monthName(thisMonthKey)
    : colRange === "lastmonth" ? "in " + monthName(lastMonthKey)
    : colRange === "all" ? "so far"
    : isToday ? "today" : "on " + dayShort;

  // ---------- Classes, Sections and Students ----------
  // if the classes table has no campus column, every class is counted
  const classesHaveCampus = classes.some((c) => "campus" in c);
  const scopedClasses = classesHaveCampus ? classes.filter(inCampus) : classes;
  const totalClasses = new Set(scopedClasses.map((c) => gradeKey(c.grade)).filter(Boolean)).size;
  const totalSections = new Set(
    scopedClasses.map((c) => gradeKey(c.grade) + "|" + norm(c.section)).filter((k) => !k.startsWith("|"))
  ).size;
  // students who passed out or are inactive are not counted
  const totalStudents = students.filter((s) => inCampus(s) && !["passed out", "inactive"].includes(norm(s.status))).length;

  // ---------- Total expenses of the chosen date (from the Ledger) ----------
  const totalExpenses = ledger
    .filter((e) => norm(e.type) === "expense" && inCampus(e) && String(e.entry_date || "").slice(0, 10) === day)
    .reduce((s, e) => s + num(e.amount), 0);

  // ---------- Attendance (the chosen date, or a month chosen inside the card) ----------
  const attOf = (type: string) =>
    attendance.filter((r) => inCampus(r) && (r.person_type || "student") === type && String(r.date) <= todayIso);
  const studentAtt = attOf("student");
  const teacherAtt = attOf("teacher");

  // ---------- Total fee collection of the chosen date (campus-wise) ----------
  const totalCollected = fees.filter((r) => inCampus(r) && inColRange(r)).reduce((s, r) => s + num(r.paid_amount), 0);
  const campusCollection = campusList
    .filter((c) => !campus || norm(c.name) === norm(campus))
    .map((c) => ({
      name: c.name,
      amount: fees.filter((r) => norm(r.campus) === norm(c.name) && inColRange(r)).reduce((s, r) => s + num(r.paid_amount), 0),
    }));
  const maxCampus = Math.max(1, ...campusCollection.map((c) => c.amount));

  // ---------- Fees ----------
  const cutoff = (() => {
    if (period === "all" || period === "day" || !now) return "";
    const d = new Date(now);
    d.setMonth(d.getMonth() - Number(period));
    return toISO(d);
  })();
  const periodFees =
    period === "day"
      ? fees.filter((r) => inCampus(r) && paidOnDay(r) && num(r.paid_amount) > 0)
      : fees.filter((r) => inCampus(r) && (!cutoff || feeDate(r) >= cutoff));

  // ---------- Fee Collection Overview: the months end at the month of the chosen date ----------
  const ovCount = Number(ovPeriod) || 6;
  const endY = day ? Number(day.slice(0, 4)) : new Date().getFullYear();
  const endM = day ? Number(day.slice(5, 7)) : new Date().getMonth() + 1;
  const ovCampuses = campusList.filter((c) => !campus || norm(c.name) === norm(campus));
  const ovData = Array.from({ length: ovCount }, (_, i) => {
    const d = new Date(endY, endM - 1 - (ovCount - 1 - i), 1);
    const key = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
    return {
      key,
      label: d.toLocaleDateString("en-GB", { month: "short" }),
      values: ovCampuses.map((c) =>
        fees
          .filter((r) => norm(r.campus) === norm(c.name) && String(r.paid_date || "").slice(0, 7) === key)
          .reduce((t, r) => t + num(r.paid_amount), 0)
      ),
    };
  });

  const byClass = new Map<string, { total: number; paid: number; pending: number }>();
  periodFees.forEach((r) => {
    const k = gradeKey(r.grade) || "No Class";
    const cur = byClass.get(k) || { total: 0, paid: 0, pending: 0 };
    cur.total += num(r.amount);
    cur.paid += num(r.paid_amount);
    cur.pending += pendingOf(r);
    byClass.set(k, cur);
  });
  const classFees = Array.from(byClass.entries()).sort((a, b) => {
    const ia = GRADES.indexOf(a[0]), ib = GRADES.indexOf(b[0]);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
  });

  // ---------- Recent activity of the chosen date (real records) ----------
  const activity: Activity[] = [];
  const receipts = new Map<string, { name: string; grade: string; total: number; date: string; campus: string }>();
  fees.filter((r) => inCampus(r) && r.paid_date && num(r.paid_amount) > 0).forEach((r) => {
    const k = r.receipt_no || r.id;
    const cur = receipts.get(k) || { name: r.student_name, grade: gradeKey(r.grade), total: 0, date: String(r.paid_date), campus: String(r.campus ?? "") };
    cur.total += num(r.paid_amount);
    receipts.set(k, cur);
  });
  receipts.forEach((r) =>
    activity.push({ title: "Fee Received", name: `${r.name} (${r.grade || "-"}) - ${money(r.total)}`, ts: r.date, hasTime: false, tag: "Paid", tagColor: "bg-emerald-100 text-emerald-700", campus: r.campus })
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
    })
  );
  teachers.filter(inCampus).forEach((t) =>
    activity.push({ title: "New Teacher Added", name: String(t.name ?? t.full_name ?? t.teacher_name ?? "Teacher"), ts: String(t.created_at || ""), hasTime: true, tag: "Staff", tagColor: "bg-blue-100 text-brand", campus: String(t.campus ?? "") })
  );
  // the local date of an activity (a time stamp is converted to the local date, so night entries stay on the right day)
  const activityDay = (a: Activity) => {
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

  return (
    <main className="flex flex-col gap-3 px-4 pb-4 pt-2">
      {/* One row: welcome on the left, date + campus + bell + profile on the right */}
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0 shrink">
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
            <select className="bg-transparent text-white outline-none" value={campus} onChange={(e) => setCampusSel(e.target.value)}>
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

      {/* One grid, so the cards of each row always have the same height */}
      <section className="grid grid-cols-[1fr_1fr_0.75fr] gap-3">
        {/* Row 1, left: Total Fee Collection (with its own range dropdown) */}
        <div className={clickCard + " col-start-1 row-start-1 flex h-full flex-col"}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-navy">Total Fee Collection</h3>
            <select className={field} value={colRange} onChange={(e) => setColRange(e.target.value)} aria-label="Select range">
              <option value="day">{isToday ? "Today" : "Selected Date"}</option>
              <option value="week">Last 7 Days</option>
              <option value="month">This Month</option>
              <option value="lastmonth">Last Month</option>
              <option value="all">All Time</option>
            </select>
          </div>
          <Link href={ROUTES.fees} className="flex flex-1 flex-col justify-center">
            <div className="flex items-center gap-3">
              <div className="grid size-14 shrink-0 place-items-center rounded-full bg-pink-100"><Wallet className="size-6 text-red-500" /></div>
              <div className="min-w-0">
                <div className="text-3xl font-bold text-navy">{loading ? "-" : money(totalCollected)}</div>
                <p className="text-[0.65rem] text-slate-700">Fees collected {colText} - {campus || "All campuses"}</p>
              </div>
            </div>
            {/* the campus-wise bars are only useful when more than one campus is shown */}
            {campusCollection.length > 1 && (
              <div className="mt-3 flex flex-col gap-2">
                {campusCollection.map((c, i) => (
                  <div key={c.name} className="text-xs">
                    <div className="mb-0.5 flex justify-between text-navy">
                      <span>{c.name}</span>
                      <b>{money(c.amount)}</b>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full" style={{ width: (c.amount / maxCampus) * 100 + "%", background: FEE_COLORS[i % FEE_COLORS.length] }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Link>
        </div>

        {/* Row 1, middle: Total Classes, Sections & Students */}
        <Link href={ROUTES.classes} className={clickCard + " col-start-2 row-start-1 flex h-full flex-col justify-center"}>
          <div className="mb-3 flex items-center gap-3">
            <div className="grid size-12 shrink-0 place-items-center rounded-full bg-violet-100"><User className="size-5 text-violet-600" /></div>
            <h3 className="text-base font-semibold text-navy">Classes, Sections &amp; Students</h3>
          </div>
          <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-2 rounded-xl bg-blue-50 p-3 text-center">
            <div>
              <h4 className="text-xs font-semibold text-navy">Total Classes</h4>
              <div className="text-2xl font-bold text-navy">{show(totalClasses)}</div>
            </div>
            <div className="h-10 w-px bg-slate-300" />
            <div>
              <h4 className="text-xs font-semibold text-navy">Total Sections</h4>
              <div className="text-2xl font-bold text-navy">{show(totalSections)}</div>
            </div>
            <div className="h-10 w-px bg-slate-300" />
            <div>
              <h4 className="text-xs font-semibold text-navy">Total Students</h4>
              <div className="text-2xl font-bold text-navy">{show(totalStudents)}</div>
            </div>
          </div>
        </Link>

        {/* Right column (4 rows tall): Quick Actions + Recent Activity. Recent Activity scrolls inside its own box. */}
        <div className="relative col-start-3 row-span-4 row-start-1">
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
                {/* 2) Student Fee Months */}
                <Link href={ROUTES.feeMonths} className="flex items-center gap-3 rounded-lg bg-violet-50 p-3 text-left">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-violet-600 text-white"><Wallet className="size-5" /></span>
                  <div>
                    <b className="block text-xs text-navy">Student Fee Months</b>
                    <small className="block text-[0.65rem] leading-tight text-slate-700">See the paid and unpaid months of a student.</small>
                  </div>
                </Link>
                {/* 3) View Attendance */}
                <Link href="/attendance" className="flex items-center gap-3 rounded-lg bg-emerald-50 p-3 text-left">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-emerald-600 text-white"><Eye className="size-5" /></span>
                  <div>
                    <b className="block text-xs text-navy">View Attendance</b>
                    <small className="block text-[0.65rem] leading-tight text-slate-700">Check student &amp; teacher attendance.</small>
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
                      {/* the admin sees at which campus each activity happened */}
                      {isAdmin && a.campus && (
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

        {/* Row 2: Fee Collection Overview | Student Attendance */}
        <div className={clickCard + " col-start-1 row-start-2 flex h-full flex-col"}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-semibold text-navy"><Zap className="size-4 text-brand" /> Fee Collection Overview</h3>
            <select className={field} value={ovPeriod} onChange={(e) => setOvPeriod(e.target.value)} aria-label="Select months">
              <option value="3">Last 3 Months</option>
              <option value="6">Last 6 Months</option>
              <option value="12">Last 12 Months</option>
            </select>
          </div>
          <Link href={ROUTES.fees} className="block flex-1">
            <OverviewChart data={ovData} names={ovCampuses.map((c) => c.name)} loading={loading} />
          </Link>
        </div>
        <div className="col-start-2 row-start-2">
          <AttendanceCard title="Student Attendance" icon={<Calendar className="size-4 text-brand" />} rows={studentAtt} today={todayIso} day={day} loading={loading} href={ROUTES.studentAttendance} />
        </div>

        {/* Row 3: Total Expenses of the chosen date | Teacher Attendance */}
        <Link href={ROUTES.expenses} className={clickCard + " col-start-1 row-start-3 flex h-full flex-col justify-center"}>
          <h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-navy"><Receipt className="size-4 text-brand" /> Total Expenses</h3>
          <div className="flex items-center gap-4">
            <div className="grid size-16 shrink-0 place-items-center rounded-full bg-red-100"><Receipt className="size-7 text-red-500" /></div>
            <div>
              <div className="text-3xl font-bold text-navy">{loading ? "-" : money(totalExpenses)}</div>
              <span className="text-xs text-slate-700">From the Ledger - {isToday ? "today" : dayShort}</span>
            </div>
          </div>
        </Link>
        <div className="col-start-2 row-start-3">
          <AttendanceCard title="Teacher Attendance" icon={<User className="size-4 text-brand" />} rows={teacherAtt} today={todayIso} day={day} loading={loading} href={ROUTES.teacherAttendance} />
        </div>

        {/* Row 4: Class-wise Fee Collection (under the first two columns) */}
        <div className={card + " col-span-2 col-start-1 row-start-4"}>
          <div className="mb-2 flex items-center">
            <h3 className="mr-auto text-base font-semibold text-navy">Class-wise Fee Collection</h3>
            <select className={field} value={period} onChange={(e) => setPeriod(e.target.value)}>
              {PERIODS.map((p) => <option key={p.v} value={p.v}>{p.t}</option>)}
            </select>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-blue-50">
              <tr>{["Class", "Total Fee", "Collected", "Pending", "%"].map((h) => <th key={h} className="p-2 font-semibold text-navy">{h}</th>)}</tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={5} className="p-3 text-center text-slate-700">Loading...</td></tr>}
              {!loading && classFees.length === 0 && <tr><td colSpan={5} className="p-3 text-center text-slate-700">{period === "day" ? "No fees were collected on this date." : "No fee records in this period."}</td></tr>}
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
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}