"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import { usePrefs } from "@/components/preferencesContext";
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
const regNo = (s: any) => s.registration_number ?? s.registration_no ?? s.roll_number ?? s.roll_no ?? "-";
const rollOf = (s: any) => String(s.roll_number ?? s.roll_no ?? "");
// name + roll number + campus, so two students with the same name in two campuses never get mixed
const keyOf = (name: unknown, roll: unknown, campus: unknown) => norm(name) + "|" + norm(roll) + "|" + norm(campus);
const LOCK_MS = 60 * 60 * 1000; // locked 1 hour after saving
const isExpired = (ex: any, nowMs: number) => !ex.saved_at || nowMs - new Date(ex.saved_at).getTime() > LOCK_MS;

// ---------- classes table ke helpers ----------
const val = (row: any, keys: string[]) => {
  for (const k of keys) if (row?.[k] !== undefined && row[k] !== null && String(row[k]).trim() !== "") return String(row[k]).trim();
  return "";
};
// Class ki pehchan: "Grade 2" / "2" -> "2", "P.G" / "PG" -> "pg", "Prep" -> "prep"
const ckey = (v: unknown) => {
  const t = norm(v).replace(/^(grade|class)\s*/, "").replace(/[^a-z0-9]/g, "");
  return /^\d+(st|nd|rd|th)?$/.test(t) ? t.replace(/\D/g, "") : t;
};
const isNumKey = (k: string) => /^\d+$/.test(k);
const classGrade = (r: any) => val(r, ["grade", "class", "grade_name"]);
const classNameRaw = (r: any) => val(r, ["class_name", "name", "title"]);
const classBase = (r: any) => classNameRaw(r).split("-")[0].trim(); // "Prep -A" -> "Prep"
const rowKey = (r: any) => ckey(classGrade(r)) || ckey(classBase(r));
// Is class row ke saath students ke grade ka jo bhi likha ho wo match ho jaye ("P" aur "Prep" dono)
const rowCands = (r: any) => Array.from(new Set([ckey(classGrade(r)), ckey(classBase(r))].filter(Boolean)));
// Supabase ek baar mein sirf 1000 rows deta hai, is liye tukron mein saari rows uthate hain
async function fetchAll(build: () => any): Promise<any[]> {
  const all: any[] = [];
  for (let i = 0; i < 50; i++) {
    const { data, error } = await build().range(i * 1000, i * 1000 + 999);
    if (error) throw new Error(error.message);
    all.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return all;
}
export default function StudentAttendanceMark() {
  const { formatDate, formatTime } = usePrefs(); // date aur time ka format Settings se
  // who is logged in: the admin sees every campus, a campus user sees only their own campus
  const { isAdmin, campus: myCampus, ownsCampus } = useProfile();

  const [students, setStudents] = useState<any[]>([]);
  const [classRows, setClassRows] = useState<any[]>([]);
  const [existing, setExisting] = useState<Map<string, any>>(new Map());
  const [marks, setMarks] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  const [campusSel, setCampusSel] = useState<string | null>(null);
  const campus = campusSel ?? myCampus; // shuru mein apna campus, baad mein koi bhi dekh sakte hain

  const [cls, setCls] = useState(""); // class ki key (jaise "1", "pg", "prep")
  const [section, setSection] = useState("");
  const [date, setDate] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [perPageInput, setPerPageInput] = useState("10");
  const perPage = Math.max(1, Math.min(1000, parseInt(perPageInput, 10) || 10));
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
      try {
        const data = await fetchAll(() => supabase.from("students").select("*").order("id", { ascending: true }));
        setStudents(data);
      } catch (e) {
        console.log(e);
      }
      setLoading(false);
    }
    load();
  }, [isAdmin, myCampus]);

  // ---------- classes: database se, aur sath sath update ----------
  async function loadClasses() {
    const { data, error } = await supabase.from("classes").select("*");
    if (error) console.log(error);
    else setClassRows((data || []) as any[]);
  }
  useEffect(() => {
    loadClasses();
    const onFocus = () => loadClasses(); // tab par wapas aane par
    window.addEventListener("focus", onFocus);
    const timer = setInterval(loadClasses, 30000); // har 30 second baad
    // Realtime: naya class add hote hi (agar Supabase mein classes table ke liye Realtime on ho)
    const ch = supabase
      .channel("classes-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "classes" }, () => loadClasses())
      .subscribe();
    return () => {
      window.removeEventListener("focus", onFocus);
      clearInterval(timer);
      supabase.removeChannel(ch);
    };
  }, []);

  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  async function loadExisting(d: string) {
    let data: any[] = [];
    try {
      data = await fetchAll(() => {
        let q = supabase.from("attendance").select("*").eq("person_type", "student").eq("date", d).order("id", { ascending: true });
        if (!isAdmin) q = q.ilike("campus", myCampus);
        return q;
      });
    } catch (e) {
      console.log(e);
    }
    const map = new Map<string, any>();
    data.forEach((r: any) => {
      if (isAdmin || norm(r.campus) === norm(myCampus)) {
        map.set(keyOf(r.person_name, r.roll_no, r.campus), r);
        if (r.student_id) map.set("id:" + r.student_id, r); // student ki id se bhi yaad rakho
      }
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

  // ---------- Class / Section options (classes table se, selected campus ke) ----------
  const hasCampusCol = classRows.some((r) => "campus" in r);
  const campusClassRows = classRows.filter((r) => !hasCampusCol || !campus || norm(r.campus) === norm(campus));

  const classOptions = (() => {
    const m = new Map<string, { key: string; label: string; cands: Set<string> }>();
    campusClassRows.forEach((r) => {
      const k = rowKey(r);
      if (!k) return;
      const cur = m.get(k) || { key: k, label: "", cands: new Set<string>() };
      rowCands(r).forEach((c) => cur.cands.add(c));
      if (!cur.label) cur.label = isNumKey(k) ? "Class " + k : classBase(r) || classGrade(r);
      m.set(k, cur);
    });
    return Array.from(m.values()).sort((a, b) => {
      const na = isNumKey(a.key);
      const nb = isNumKey(b.key);
      if (na && nb) return Number(a.key) - Number(b.key);
      if (na !== nb) return na ? 1 : -1; // P.G, Prep pehle, numbered baad mein
      return a.key.localeCompare(b.key);
    });
  })();
  const selectedOpt = classOptions.find((o) => o.key === cls);

  const sectionOptions = Array.from(
    new Set(
      campusClassRows
        .filter((r) => !cls || rowKey(r) === cls)
        .map((r) => val(r, ["section", "section_name"]))
        .filter(Boolean)
    )
  ).sort();

  // Campus badalne par agar chuni hui class us campus mein nahi, to reset
  useEffect(() => {
    if (cls && classOptions.length > 0 && !classOptions.some((o) => o.key === cls)) {
      setCls("");
      setSection("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campus, classRows]);

  const inClass = (s: any) => !selectedOpt || selectedOpt.cands.has(ckey(s.grade));
  const scoped = students.filter(
    (s) => (!campus || norm(s.campus) === norm(campus)) && (!cls || inClass(s)) && (!section || norm(s.section) === norm(section))
  );
  const savedRow = (s: any) => {
    const byId = existing.get("id:" + s.id);
    if (byId) return byId;
    const byName = existing.get(keyOf(s.name, rollOf(s), campusOf(s)));
    return byName && !byName.student_id ? byName : undefined; // purani rows (ID ke baghair)
  };

  const statusOf = (s: any) => marks[String(s.id)] ?? savedRow(s)?.status ?? "Present";
  const nowMs = now ? now.getTime() : Date.now();
  const isLocked = (s: any) => {
    if (!ownsCampus(campusOf(s))) return true; // doosre campus ka student: sirf view
    const ex = savedRow(s);
    return !!ex && isExpired(ex, nowMs);
  };
  const viewOnly = !!campus && !ownsCampus(campus);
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
      if (!ownsCampus(campusOf(s))) return false;
      const ex = savedRow(s);
      return !ex || !isExpired(ex, nowMsFresh);
    });
    if (editable.length === 0) {
      return alert(viewOnly ? "You can only mark attendance of your own campus." : "The 1-hour edit window has passed. This attendance is locked.");
    }
    setSaving(true);
    const toUpsert: any[] = [];
    const oldRowUpdates: PromiseLike<any>[] = [];
    editable.forEach((s) => {
      const status = statusOf(s);
      const ex = savedRow(s);
      if (ex && ex.status === status) return; // koi change nahi, chhor do
      if (ex && !ex.student_id) {
        // purani row (student_id ke baghair): usi ko update karo
        oldRowUpdates.push(supabase.from("attendance").update({ status }).eq("id", ex.id));
      } else {
        // nayi ya student_id wali row: upsert (row ho to update, na ho to naya)
        toUpsert.push({ person_type: "student", student_id: s.id, person_name: s.name, roll_no: rollOf(s), grade: s.grade, section: s.section, campus: s.campus ?? campus, date, status });
      }
    });
    const results = await Promise.all(oldRowUpdates);
    let insertError: any = null;
    for (let i = 0; i < toUpsert.length; i += 500) {
      const { error } = await supabase
        .from("attendance")
        .upsert(toUpsert.slice(i, i + 500), { onConflict: "student_id,date" });
      if (error) { insertError = error; break; }
    }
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
            <span className="flex items-center gap-1.5"><Calendar className="size-4" />{now ? formatDate(now, true) : ""}</span>
<span className="flex items-center gap-1.5"><Clock className="size-4" />{now ? formatTime(now) : ""}</span>
            <label className="relative flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-white shadow-sm">
              <Building2 className="size-4" />
              <select className="min-w-36 cursor-pointer appearance-none bg-transparent pr-6 text-xs font-semibold text-white outline-none" value={campus || ""} onChange={(e) => { setCampusSel(e.target.value); setPage(1); }}>
                <option value="" className="text-navy">All Campuses</option>
                {campusList.map((c) => <option key={c.name} value={c.name} className="text-navy">{c.name}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 size-4" />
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
            {classOptions.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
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
      {viewOnly && (
        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
          <Lock className="size-4" /> {campus} attendance is view-only. You can only mark attendance of your own campus ({myCampus || "-"}).
        </div>
      )}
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
          <h3 className="mr-auto text-xl font-bold text-navy">{selectedOpt ? selectedOpt.label : "All Classes"} attendance</h3>
          <div className={field + " flex w-96 items-center gap-2 print:hidden"}>
            <Search className="size-3.5 text-brand" />
            <input className="w-full bg-transparent outline-none" placeholder="Search students by name or registration no..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          </div>
          <button type="button" onClick={markAllPresent} disabled={allLocked} className={field + " flex items-center gap-2 py-2 font-semibold text-brand disabled:opacity-50 print:hidden"}>
            <Users className="size-4" /> Mark all present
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