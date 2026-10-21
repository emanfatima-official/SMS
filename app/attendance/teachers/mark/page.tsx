"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  Bell, Search, Building2, Calendar, Download, Printer, Save, Users, User,
    CheckCircle2, XCircle, Clock, Info, ChevronLeft, ChevronRight, ArrowLeft, ChevronDown, Lock
  } from "lucide-react";
import { campuses } from "@/components/campusData";
import { supabase } from "@/components/supabaseClient";
import { useProfile } from "@/components/profileContext";

const field = "rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none";
const campusList = campuses.filter((c) => c.name !== "All Campuses");
const OPTIONS = ["Present", "Absent", "Late"] as const;

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();
const pad2 = (n: number) => String(n).padStart(2, "0");
const isoDate = (d: Date) => d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
const nameOf = (t: any) => String(t.name ?? t.full_name ?? t.teacher_name ?? "");
const empOf = (t: any) => String(t.employee_id ?? t.emp_id ?? t.teacher_id ?? "");
const genderOf = (t: any) => {
  const v = norm(t.gender);
  return ["male", "m"].includes(v) ? "Male" : ["female", "f"].includes(v) ? "Female" : "";
};
const keyOf = (name: unknown, emp: unknown) => norm(name) + "|" + norm(emp);
const LOCK_MS = 60 * 60 * 1000; // save hone ke 1 ghante baad lock
const isExpired = (ex: any, nowMs: number) => !ex.saved_at || nowMs - new Date(ex.saved_at).getTime() > LOCK_MS;

