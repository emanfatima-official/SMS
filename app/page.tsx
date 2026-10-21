"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import Link from "next/link";
import { Search, Bell, Building2, Calendar, Zap, FileText, Eye, User, Wallet, Receipt } from "lucide-react";
import { campuses } from "@/components/campusData";
import { supabase } from "@/components/supabaseClient";
import { GRADES } from "@/components/gradeData";

const card = "rounded-xl bg-white p-3 shadow-sm";
const clickCard = "block rounded-xl bg-white p-3 shadow-sm transition hover:shadow-md";
const field = "rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none";
const campusList = campuses.filter((c) => !/^\s*all\b/i.test(c.name));
const FEE_COLORS = ["#1a6dff", "#f5a623", "#12c47a", "#9b4dff", "#ec4899", "#06b6d4"];
const PERIODS = [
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
};

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();
const num = (v: unknown) => Number(v) || 0;
const money = (n: number) => "Rs. " + Math.round(n).toLocaleString("en-US");
const pctOf = (n: number, t: number) => (t ? (n / t) * 100 : 0);
const toISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const gradeKey = (g: unknown) => (/^\d+$/.test(String(g ?? "").trim()) ? "Grade " + String(g).trim() : String(g ?? "").trim());
const feeDate = (r: any) => String(r.due_date || r.created_at || "").slice(0, 10);
const pendingOf = (r: any) =>
  norm(r.status) === "paid" || (num(r.amount) > 0 && num(r.paid_amount) >= num(r.amount)) ? 0 : Math.max(0, num(r.amount) - num(r.paid_amount));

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

