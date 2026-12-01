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
  const keyOf = (type: unknown, name: unknown, emp: unknown, campus: unknown) => norm(type) + "|" + norm(name) + "|" + norm(emp) + "|" + norm(campus);
  const typeOfPerson = (t: any) => (t._type === "staff" ? "staff" : "teacher");
  const pkey = (t: any) => typeOfPerson(t) + ":" + t.id;
const LOCK_MS = 60 * 60 * 1000; // save hone ke 1 ghante baad lock
const isExpired = (ex: any, nowMs: number) => !ex.saved_at || nowMs - new Date(ex.saved_at).getTime() > LOCK_MS;

export default function TeacherAttendanceMark() {
  const [teachers, setTeachers] = useState<any[]>([]);
  const [existing, setExisting] = useState<Map<string, any>>(new Map());
  const [marks, setMarks] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
    // who is logged in: the admin marks every campus, a campus user marks only their own campus
  const { profile, isAdmin, campus: myCampus, ownsCampus } = useProfile();
  const [campusSel, setCampusSel] = useState<string | null>(null);
  const campus = campusSel ?? myCampus; // shuru mein apna campus, baad mein koi bhi dekh sakte hain
  const [gender, setGender] = useState("");
    const [typeSel, setTypeSel] = useState("");
  const [date, setDate] = useState("");
    const todayIso = isoDate(new Date());
  const isSundayDate = !!date && new Date(date + "T00:00:00").getDay() === 0;
  const futureDate = !!date && date > todayIso;
  const pastBlocked = !isAdmin && !!date && date < todayIso; // guzre din sirf admin
  const noMarking = isSundayDate || futureDate || pastBlocked;
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [perPageInput, setPerPageInput] = useState("10");
  const perPage = Math.max(1, Math.min(1000, parseInt(perPageInput, 10) || 10));
  const [saving, setSaving] = useState(false);
  const [now, setNow] = useState<Date | null>(null);

    useEffect(() => {
    setDate(isoDate(new Date()));
  }, []);

  useEffect(() => {
    // wait until we know who is logged in
    if (!isAdmin && !myCampus) return;
    Promise.all([supabase.from("teachers").select("*"), supabase.from("staff").select("*")]).then(([t, s]) => {
    if (t.error) console.log(t.error);
    if (s.error) console.log(s.error);
    setTeachers([
      ...((t.data || []) as any[]).map((x) => ({ ...x, _type: "teacher" })),
      ...((s.data || []) as any[]).map((x) => ({ ...x, _type: "staff" })),
    ]);
    setLoading(false);
  });
  }, [isAdmin, myCampus]);

  useEffect(() => {
  setNow(new Date());
  const t = setInterval(() => setNow(new Date()), 30000);
  return () => clearInterval(t);
}, []);

  async function loadExisting(d: string) {
    const { data, error } = await supabase.from("attendance").select("*").in("person_type", ["teacher", "staff"]).eq("date", d);
    if (error) console.log(error);
    const map = new Map<string, any>();
    (data || []).forEach((r: any) => map.set(keyOf(r.person_type, r.person_name, r.roll_no, r.campus), r));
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
  const scoped = teachers.filter((t) => (!campus || norm(t.campus) === norm(campus))&& (!gender || genderOf(t) === gender) && (!typeSel || t._type === typeSel));
  const statusOf = (t: any) => marks[pkey(t)] ?? savedRow(t)?.status ?? "Present";
const nowMs = now ? now.getTime() : Date.now();
const savedRow = (t: any) => existing.get(keyOf(typeOfPerson(t), nameOf(t), empOf(t), t.campus));
const isLocked = (t: any) => {
    if (noMarking) return true;
  if (!ownsCampus(String(t.campus ?? ""))) return true; // doosre campus ka teacher: sirf view
  const ex = savedRow(t);
  return !!ex && isExpired(ex, nowMs);
};
const viewOnly = !!campus && !ownsCampus(campus);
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
  setMarks((p) => ({ ...p, [pkey(t)]: st }));
};
const markAllPresent = () =>
  setMarks((p) => ({ ...p, ...Object.fromEntries(scoped.filter((t) => !isLocked(t)).map((t) => [pkey(t), "Present"])) }));

async function save() {
    if (noMarking) {
    return alert(isSundayDate ? "Sunday is a holiday." : futureDate ? "Attendance cannot be marked for a future date." : "Only the admin can mark attendance for past dates.");
  }
  // Taza waqt se dobara check, chahe page der se khula ho
  const nowMsFresh = Date.now();
  const editable = scoped.filter((t) => {
    if (!ownsCampus(String(t.campus ?? ""))) return false;
    const ex = savedRow(t);
    return !ex || !isExpired(ex, nowMsFresh);
  });
  if (editable.length === 0) {
    return alert(viewOnly ? "You can only mark attendance of your own campus." : "The 1-hour edit window has passed. This attendance is locked.");
  }
  setSaving(true);
  const toInsert: any[] = [];
  const updates: PromiseLike<any>[] = [];
  editable.forEach((t) => {
    const status = statusOf(t);
    const ex = savedRow(t);
    if (ex) {
      if (ex.status !== status) updates.push(supabase.from("attendance").update({ status }).eq("id", ex.id));
    } else {
      toInsert.push({ person_type: typeOfPerson(t), person_name: nameOf(t), roll_no: empOf(t), campus: t.campus ?? campus, date, status });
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
    { title: typeSel === "teacher" ? "Total Teachers" : typeSel === "staff" ? "Total Staff" : "Teachers & Staff", value: total, note: "", icon: Users, box: "bg-sky-50 border-sky-100", circle: "bg-sky-100 text-blue-600", text: "text-navy" },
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

            <label className="relative flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-white shadow-sm">
              <Building2 className="size-4" />
              <select className="min-w-36 cursor-pointer appearance-none bg-transparent pr-6 text-xs font-semibold text-white outline-none" value={campus || ""} onChange={(e) => { setCampusSel(e.target.value); setPage(1); }}>
                <option value="" className="text-navy">All Campuses</option>
                {campusList.map((c) => <option key={c.name} value={c.name} className="text-navy">{c.name}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 size-4" />
            </label>

            <button type="button" onClick={save} disabled={saving || allLocked} className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60">
              {allLocked ? <Lock className="size-4" /> : <Save className="size-4" />} {saving ? "Saving..." : allLocked ? "Attendance locked" : "Save attendance"}
            </button>
          </div>
          <div className="flex items-center gap-2">
           
            <button type="button" onClick={() => alert("The import feature has not been added yet.")} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-brand shadow-sm">
              <Download className="size-4" /> Import
            </button>
            <button type="button" onClick={() => window.print()} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-brand shadow-sm">
              <Printer className="size-4" /> Print
            </button>
           
          </div>
        </div>
      </section>

      {/* Gender / Date */}
  <section className="grid grid-cols-3 gap-3 print:hidden">
    <div>
      <label className="mb-1 block text-sm font-semibold text-navy">Type</label>
      <select className={field + " w-full py-2.5 text-sm"} value={typeSel} onChange={(e) => { setTypeSel(e.target.value); setPage(1); }}>
        <option value="">Teachers &amp; Staff</option>
        <option value="teacher">Teachers</option>
        <option value="staff">Supporting Staff</option>
      </select>
    </div>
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
            <input type="date" className="w-full bg-transparent outline-none" value={date} max={todayIso} min={isAdmin ? undefined : todayIso} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>
      </section>

{noMarking && (
  <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
    <Lock className="size-4" />
    {isSundayDate
      ? "Sunday is a holiday. Attendance is not marked on this day and no salary is deducted."
      : futureDate
      ? "Attendance cannot be marked for a future date."
      : "Only the admin can mark attendance for past dates. A day with no attendance marked counts as absent in the salary."}
  </div>
)}
{viewOnly && (
  <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
    <Lock className="size-4" /> {campus} attendance is view-only. You can only mark attendance of your own campus ({myCampus || "-"}).
  </div>
)}
{allLocked && !viewOnly && !noMarking && (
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
            <tr>{["Sr. #", "Name", "Type", "CNIC No.", "Phone No.", "Gender", "Attendance"].map((h) => <th key={h} className="px-3 py-2 text-xs font-semibold text-navy">{h}</th>)}</tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={7} className="p-4 text-center text-muted">Loading...</td></tr>}
            {!loading && pageRows.length === 0 && <tr><td colSpan={7} className="p-4 text-center text-muted">No teachers found.</td></tr>}
            {pageRows.map((t, i) => {
              const st = statusOf(t);
              return (
                <tr key={pkey(t)} className="border-b border-slate-100">
                  <td className="px-3 py-2 font-semibold text-navy">{startIdx + i + 1}</td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-3">
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-slate-200 text-slate-500"><User className="size-4" /></span>
                          <span className="text-navy">{nameOf(t) || "-"}{t._type === "staff" && t.designation && <small className="block text-[0.65rem] text-muted">{t.designation}</small>}</span>
                    </div>
                  </td>
                    <td className="px-3 py-2">
    <span className={"whitespace-nowrap rounded-full px-3 py-0.5 text-xs font-medium " + (t._type === "staff" ? "bg-violet-100 text-violet-700" : "bg-sky-100 text-sky-700")}>{t._type === "staff" ? "Staff" : "Teacher"}</span>
  </td>
                  <td className="px-3 py-2 text-brand">{t.cnic || "-"}   </td>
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
            <input
              type="number"
              min={1}
              max={1000}
              aria-label="Rows per page"
              className={field + " w-16 text-center"}
              value={perPageInput}
              onChange={(e) => { setPerPageInput(e.target.value); setPage(1); }}
              onBlur={() => setPerPageInput(String(perPage))}
            />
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