export default function TeacherAttendanceMark() {
  const [teachers, setTeachers] = useState<any[]>([]);
  const [existing, setExisting] = useState<Map<string, any>>(new Map());
  const [marks, setMarks] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
    // who is logged in: the admin marks every campus, a campus user marks only their own campus
  const { profile, isAdmin, campus: myCampus } = useProfile();
  const campus = isAdmin ? "" : myCampus;
  const [gender, setGender] = useState("");
  const [date, setDate] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [saving, setSaving] = useState(false);
  const [now, setNow] = useState<Date | null>(null);

    useEffect(() => {
    setDate(isoDate(new Date()));
  }, []);

  useEffect(() => {
    // wait until we know who is logged in
    if (!isAdmin && !myCampus) return;
    let tq = supabase.from("teachers").select("*");
    if (!isAdmin) tq = tq.ilike("campus", myCampus);
    tq.then(({ data, error }) => {
      if (error) console.log(error);
      setTeachers(((data || []) as any[]).filter((t) => isAdmin || norm(t.campus) === norm(myCampus)));
      setLoading(false);
    });
  }, [isAdmin, myCampus]);

  useEffect(() => {
  setNow(new Date());
  const t = setInterval(() => setNow(new Date()), 30000);
  return () => clearInterval(t);
}, []);

  async function loadExisting(d: string) {
        let aq = supabase.from("attendance").select("*").eq("person_type", "teacher").eq("date", d);
    if (!isAdmin) aq = aq.ilike("campus", myCampus);
    const { data, error } = await aq;
    if (error) console.log(error);
    const map = new Map<string, any>();
    (data || []).forEach((r: any) => map.set(keyOf(r.person_name, r.roll_no), r));
    setExisting(map);
  }

    useEffect(() => {
    if (!date) return;
    if (!isAdmin && !myCampus) return;
    setMarks({});
    loadExisting(date);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, isAdmin, myCampus]);

  // ---------- Filters ----------
  const scoped = teachers.filter((t) => (!campus || norm(t.campus) === norm(campus)) && (!gender || genderOf(t) === gender));
  const statusOf = (t: any) => marks[String(t.id)] ?? existing.get(keyOf(nameOf(t), empOf(t)))?.status ?? "Present";
const nowMs = now ? now.getTime() : Date.now();
const savedRow = (t: any) => existing.get(keyOf(nameOf(t), empOf(t)));
const isLocked = (t: any) => {
  const ex = savedRow(t);
  return !!ex && isExpired(ex, nowMs);
};
const allLocked = scoped.length > 0 && scoped.every(isLocked);
const someLocked = scoped.some(isLocked);
const hasEditableSaved = scoped.some((t) => savedRow(t) && !isLocked(t));
// Edit ke liye sab se kam bacha hua waqt (minutes)
const minsLeft = (() => {
  const left = scoped
    .map(savedRow)
    .filter((ex: any) => ex && !isExpired(ex, nowMs))
    .map((ex: any) => LOCK_MS - (nowMs - new Date(ex.saved_at).getTime()));
  return left.length ? Math.max(1, Math.ceil(Math.min(...left) / 60000)) : 0;
})();
  const total = scoped.length;
  const countOf = (st: string) => scoped.filter((t) => statusOf(t) === st).length;
  const present = countOf("Present");
  const absent = countOf("Absent");
  const late = countOf("Late");
  const pct = (n: number) => (total ? ((n / total) * 100).toFixed(1) : "0.0") + "%";
  const show = (n: number) => (loading ? "-" : n.toLocaleString());

  const q = norm(search);
  const filtered = scoped.filter((t) => !q || [nameOf(t), t.cnic].some((v) => norm(v).includes(q)));
  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * perPage;
  const pageRows = filtered.slice(startIdx, startIdx + perPage);
  const firstPage = Math.max(1, Math.min(safePage - 1, totalPages - 2));
  const pageNumbers: number[] = [];
  for (let p = firstPage; p <= Math.min(totalPages, firstPage + 2); p++) pageNumbers.push(p);

  // ---------- Actions ----------
 const setMark = (t: any, st: string) => {
  if (isLocked(t)) return;
  setMarks((p) => ({ ...p, [String(t.id)]: st }));
};
const markAllPresent = () =>
  setMarks((p) => ({ ...p, ...Object.fromEntries(scoped.filter((t) => !isLocked(t)).map((t) => [String(t.id), "Present"])) }));

async function save() {
  // Taza waqt se dobara check, chahe page der se khula ho
  const nowMsFresh = Date.now();
  const editable = scoped.filter((t) => {
    const ex = savedRow(t);
    return !ex || !isExpired(ex, nowMsFresh);
  });
  if (editable.length === 0) return alert("The 1-hour edit window has passed. This attendance is locked.");
  setSaving(true);
  const toInsert: any[] = [];
  const updates: PromiseLike<any>[] = [];
  editable.forEach((t) => {
    const status = statusOf(t);
    const ex = savedRow(t);
    if (ex) {
      if (ex.status !== status) updates.push(supabase.from("attendance").update({ status }).eq("id", ex.id));
    } else {
      toInsert.push({ person_type: "teacher", person_name: nameOf(t), roll_no: empOf(t), campus: t.campus ?? campus, date, status });
    }
  });
  const results = await Promise.all(updates);
  let insertError: any = null;
  if (toInsert.length) insertError = (await supabase.from("attendance").insert(toInsert)).error;
  setSaving(false);
  const failed = results.find((r: any) => r.error)?.error || insertError;
  if (failed) return alert("Save failed: " + failed.message);
  setMarks({});
  await loadExisting(date);
  alert("Attendance saved. You can change it for the next 1 hour, after which it will be locked.");
}

  const stats = [
    { title: "Total Teachers", value: total, note: "", icon: Users, box: "bg-sky-50 border-sky-100", circle: "bg-sky-100 text-blue-600", text: "text-navy" },
    { title: "Present", value: present, note: pct(present), icon: CheckCircle2, box: "bg-emerald-50 border-emerald-100", circle: "bg-emerald-500 text-white", text: "text-emerald-700" },
    { title: "Absent", value: absent, note: pct(absent), icon: XCircle, box: "bg-red-50 border-red-100", circle: "bg-red-500 text-white", text: "text-red-600" },
    { title: "Late", value: late, note: pct(late), icon: Clock, box: "bg-amber-50 border-amber-100", circle: "bg-amber-500 text-white", text: "text-amber-700" },
  ];

  const btn = (active: boolean, st: string) =>
    active
      ? st === "Present" ? "bg-emerald-600 text-white" : st === "Absent" ? "bg-red-500 text-white" : "bg-amber-500 text-white"
      : "bg-sky-100 text-brand hover:bg-sky-200";

  return (
    <main className="flex flex-col gap-3 p-3">
      {/* Top bar */}
      <header className="flex h-10 items-center gap-4 print:hidden">
        <div className={field + " flex max-w-xl flex-1 items-center gap-2 rounded-full bg-sky-50 py-2"}>
          <Search className="size-4 text-muted" />
          <input className="w-full bg-transparent outline-none" placeholder="Search here..." />
        </div>
        <div className="ml-auto flex items-center gap-4">
          <Bell className="size-5 text-navy" />
          <div className="flex items-center gap-2">
                        <div className="grid size-9 place-items-center rounded-full bg-navy text-white">{(profile?.fullName || "A").trim()[0]?.toUpperCase()}</div>
            <div className="leading-tight">
              <b className="text-sm text-navy">{profile?.fullName || "Admin"}</b>
              <small className="block text-xs text-muted">{isAdmin ? "Administrator" : myCampus}</small>
            </div>
          </div>
        </div>
      </header>

      {/* Title row */}
      <section className="flex items-start justify-between gap-3">
       <div className="leading-tight">
  <Link href="/attendance/teachers" className="mb-1 flex w-fit items-center gap-1.5 text-sm font-medium text-blue-600 hover:text-blue-700 print:hidden">
    <ArrowLeft className="size-4" /> Back to Attendance
  </Link>
  <h1 className="text-3xl font-bold text-navy">Teacher Attendance Mark</h1>
  <p className="text-sm text-brand">Manage daily attendance for your teachers.</p>
</div>
        <div className="flex flex-col items-end gap-2.5 print:hidden">
          <div className="flex items-center gap-4 text-[0.7rem] text-brand">
            <span className="flex items-center gap-1.5"><Calendar className="size-4" />{now ? now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : ""}</span>
            <span className="flex items-center gap-1.5"><Clock className="size-4" />{now ? now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }) : ""}</span>