function AttendanceCard({ title, rows, loading, href, today }: { title: string; rows: any[]; loading: boolean; href: string; today: string }) {
  const [mode, setMode] = useState("latest");
  const base = today ? new Date(today + "T12:00:00") : new Date();
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(base.getFullYear(), base.getMonth() - i, 1);
    return {
      v: d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"),
      t: d.toLocaleDateString("en-GB", { month: "long", year: "numeric" }),
    };
  });

  const last = rows.reduce((m, r) => (String(r.date) > m ? String(r.date) : m), "");
  const shown = mode === "latest" ? rows.filter((r) => String(r.date) === last) : rows.filter((r) => String(r.date).slice(0, 7) === mode);

  const count = (s: string) => shown.filter((r) => norm(r.status) === s).length;
  const present = count("present"), absent = count("absent"), late = count("late"), leave = count("leave");
  const total = shown.length;
  const days = new Set(shown.map((r) => String(r.date))).size;
  const lastLabel = last ? new Date(last + "T12:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "";
  const sub = loading
    ? "\u00A0"
    : mode === "latest"
      ? last ? (last === today ? "Today" : "Last marked: " + lastLabel) : "\u00A0"
      : days + (days === 1 ? " day" : " days") + " marked";

  return (
    <div className={clickCard}>
      <div className="mb-1 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-navy">{title}</h3>
        <select className={field} value={mode} onChange={(e) => setMode(e.target.value)} aria-label="Select month">
          <option value="latest">Last Marked Day</option>
          {months.map((m) => <option key={m.v} value={m.v}>{m.t}</option>)}
        </select>
      </div>
      <Link href={href} className="block">
        <p className="mb-2 text-[0.65rem] text-muted">{sub}</p>
        {!loading && total === 0 ? (
          <p className="py-8 text-center text-xs text-muted">{mode === "latest" ? "No attendance has been marked yet." : "No attendance marked in this month."}</p>
        ) : (
          <div className="flex items-center justify-around">
            <Donut parts={[[present, "#12c47a"], [late, "#f5a623"], [absent, "#ef4444"], [leave, "#1a6dff"]]}>
              <span className="text-[0.55rem] text-muted">Total</span>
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

interface Activity { title: string; name: string; ts: string; hasTime: boolean; tag: string; tagColor: string }

export default function Dashboard() {
  const [teachers, setTeachers] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [fees, setFees] = useState<any[]>([]);
  const [attendance, setAttendance] = useState<any[]>([]);
  const [apps, setApps] = useState<any[]>([]);
  const [ledger, setLedger] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);
  const [now, setNow] = useState<Date | null>(null);
  const [campus, setCampus] = useState("");
  const [period, setPeriod] = useState("6");

  useEffect(() => {
    setNow(new Date());
    async function load() {
      const from = new Date();
  from.setDate(from.getDate() - 365);
      const [t, c, f, a, ap, le] = await Promise.all([
        fetchAll("teachers", "*"),
        fetchAll("classes", "grade,section,created_at"),
        fetchAll("student_fees", "id,student_name,grade,campus,fee_type,amount,paid_amount,status,due_date,paid_date,receipt_no,created_at"),
        fetchAttendance(toISO(from)),
        fetchAll("applications", "name,grade,status,campus,created_at"),
        fetchAll("ledger_entries", "entry_date,campus,type,amount"),
      ]);
      setTeachers(t.rows);
      setClasses(c.rows);
      setFees(f.rows);
      setApps(ap.rows);
      setLedger(le.rows);
        setAttendance(a.rows);
  setErrors([t.error, c.error, f.error, a.error, ap.error, le.error].filter(Boolean));
      setLoading(false);
    }
    load();
  }, []);

  const inCampus = (r: any) => !campus || norm(r.campus) === norm(campus);
  const show = (n: number) => (loading ? "-" : n.toLocaleString());

  // ---------- Classes ----------
  const totalClasses = new Set(classes.map((c) => gradeKey(c.grade)).filter(Boolean)).size;
  const monthStart = now ? new Date(now.getFullYear(), now.getMonth(), 1).getTime() : 0;
  const newThisMonth = classes.filter((c) => c.created_at && new Date(c.created_at).getTime() >= monthStart).length;

  // ---------- Total expenses (from the Ledger) ----------
  const totalExpenses = ledger.filter((e) => norm(e.type) === "expense" && inCampus(e)).reduce((s, e) => s + num(e.amount), 0);

  // ---------- Attendance (month-wise, card ke andar combobox) ----------
  const todayIso = now ? toISO(now) : "";
  const attOf = (type: string) =>
    attendance.filter((r) => inCampus(r) && (r.person_type || "student") === type && String(r.date) <= todayIso);
  const studentAtt = attOf("student");
  const teacherAtt = attOf("teacher");

  // ---------- Total fee collection (campus-wise) ----------
  const totalCollected = fees.filter(inCampus).reduce((s, r) => s + num(r.paid_amount), 0);
  const campusCollection = campusList
    .filter((c) => !campus || norm(c.name) === norm(campus))
    .map((c) => ({
      name: c.name,
      amount: fees.filter((r) => norm(r.campus) === norm(c.name)).reduce((s, r) => s + num(r.paid_amount), 0),
    }));
  const maxCampus = Math.max(1, ...campusCollection.map((c) => c.amount));

  // ---------- Fees ----------
  const cutoff = (() => {
    if (period === "all" || !now) return "";
    const d = new Date(now);
    d.setMonth(d.getMonth() - Number(period));
    return toISO(d);
  })();
  const periodFees = fees.filter((r) => inCampus(r) && (!cutoff || feeDate(r) >= cutoff));

  const byType = new Map<string, number>();
  periodFees.forEach((r) => {
    const paid = num(r.paid_amount);
    if (paid > 0) byType.set(r.fee_type || "Other", (byType.get(r.fee_type || "Other") || 0) + paid);
  });
  const typeList = Array.from(byType.entries()).sort((a, b) => b[1] - a[1]);
  const collectedTotal = typeList.reduce((s, [, v]) => s + v, 0);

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

  // ---------- Recent activity (real records) ----------
  const activity: Activity[] = [];
  const receipts = new Map<string, { name: string; grade: string; total: number; date: string }>();
  fees.filter((r) => inCampus(r) && r.paid_date && num(r.paid_amount) > 0).forEach((r) => {
    const k = r.receipt_no || r.id;
    const cur = receipts.get(k) || { name: r.student_name, grade: gradeKey(r.grade), total: 0, date: String(r.paid_date) };
    cur.total += num(r.paid_amount);
    receipts.set(k, cur);
  });
  receipts.forEach((r) =>
    activity.push({ title: "Fee Received", name: `${r.name} (${r.grade || "-"}) - ${money(r.total)}`, ts: r.date, hasTime: false, tag: "Paid", tagColor: "bg-emerald-100 text-emerald-700" })
  );
  apps.filter(inCampus).forEach((a) =>
    activity.push({
      title: "New Application",
      name: `${a.name} (${gradeKey(a.grade) || "-"})`,
      ts: String(a.created_at || ""),
      hasTime: true,
      tag: a.status === "Approved" ? "Admitted" : a.status || "Pending",
      tagColor: a.status === "Approved" ? "bg-blue-100 text-brand" : "bg-violet-100 text-violet-700",
    })
  );
  teachers.filter(inCampus).forEach((t) =>
    activity.push({ title: "New Teacher Added", name: String(t.name ?? t.full_name ?? t.teacher_name ?? "Teacher"), ts: String(t.created_at || ""), hasTime: true, tag: "Staff", tagColor: "bg-blue-100 text-brand" })
  );
  const recent = activity.filter((a) => a.ts).sort((a, b) => (a.ts < b.ts ? 1 : -1)).slice(0, 6);
  const fmtWhen = (a: Activity) => {
    const d = new Date(a.hasTime ? a.ts : a.ts + "T12:00:00");
    if (isNaN(d.getTime())) return "";
    const date = d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
    return a.hasTime ? d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }) + "\n" + date : date;
  };

  return (
    <main className="flex flex-col gap-3 p-4">
      <header className="flex h-12 items-center gap-4">
        <div className={field + " flex flex-1 items-center gap-2 py-3"}>
          <Search className="size-3.5 text-muted" />
          <input className="flex-1 bg-transparent text-xs outline-none" placeholder="Search here..." />
        </div>
        <Bell className="size-5 text-navy" />
        <div className="flex items-center gap-2">
          <div className="grid size-10 place-items-center rounded-full bg-navy text-white">A</div>
          <div className="leading-tight">
            <b className="text-sm">Admin</b>
            <small className="block text-xs text-muted">Administrator</small>
          </div>
        </div>
      </header>

      <section className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-navy">Welcome Back, Admin!</h1>
          <p className="text-sm text-muted">Here&apos;s what&apos;s happening at Muslim Model High School Pattoki.</p>
        </div>
        <div className="flex gap-2">
          <label className={field + " flex items-center gap-1 bg-white"}>
            <Building2 className="size-3.5 text-muted" />
            <select className="bg-transparent outline-none" value={campus} onChange={(e) => setCampus(e.target.value)}>
              <option value="">All Campuses</option>
              {campusList.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
            </select>
          </label>
          <div className={field + " flex items-center gap-1 bg-white"}>
            <Calendar className="size-3.5 text-muted" />
            {now ? now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : ""}
          </div>
        </div>
      </section>

      {errors.length > 0 && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          Some data could not be loaded: {errors.join(" | ")}
        </div>
      )}

      <section className="grid grid-cols-[2fr_1fr] gap-3">
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Link href={ROUTES.classes} className={clickCard + " flex items-center gap-3"}>
              <div className="grid size-12 shrink-0 place-items-center rounded-full bg-violet-100"><User className="size-5 text-violet-600" /></div>
              <div>
                <h4 className="text-xs font-semibold text-navy">Total Classes</h4>
                <div className="text-2xl font-bold text-navy">{show(totalClasses)}</div>
                <span className="text-[0.65rem] text-muted">{loading ? "" : `+${newThisMonth} this month`}</span>
              </div>
            </Link>
            <Link href={ROUTES.expenses} className={clickCard + " flex items-center gap-3"}>
              <div className="grid size-12 shrink-0 place-items-center rounded-full bg-red-100"><Receipt className="size-5 text-red-500" /></div>
              <div>
                <h4 className="text-xs font-semibold text-navy">Total Expenses</h4>
                <div className="text-2xl font-bold text-navy">{loading ? "-" : money(totalExpenses)}</div>
                <span className="text-[0.65rem] text-muted">From the Ledger</span>
              </div>
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-3">
             <AttendanceCard title="Student Attendance" rows={studentAtt} today={todayIso} loading={loading} href={ROUTES.studentAttendance} />
  <AttendanceCard title="Teacher Attendance" rows={teacherAtt} today={todayIso} loading={loading} href={ROUTES.teacherAttendance} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Link href={ROUTES.fees} className={clickCard}>
              <h3 className="mb-2 text-sm font-semibold text-navy">Collection by Fee Type</h3>
              {!loading && typeList.length === 0 ? (
                <p className="py-8 text-center text-xs text-muted">No fees were collected in this period.</p>
              ) : (
                <div className="flex items-center justify-around">
                  <Donut parts={typeList.map(([, v], i) => [v, FEE_COLORS[i % FEE_COLORS.length]] as [number, string])}>
                    <span className="text-[0.5rem] text-muted">Total</span>
                    <b className="block text-xs text-navy">{money(collectedTotal)}</b>
                  </Donut>
                  <ul className="space-y-1.5 text-[0.65rem]">
                    {typeList.map(([name, v], i) => (
                      <li key={name} className="flex items-center gap-1.5">
                        <i className="inline-block size-2.5 rounded-full" style={{ background: FEE_COLORS[i % FEE_COLORS.length] }} />
                        {name} <b className="ml-auto pl-2">{Math.round(v).toLocaleString()} ({pctOf(v, collectedTotal).toFixed(0)}%)</b>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Link>

            <Link href={ROUTES.fees} className={clickCard}>
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-navy"><Wallet className="size-4 text-brand" /> Total Fee Collection</h3>
              <div className="text-2xl font-bold text-navy">{loading ? "-" : money(totalCollected)}</div>
              <p className="mb-3 text-[0.65rem] text-muted">Fees collected so far - {campus || "All campuses"}</p>
              <div className="flex flex-col gap-2">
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
            </Link>
          </div>

          <div className={card}>
            <div className="mb-2 flex items-center">
              <h3 className="mr-auto text-sm font-semibold text-navy">Class-wise Fee Collection</h3>
              <select className={field} value={period} onChange={(e) => setPeriod(e.target.value)}>
                {PERIODS.map((p) => <option key={p.v} value={p.v}>{p.t}</option>)}
              </select>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-blue-50">
                <tr>{["Class", "Total Fee", "Collected", "Pending", "%"].map((h) => <th key={h} className="p-2 font-semibold text-navy">{h}</th>)}</tr>
              </thead>
              <tbody>
                {loading && <tr><td colSpan={5} className="p-3 text-center text-muted">Loading...</td></tr>}
                {!loading && classFees.length === 0 && <tr><td colSpan={5} className="p-3 text-center text-muted">No fee records in this period.</td></tr>}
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
        </div>

        <div className="flex flex-col gap-3">
          <div className={card}>
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-navy"><Zap className="size-4" /> Quick Actions</h3>
            <div className="flex flex-col gap-2">
              <Link href="/fee-management/collect" className="flex items-center gap-3 rounded-lg bg-blue-50 p-3 text-left">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand text-white"><FileText className="size-5" /></span>
                <div>
                  <b className="block text-xs text-navy">Collect Fee</b>
                  <small className="text-[0.65rem] text-muted">Record and manage fee payments.</small>
                </div>
              </Link>
              <Link href="/attendance" className="flex items-center gap-3 rounded-lg bg-emerald-50 p-3 text-left">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-emerald-600 text-white"><Eye className="size-5" /></span>
                <div>
                  <b className="block text-xs text-navy">View Attendance</b>
                  <small className="text-[0.65rem] text-muted">Check student &amp; teacher attendance.</small>
                </div>
              </Link>
            </div>
          </div>

          <div className={card}>
            <h3 className="mb-2 text-sm font-semibold text-navy">Recent Activity</h3>
            <div className="flex flex-col">
              {!loading && recent.length === 0 && <p className="py-4 text-center text-xs text-muted">No recent activity yet.</p>}
              {recent.map((a, i) => (
                <div key={i} className="flex items-start justify-between gap-2 border-b border-slate-100 py-2 text-xs last:border-0">
                  <div>
                    <b className="text-navy">{a.title}</b>
                    <div className="text-[0.65rem] text-muted">{a.name}</div>
                  </div>
                  <div className="text-right">
                    <div className="whitespace-pre-line text-[0.6rem] text-muted">{fmtWhen(a)}</div>
                    <span className={"mt-1 inline-block rounded-full px-2 py-0.5 text-[0.6rem] " + a.tagColor}>{a.tag}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}