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
const className = (g: unknown) => (/^\d+$/.test(String(g ?? "").trim()) ? "Class " + String(g).trim() : String(g ?? ""));
const regNo = (s: any) => s.registration_number ?? s.registration_no ?? s.roll_number ?? s.roll_no ?? "-";
const rollOf = (s: any) => String(s.roll_number ?? s.roll_no ?? "");
// name + roll number + campus, so two students with the same name in two campuses never get mixed
const keyOf = (name: unknown, roll: unknown, campus: unknown) => norm(name) + "|" + norm(roll) + "|" + norm(campus);
const LOCK_MS = 60 * 60 * 1000; // locked 1 hour after saving
const isExpired = (ex: any, nowMs: number) => !ex.saved_at || nowMs - new Date(ex.saved_at).getTime() > LOCK_MS;

export default function StudentAttendanceMark() {
  // who is logged in: the admin sees every campus, a campus user sees only their own campus
  const { isAdmin, campus: myCampus } = useProfile();

  const [students, setStudents] = useState<any[]>([]);
  const [existing, setExisting] = useState<Map<string, any>>(new Map());
  const [marks, setMarks] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  const [campusSel, setCampusSel] = useState("");
  // a campus user is always locked to their own campus
  const campus = isAdmin ? campusSel : myCampus;

  const [cls, setCls] = useState("");
  const [section, setSection] = useState("");
  const [date, setDate] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [saving, setSaving] = useState(false);
  const [now, setNow] = useState<Date | null>(null);

  // the campus of a student (used when the attendance is saved and found again)
  const campusOf = (s: any) => String(s.campus || campus || "");

  useEffect(() => {
    setDate(isoDate(new Date()));
  }, []);

  useEffect(() => {
    // wait until we know who is logged in
    if (!isAdmin && !myCampus) return;
    async function load() {
      let sq = supabase.from("students").select("*");
      // a campus user only receives the students of their own campus
      if (!isAdmin) sq = sq.ilike("campus", myCampus);
      const { data, error } = await sq;
      if (error) console.log(error);
      setStudents(((data || []) as any[]).filter((r) => isAdmin || norm(r.campus) === norm(myCampus)));
      setLoading(false);
    }
    load();
  }, [isAdmin, myCampus]);

  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  async function loadExisting(d: string) {
    let eq = supabase.from("attendance").select("*").eq("person_type", "student").eq("date", d);
    if (!isAdmin) eq = eq.ilike("campus", myCampus);
    const { data, error } = await eq;
    if (error) console.log(error);
    const map = new Map<string, any>();
    (data || []).forEach((r: any) => {
      if (isAdmin || norm(r.campus) === norm(myCampus)) map.set(keyOf(r.person_name, r.roll_no, r.campus), r);
    });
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
  const classOptions = Array.from(new Set(students.map((s) => String(s.grade ?? "").trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const sectionOptions = Array.from(
    new Set(students.filter((s) => !cls || norm(s.grade) === norm(cls)).map((s) => String(s.section ?? "").trim()).filter(Boolean))
  ).sort();

  const scoped = students.filter(
    (s) => (!campus || norm(s.campus) === norm(campus)) && (!cls || norm(s.grade) === norm(cls)) && (!section || norm(s.section) === norm(section))
  );
  const savedRow = (s: any) => existing.get(keyOf(s.name, rollOf(s), campusOf(s)));
  const statusOf = (s: any) => marks[String(s.id)] ?? savedRow(s)?.status ?? "Present";
  const nowMs = now ? now.getTime() : Date.now();
  const isLocked = (s: any) => {
    const ex = savedRow(s);
    return !!ex && isExpired(ex, nowMs);
  };
  const allLocked = scoped.length > 0 && scoped.every(isLocked);
  const someLocked = scoped.some(isLocked);
  const hasEditableSaved = scoped.some((s) => savedRow(s) && !isLocked(s));
  const minsLeft = (() => {
    const left = scoped
      .map(savedRow)
      .filter((ex: any) => ex && !isExpired(ex, nowMs))
      .map((ex: any) => LOCK_MS - (nowMs - new Date(ex.saved_at).getTime()));
    return left.length ? Math.max(1, Math.ceil(Math.min(...left) / 60000)) : 0;
  })();

  const total = scoped.length;
  const countOf = (st: string) => scoped.filter((s) => statusOf(s) === st).length;
  const present = countOf("Present");
  const absent = countOf("Absent");
  const late = countOf("Late");
  const pct = (n: number) => (total ? ((n / total) * 100).toFixed(1) : "0.0") + "%";
  const show = (n: number) => (loading ? "-" : n.toLocaleString());

  const q = norm(search);
  const filtered = scoped.filter((s) => !q || [s.name, regNo(s), s.father].some((v) => norm(v).includes(q)));
  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * perPage;
  const pageRows = filtered.slice(startIdx, startIdx + perPage);
  const firstPage = Math.max(1, Math.min(safePage - 1, totalPages - 2));
  const pageNumbers: number[] = [];
  for (let p = firstPage; p <= Math.min(totalPages, firstPage + 2); p++) pageNumbers.push(p);

  // ---------- Actions ----------
  const setMark = (s: any, st: string) => {
    if (isLocked(s)) return;
    setMarks((p) => ({ ...p, [String(s.id)]: st }));
  };
  const markAllPresent = () =>
    setMarks((p) => ({ ...p, ...Object.fromEntries(scoped.filter((s) => !isLocked(s)).map((s) => [String(s.id), "Present"])) }));

  async function save() {
    const nowMsFresh = Date.now();
    const editable = scoped.filter((s) => {
      const ex = savedRow(s);
      return !ex || !isExpired(ex, nowMsFresh);
    });
    if (editable.length === 0) return alert("The 1-hour edit window has passed. This attendance is locked.");
    setSaving(true);
    const toInsert: any[] = [];
    const updates: PromiseLike<any>[] = [];
    editable.forEach((s) => {
      const status = statusOf(s);
      const ex = savedRow(s);
      if (ex) {
        if (ex.status !== status) updates.push(supabase.from("attendance").update({ status }).eq("id", ex.id));
      } else {
        toInsert.push({ person_type: "student", person_name: s.name, roll_no: rollOf(s), grade: s.grade, section: s.section, campus: campusOf(s), date, status });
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
    { title: "Total Students", value: total, note: "", icon: Users, box: "bg-sky-50 border-sky-100", circle: "bg-sky-100 text-blue-600", text: "text-navy" },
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
            <div className="grid size-9 place-items-center rounded-full bg-navy text-white">A</div>
            <div className="leading-tight">
              <b className="text-sm text-navy">{isAdmin ? "Admin" : myCampus}</b>
              <small className="block text-xs text-muted">{isAdmin ? "Administrator" : "Campus Staff"}</small>
            </div>
          </div>
        </div>
      </header>

      {/* Title row */}
      <section className="flex items-start justify-between gap-3">
        <div className="leading-tight">
          <Link href="/attendance" className="mb-1 flex w-fit items-center gap-1.5 text-sm font-medium text-blue-600 hover:text-blue-700 print:hidden">
            <ArrowLeft className="size-4" /> Back to Attendance
          </Link>
          <h1 className="text-3xl font-bold text-navy">Students Attendance Mark</h1>
          <p className="text-sm text-brand">Manage daily attendance for your students.</p>
        </div>
        <div className="flex flex-col items-end gap-2.5 print:hidden">
          <div className="flex items-center gap-4 text-[0.7rem] text-brand">
            <span className="flex items-center gap-1.5"><Calendar className="size-4" />{now ? now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : ""}</span>
            <span className="flex items-center gap-1.5"><Clock className="size-4" />{now ? now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }) : ""}</span>
            <label className="relative flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-white shadow-sm">
              <Building2 className="size-4" />
              {isAdmin ? (
                <>
                  <select className="min-w-36 cursor-pointer appearance-none bg-transparent pr-6 text-xs font-semibold text-white outline-none" value={campusSel} onChange={(e) => { setCampusSel(e.target.value); setPage(1); }}>
                    <option value="" className="text-navy">All Campuses</option>
                    {campusList.map((c) => <option key={c.name} value={c.name} className="text-navy">{c.name}</option>)}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 size-4" />
                </>
              ) : (
                <span className="min-w-36 text-xs font-semibold">{myCampus}</span>
              )}
            </label>
          </div>
          <div className="flex items-center gap-2">

            <button type="button" onClick={() => alert("The import feature has not been added yet.")} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-brand shadow-sm">
              <Download className="size-4" /> Import
            </button>
            <button type="button" onClick={() => window.print()} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-brand shadow-sm">
              <Printer className="size-4" /> Print
            </button>
            <button type="button" onClick={save} disabled={saving || allLocked} className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60">
              {allLocked ? <Lock className="size-4" /> : <Save className="size-4" />} {saving ? "Saving..." : allLocked ? "Attendance locked" : "Save attendance"}
            </button>
          </div>
        </div>
      </section>

      {/* Class / Section / Date */}
      <section className="grid grid-cols-3 gap-3 print:hidden">
        <div>
          <label className="mb-1 block text-sm font-semibold text-navy">Class</label>
          <select className={field + " w-full py-2.5 text-sm"} value={cls} onChange={(e) => { setCls(e.target.value); setSection(""); setPage(1); }}>
            <option value="">All Classes</option>
            {classOptions.map((c) => <option key={c} value={c}>{className(c)}</option>)}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-sm font-semibold text-navy">Section</label>
          <select className={field + " w-full py-2.5 text-sm"} value={section} onChange={(e) => { setSection(e.target.value); setPage(1); }}>
            <option value="">All Section</option>
            {sectionOptions.map((s) => <option key={s} value={s}>{s}</option>)}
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
          <Lock className="size-4" /> Attendance for this selection is locked. You can view it but cannot change it.
        </div>
      )}
      {!allLocked && someLocked && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <Lock className="size-4" /> Some students are locked. Only the remaining students can be marked.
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
          <h3 className="mr-auto text-xl font-bold text-navy">{cls ? className(cls) : "All Classes"} attendance</h3>
          <div className={field + " flex w-96 items-center gap-2 print:hidden"}>
            <Search className="size-3.5 text-brand" />
            <input className="w-full bg-transparent outline-none" placeholder="Search students by name or registration no..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          </div>
          <button type="button" onClick={markAllPresent} disabled={allLocked} className={field + " flex items-center gap-2 py-2 font-semibold text-brand disabled:opacity-50 print:hidden"}>
          </button>
        </div>

        <table className="w-full text-left text-sm">
          <thead className="bg-sky-50">
            <tr>{["Sr. #", "Registration No.", "Name", "Father Name", "Attendance"].map((h) => <th key={h} className="px-3 py-2 text-xs font-semibold text-navy">{h}</th>)}</tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={5} className="p-4 text-center text-muted">Loading...</td></tr>}
            {!loading && pageRows.length === 0 && <tr><td colSpan={5} className="p-4 text-center text-muted">No students found.</td></tr>}
            {pageRows.map((s, i) => {
              const st = statusOf(s);
              return (
                <tr key={s.id} className="border-b border-slate-100">
                  <td className="px-3 py-2 font-semibold text-navy">{startIdx + i + 1}</td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-3">
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-slate-200 text-slate-500"><User className="size-4" /></span>
                      <span className="text-brand">{regNo(s)}</span>
                    </div>
                  </td>
                  <td className="px-3 py-2 font-semibold text-navy">{s.name}</td>
                  <td className="px-3 py-2 text-brand">{s.father || "-"}</td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      {OPTIONS.map((o) => (
                        <button
                          key={o}
                          type="button"
                          onClick={() => setMark(s, o)}
                          disabled={isLocked(s)}
                          className={"w-24 rounded-lg py-1.5 text-xs font-semibold " + btn(st === o, o) + (isLocked(s) ? " cursor-not-allowed opacity-70" : "")}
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
            Showing {filtered.length === 0 ? 0 : startIdx + 1} - {Math.min(startIdx + perPage, filtered.length)} of {filtered.length} students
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