<button type="button" onClick={save} disabled={saving || allLocked} className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60">
  {allLocked ? <Lock className="size-4" /> : <Save className="size-4" />} {saving ? "Saving..." : allLocked ? "Attendance locked" : "Save attendance"}
</button>
          </div>
          <div className="flex items-center gap-2">
           
            <button type="button" onClick={() => alert("Import ka feature abhi shamil nahi kiya gaya.")} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-brand shadow-sm">
              <Download className="size-4" /> Import
            </button>
            <button type="button" onClick={() => window.print()} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-brand shadow-sm">
              <Printer className="size-4" /> Print
            </button>
           
          </div>
        </div>
      </section>

      {/* Gender / Date */}
      <section className="grid grid-cols-2 gap-3 print:hidden">
        <div>
          <label className="mb-1 block text-sm font-semibold text-navy">Gender</label>
          <select className={field + " w-full py-2.5 text-sm"} value={gender} onChange={(e) => { setGender(e.target.value); setPage(1); }}>
            <option value="">All</option>
            <option value="Male">Male</option>
            <option value="Female">Female</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-sm font-semibold text-navy">Date</label>
          <div className={field + " flex items-center gap-2 py-2.5 text-sm"}>
            <Calendar className="size-4 text-brand" />
            <input type="date" className="w-full bg-transparent outline-none" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>
      </section>

