"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, FileText, Users, Plus, X, MoreVertical } from "lucide-react";
import { supabase } from "@/components/supabaseClient";

const card = "rounded-xl bg-white shadow-sm";
const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500";

const typeOf = (t: string) => {
  const v = t.toLowerCase();
  return v.includes("final") ? "Final" : v.includes("mid") ? "Mid Term" : v.includes("month") ? "Monthly" : v.includes("week") ? "Weekly" : "Test";
};
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fmtDate = (s: string) => {
  const d = new Date(s);
  return isNaN(d.getTime()) ? "-" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
};
const classSort = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

export default function CreateExam() {
  const startYear = new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1;
  const currentSession = `${startYear} - ${startYear + 1}`;

  const [records, setRecords] = useState<any[]>([]);
  const [classList, setClassList] = useState<string[]>([]);
  const [titleOptions, setTitleOptions] = useState<string[]>([]);
  const [subjectOptions, setSubjectOptions] = useState<string[]>([]);
  const [sessionList, setSessionList] = useState<string[]>([currentSession]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [menuKey, setMenuKey] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [date, setDate] = useState("");
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("12:00");
  const [session, setSession] = useState(currentSession);
  const [picked, setPicked] = useState<string[]>([]);

  async function loadData() {
    setLoading(true);
    const [e, c, r, t] = await Promise.all([
      supabase.from("exams").select("*").order("exam_date", { ascending: true }),
      supabase.from("classes").select("*"),
      supabase.from("exam_results").select("exam_name,subject,session"),
      supabase.from("teachers").select("*"),
    ]);
    if (e.error) alert("Exams load nahi huay: " + e.error.message);
    else setRecords(e.data || []);
    if (c.error) alert("Classes load nahi huin: " + c.error.message);

    const val = (row: any, keys: string[]) => {
      for (const k of keys) if (row?.[k] !== undefined && row[k] !== null && String(row[k]).trim() !== "") return String(row[k]).trim();
      return "";
    };
    const classLabel = (row: any) => {
      const g = val(row, ["grade", "class_name", "class", "name", "title"]).replace(/^(grade|class)\s*/i, "").trim();
      return g ? g + val(row, ["section", "section_name"]) : "";
    };
    const uniq = (arr: string[]) => Array.from(new Set(arr.filter(Boolean)));

    setClassList(uniq((c.data || []).map(classLabel)).sort(classSort));
    setTitleOptions(uniq([...(e.data || []).map((x: any) => x.exam_title), ...(r.data || []).map((x: any) => x.exam_name)]).sort());
    setSubjectOptions(
      uniq([
        ...(e.data || []).map((x: any) => x.subject),
        ...(r.data || []).map((x: any) => x.subject),
        ...(t.data || []).flatMap((x: any) => val(x, ["subjects", "subject"]).split(",").map((v) => v.trim())),
      ]).sort()
    );
    setSessionList(uniq([currentSession, ...(e.data || []).map((x: any) => x.session), ...(r.data || []).map((x: any) => x.session)]).sort().reverse());
    setLoading(false);
  }
  useEffect(() => {
    loadData();
  }, []);

  const classOptions = classList;

  function addClass(v: string) {
    if (!v) return;
    if (v === "ALL") return setPicked([...classOptions]);
    setPicked((p) => (p.includes(v) ? p : [...p, v].sort(classSort)));
  }

  async function createExam() {
    if (!title.trim()) return alert("Exam title select karein.");
    if (!subject.trim()) return alert("Subject select karein.");
    if (!date) return alert("Exam date select karein.");
    if (!start || !end) return alert("Start aur end time dein.");
    if (end <= start) return alert("End time start time se baad ka hona chahiye.");
    if (picked.length === 0) return alert("Kam az kam ek class select karein.");

    const examTitle = title.trim();
    const examSubject = subject.trim();
    const fresh = picked.filter(
      (c) => !records.some((r) => r.class_name === c && r.exam_title === examTitle && r.subject === examSubject && r.session === session)
    );
    if (fresh.length === 0) return alert("Ye exam in classes ke liye pehle se maujood hai.");

    setBusy(true);
    const rows = fresh.map((c) => ({
      exam_title: examTitle,
      subject: examSubject,
      exam_date: date,
      start_time: start,
      end_time: end,
      session,
      class_name: c,
      exam_type: typeOf(examTitle),
    }));
    const { error } = await supabase.from("exams").insert(rows);
    setBusy(false);
    if (error) return alert("Save nahi hua: " + error.message);
    if (fresh.length < picked.length) alert(`${picked.length - fresh.length} class(es) pehle se maujood thin, baqi ke liye exam ban gaya.`);
    setSubject("");
    setPicked([]);
    loadData();
  }

  // group rows into class + exam records
  const groups = new Map<string, any[]>();
  records.forEach((r) => {
    const k = `${r.class_name}|${r.exam_title}|${r.session}`;
    groups.set(k, [...(groups.get(k) || []), r]);
  });
  const today = iso(new Date());
  const list = Array.from(groups.entries())
    .map(([key, rows]) => {
      const dates = rows.map((r) => String(r.exam_date)).sort();
      return {
        key,
        ids: rows.map((r) => r.id),
        cls: rows[0].class_name,
        title: rows[0].exam_title,
        first: dates[0],
        session: rows[0].session,
        type: rows[0].exam_type || typeOf(rows[0].exam_title),
        subjects: Array.from(new Set(rows.map((r) => String(r.subject)))).sort(),
        done: dates[dates.length - 1] < today,
      };
    })
    .sort((a, b) => (a.first < b.first ? 1 : a.first > b.first ? -1 : classSort(a.cls, b.cls)));

  async function deleteGroup(g: (typeof list)[number]) {
    setMenuKey(null);
    if (!confirm(`${g.cls} ka "${g.title}" delete karein? Is ke saare subjects hat jayenge.`)) return;
    const { error } = await supabase.from("exams").delete().in("id", g.ids);
    if (error) return alert("Delete nahi hua: " + error.message);
    loadData();
  }

  const label = "mb-1 block text-xs font-semibold text-navy";

  return (
    <main className="flex flex-col gap-3 p-4">
      <section>
        <Link href="/examinations" className="mb-2 flex w-fit items-center gap-2 text-sm text-brand hover:underline">
          <ArrowLeft className="size-4" /> Back to Examinations
        </Link>
        <div className="flex items-center gap-4">
          <span className="grid size-14 place-items-center rounded-xl bg-brand text-white"><FileText className="size-7" /></span>
          <div>
            <h1 className="text-3xl font-bold text-navy">Create New Exam</h1>
            <p className="text-sm text-brand">Create a new exam and assign it to classes.</p>
          </div>
        </div>
      </section>

      {/* Exam details */}
      <section className={card + " p-5"}>
        <h3 className="mb-4 flex items-center gap-2 text-lg font-bold text-navy"><FileText className="size-5 text-brand" /> Exam Details</h3>
        <div className="grid grid-cols-6 gap-4">
          <div>
            <label className={label}>Exam Title <span className="text-red-500">*</span></label>
            <input className={field} list="exam-titles" placeholder="Select or type exam title" value={title} onChange={(e) => setTitle(e.target.value)} />
            <datalist id="exam-titles">{titleOptions.map((t) => <option key={t} value={t} />)}</datalist>
          </div>
          <div>
            <label className={label}>Select Subject <span className="text-red-500">*</span></label>
            <input className={field} list="exam-subjects" placeholder="Select or type subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
            <datalist id="exam-subjects">{subjectOptions.map((s) => <option key={s} value={s} />)}</datalist>
          </div>
          <div>
            <label className={label}>Exam Date <span className="text-red-500">*</span></label>
            <input type="date" className={field} value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <label className={label}>Start Time <span className="text-red-500">*</span></label>
            <input type="time" className={field} value={start} onChange={(e) => setStart(e.target.value)} />
          </div>
          <div>
            <label className={label}>End Time <span className="text-red-500">*</span></label>
            <input type="time" className={field} value={end} onChange={(e) => setEnd(e.target.value)} />
          </div>
          <div>
            <label className={label}>Academic Session <span className="text-red-500">*</span></label>
            <select className={field} value={session} onChange={(e) => setSession(e.target.value)}>
              {sessionList.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </div>
      </section>

      {/* Select classes */}
      <section className={card + " p-5"}>
        <h3 className="mb-4 flex items-center gap-2 text-lg font-bold text-navy"><Users className="size-5 text-brand" /> Select Classes</h3>
        <div className="grid grid-cols-[1fr_1.3fr_auto] items-end gap-4">
          <div>
            <label className={label}>All Classes</label>
            <select className={field} value="" onChange={(e) => addClass(e.target.value)}>
              <option value="">Select class to add</option>
              <option value="ALL">Select All Classes</option>
              {classOptions.filter((c) => !picked.includes(c)).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            {!loading && classOptions.length === 0 && <p className="mt-1 text-[0.65rem] text-red-500">Supabase mein koi class nahi mili.</p>}
          </div>
          <div>
            <label className={label}>Selected Classes ({picked.length})</label>
            <div className="flex min-h-11 flex-wrap items-center gap-2 rounded-lg border border-slate-300 bg-sky-50 px-3 py-2">
              {picked.length === 0 && <span className="text-xs text-muted">No classes selected</span>}
              {picked.map((c) => (
                <span key={c} className="flex items-center gap-1 rounded-full bg-sky-100 px-3 py-1 text-xs font-medium text-brand">
                  {c}
                  <button type="button" onClick={() => setPicked(picked.filter((x) => x !== c))} aria-label={"Remove " + c}><X className="size-3" /></button>
                </span>
              ))}
              {picked.length > 0 && <button type="button" onClick={() => setPicked([])} className="ml-auto text-xs text-brand">Clear All</button>}
            </div>
          </div>
          <button type="button" onClick={createExam} disabled={busy} className="flex items-center gap-2 rounded-lg bg-brand px-6 py-3 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60">
            <Plus className="size-4" /> {busy ? "Saving..." : "Create Exam"}
          </button>
        </div>
      </section>

      {/* Exam records */}
      <section className={card + " p-5"}>
        <h3 className="mb-4 flex items-center gap-2 text-lg font-bold text-navy"><FileText className="size-5 text-brand" /> Exam Records</h3>
        <table className="w-full text-left text-sm">
          <thead className="bg-blue-50">
            <tr>{["Class", "Exam", "Exam Date", "Academic Year", "Exam Type", "Subjects", "Result Status", ""].map((h) => <th key={h} className="p-3 font-semibold text-navy">{h}</th>)}</tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={8} className="p-4 text-center text-muted">Loading...</td></tr>}
            {!loading && list.length === 0 && <tr><td colSpan={8} className="p-4 text-center text-muted">Abhi koi exam nahi bana.</td></tr>}
            {list.map((g) => (
              <tr key={g.key} className="border-b border-slate-100">
                <td className="p-3 font-semibold text-navy">{g.cls}</td>
                <td className="p-3 text-brand">{g.title}</td>
                <td className="p-3 text-brand">{fmtDate(g.first)}</td>
                <td className="p-3 text-brand">{g.session}</td>
                <td className="p-3 text-brand">{g.type}</td>
              <td className="p-3 text-navy">{g.subjects.join(", ")}</td>
                <td className="p-3">
                  <span className={"rounded-full px-3 py-1 text-xs " + (g.done ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700")}>{g.done ? "Completed" : "Upcoming"}</span>
                </td>
                <td className="relative p-3">
                  <button type="button" onClick={() => setMenuKey(menuKey === g.key ? null : g.key)} aria-label="More"><MoreVertical className="size-4 text-navy" /></button>
                  {menuKey === g.key && (
                    <>
                      <div className="fixed inset-0 z-10" onClick={() => setMenuKey(null)} />
                      <div className="absolute right-3 top-9 z-20 w-36 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                        <button type="button" onClick={() => deleteGroup(g)} className="block w-full px-3 py-1.5 text-left text-xs text-red-500 hover:bg-red-50">Delete exam</button>
                      </div>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}