{allLocked && (
  <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
    <Lock className="size-4" /> Attendance for this date is locked. You can view it but cannot change it.
  </div>
)}
{!allLocked && someLocked && (
  <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
    <Lock className="size-4" /> Some teachers are locked for this date. Only the remaining teachers can be marked.
  </div>
)}
{hasEditableSaved && !someLocked && (
  <div className="flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800">
    <Clock className="size-4" /> Attendance is saved. You can change it for about {minsLeft} more minute{minsLeft === 1 ? "" : "s"}, after which it will be locked.
  </div>
)}
      {/* Stat cards */}
      <section className="grid grid-cols-4 gap-3">
        {stats.map((s) => (
          <div key={s.title} className={"flex items-center gap-3 rounded-xl border p-3 " + s.box}>
            <div className={"grid size-14 shrink-0 place-items-center rounded-full " + s.circle}>
              <s.icon className="size-7" />
            </div>
            <div className="leading-tight">
              <h4 className={"text-sm font-semibold " + s.text}>{s.title}</h4>
              <div className="text-3xl font-bold text-navy">{show(s.value)}</div>
              {s.note && <small className={"text-xs " + s.text}>({s.note})</small>}
            </div>
          </div>
        ))}
      </section>

      {/* Table */}
      <section className="rounded-xl bg-white p-3 shadow-sm">
        <div className="mb-2 flex items-center gap-3">
          <h3 className="mr-auto text-xl font-bold text-navy">Teacher Attendance</h3>
          <div className={field + " flex w-96 items-center gap-2 print:hidden"}>
            <Search className="size-3.5 text-brand" />
            <input className="w-full bg-transparent outline-none" placeholder="Search teachers by name or CNIC no.." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          </div>
          <button type="button" onClick={markAllPresent} disabled={allLocked} className={field + " flex items-center gap-2 py-2 font-semibold text-brand disabled:opacity-50 print:hidden"}>
            <Users className="size-4" /> Mark all present
          </button>
        </div>

        <table className="w-full text-left text-sm">
          <thead className="bg-sky-50">
            <tr>{["Sr. #", "Name", "CNIC No.", "Phone No.", "Gender", "Attendance"].map((h) => <th key={h} className="px-3 py-2 text-xs font-semibold text-navy">{h}</th>)}</tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={6} className="p-4 text-center text-muted">Loading...</td></tr>}
            {!loading && pageRows.length === 0 && <tr><td colSpan={6} className="p-4 text-center text-muted">Koi teacher nahi mila.</td></tr>}
            {pageRows.map((t, i) => {
              const st = statusOf(t);
              return (
                <tr key={t.id} className="border-b border-slate-100">
                  <td className="px-3 py-2 font-semibold text-navy">{startIdx + i + 1}</td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-3">
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-slate-200 text-slate-500"><User className="size-4" /></span>
                      <span className="text-navy">{nameOf(t) || "-"}</span>
                    </div>
                  </td>
                  <td className="px-3 py-2 text-brand">{t.cnic || "-"}</td>
                  <td className="px-3 py-2 text-brand">{t.phone || "-"}</td>
                  <td className="px-3 py-2 font-medium text-navy">{genderOf(t) || "-"}</td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      {OPTIONS.map((o) => (
                        <button
  key={o}
  type="button"
  onClick={() => setMark(t, o)}
  disabled={isLocked(t)}
  className={"w-24 rounded-lg py-1.5 text-xs font-semibold " + btn(st === o, o) + (isLocked(t) ? " cursor-not-allowed opacity-70" : "")}
>
  {o}
</button>
                      ))}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="mt-2 flex items-center justify-between text-xs text-muted print:hidden">
          <span className="flex items-center gap-2">
            <Info className="size-5 text-blue-600" />
            Showing {filtered.length === 0 ? 0 : startIdx + 1} - {Math.min(startIdx + perPage, filtered.length)} of {filtered.length} teachers
          </span>
          <div className="flex items-center gap-3">
            <span>Rows per page</span>
            <select className={field} value={perPage} onChange={(e) => { setPerPage(Number(e.target.value)); setPage(1); }}>
              {[10, 20, 50].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
            <div className="flex items-center gap-1.5">
              <button type="button" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)} className="grid size-7 place-items-center rounded-md border border-slate-300 bg-white text-brand disabled:opacity-40"><ChevronLeft className="size-4" /></button>
              {pageNumbers.map((p) => (
                <button key={p} type="button" onClick={() => setPage(p)} className={"grid size-7 place-items-center rounded-md border text-xs font-medium " + (p === safePage ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white text-navy")}>{p}</button>
              ))}
              <button type="button" disabled={safePage >= totalPages} onClick={() => setPage(safePage + 1)} className="grid size-7 place-items-center rounded-md border border-slate-300 bg-white text-brand disabled:opacity-40"><ChevronRight className="size-4" /></button>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}