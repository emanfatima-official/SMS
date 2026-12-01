"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, Building2, ChevronDown, FileText, Lock, Users, Plus, X, MoreVertical } from "lucide-react";
import { supabase } from "@/components/supabaseClient";
import { campuses } from "@/components/campusData";
import { useProfile } from "@/components/profileContext";


const card = "rounded-xl bg-white shadow-sm";
const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500";
const campusList = campuses.filter((c) => c.name !== "All Campuses");
const sameText = (a: unknown, b: unknown) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

const typeOf = (t: string) => {
  const v = t.toLowerCase();
  return v.includes("final") ? "Final" : v.includes("mid") ? "Mid Term" : v.includes("month") ? "Monthly" : v.includes("week") ? "Weekly" : "Test";
};
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fmtDate = (s: string) => {
  const d = new Date(s);
  return isNaN(d.getTime()) ? "-" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
};
// P.G, Nursery, Prep first, then the numbered classes
const classRank = (v: string) => {
  const t = v.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  if (/^\d/.test(t)) return 9;
  if (t.startsWith("pg") || t.startsWith("playgroup")) return 0;
  if (t.startsWith("nursery") || t.startsWith("nur")) return 1;
  if (t.startsWith("prep") || t.startsWith("kg") || t.startsWith("kindergarten")) return 2;
  return 3;
};
const classSort = (a: string, b: string) => classRank(a) - classRank(b) || a.localeCompare(b, undefined, { numeric: true });
function cval(row: any, keys: string[]) {
  for (const k of keys) if (row?.[k] !== undefined && row[k] !== null && String(row[k]).trim() !== "") return String(row[k]).trim();
  return "";
}
const classLabel = (row: any) => {
  const g = cval(row, ["grade", "class_name", "class", "name", "title"]).replace(/^(grade|class)\s*/i, "").trim();
  return g ? g + cval(row, ["section", "section_name"]) : "";
};
// students rows mein "name" student ka naam hota hai, is liye yahan sirf grade/class ke columns dekhte hain
const studentClassLabel = (s: any) => {
  const g = cval(s, ["grade", "class_name", "class"]).replace(/^(grade|class)\s*/i, "").trim();
  return g ? g + cval(s, ["section", "section_name"]) : "";
};

export default function CreateExam() {
  
  const startYear = new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1;
  const currentSession = `${startYear} - ${startYear + 1}`;
    const { isAdmin, campus: myCampus, ownsCampus } = useProfile();
  const [campusSel, setCampusSel] = useState<string | null>(null);
  const campus = campusSel ?? myCampus; // shuru mein apna campus
  const canCreate = !!campus && ownsCampus(campus);

  const [records, setRecords] = useState<any[]>([]);
const [classRows, setClassRows] = useState<any[]>([]);
  const [studentRows, setStudentRows] = useState<any[]>([]);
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
    const [fClass, setFClass] = useState("");
  const [fSubject, setFSubject] = useState("");
  const [fExam, setFExam] = useState("");

  async function loadData() {
    setLoading(true);
        // students ki grade/section/campus (1000 rows ki hadd se bachne ke liye pages mein)
    const stu: any[] = [];
    for (let i = 0; i < 30; i++) {
      const { data, error } = await supabase
        .from("students")
        .select("campus,grade,section")
        .order("id", { ascending: true })
        .range(i * 1000, i * 1000 + 999);
      if (error) {
        console.log(error);
        break;
      }
      stu.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    setStudentRows(stu);
    const [e, c, r, t] = await Promise.all([
      supabase.from("exams").select("*").order("exam_date", { ascending: true }),
      supabase.from("classes").select("*"),
      supabase.from("exam_results").select("exam_name,subject,session"),
      supabase.from("teachers").select("*"),
    ]);
       if (e.error) alert("Could not load exams: " + e.error.message);
    else setRecords(e.data || []);
       if (c.error) alert("Could not load classes: " + c.error.message);

    const val = (row: any, keys: string[]) => {
      for (const k of keys) if (row?.[k] !== undefined && row[k] !== null && String(row[k]).trim() !== "") return String(row[k]).trim();
      return "";
    };
    
    const uniq = (arr: string[]) => Array.from(new Set(arr.filter(Boolean)));

    setClassRows(c.data || []);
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
    // reload the classes and the students' classes, so a newly added class appears without a manual refresh
  async function refreshClasses() {
    const c = await supabase.from("classes").select("*");
    if (!c.error) setClassRows(c.data || []);
    const stu: any[] = [];
    for (let i = 0; i < 30; i++) {
      const { data, error } = await supabase
        .from("students")
        .select("campus,grade,section")
        .order("id", { ascending: true })
        .range(i * 1000, i * 1000 + 999);
      if (error) break;
      stu.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    setStudentRows(stu);
  }
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshClasses();
    };
    window.addEventListener("focus", refreshClasses);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", refreshClasses);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  useEffect(() => {
    loadData();
  }, []);

  const classOptions = Array.from(
    new Set(
      [
        ...classRows.filter((x) => !campus || sameText(x.campus, campus)).map(classLabel),
        ...studentRows.filter((s) => !campus || sameText(s.campus, campus)).map(studentClassLabel),
      ].filter(Boolean)
    )
  ).sort(classSort);

  function addClass(v: string) {
    if (!v) return;
    if (v === "ALL") return setPicked([...classOptions]);
    setPicked((p) => (p.includes(v) ? p : [...p, v].sort(classSort)));
  }

  async function createExam() {
    if (!campus) return alert("Please select a campus first. An exam cannot be created for All Campuses.");
    if (!ownsCampus(campus)) return alert("You can only create exams for your own campus.");
    if (!title.trim()) return alert("Please select an exam title.");
    if (!subject.trim()) return alert("Please select a subject.");
    if (!date) return alert("Please select an exam date.");
    if (!start || !end) return alert("Please enter a start and an end time.");
    if (end <= start) return alert("The end time must be later than the start time.");
    if (picked.length === 0) return alert("Please select at least one class.");

    const examTitle = title.trim();
    const examSubject = subject.trim();
    const fresh = picked.filter(
      (c) => !records.some((r) => r.class_name === c && r.exam_title === examTitle && r.subject === examSubject && r.session === session && sameText(r.campus, campus))
    );
    if (fresh.length === 0) return alert("This exam already exists for the selected classes.");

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
      campus: isAdmin ? null : myCampus || null,
    }));
    const { error } = await supabase.from("exams").insert(rows);
    setBusy(false);
    if (error) return alert("Could not save: " + error.message);
    if (fresh.length < picked.length) alert(`${picked.length - fresh.length} class(es) already had this exam. The exam was created for the rest.`);
    setSubject("");
    setPicked([]);
    loadData();
  }

  // group rows into class + exam records
  const campusRecords = records.filter((r) => !campus || !r.campus || sameText(r.campus, campus));
  const filterClassOptions = Array.from(new Set(campusRecords.map((r) => String(r.class_name)).filter(Boolean))).sort(classSort);
  const filterSubjectOptions = Array.from(new Set(campusRecords.map((r) => String(r.subject)).filter(Boolean))).sort();
  const filterExamOptions = Array.from(new Set(campusRecords.map((r) => String(r.exam_title)).filter(Boolean))).sort();

  const groups = new Map<string, any[]>();
  campusRecords
    .filter((r) => (!fClass || r.class_name === fClass) && (!fSubject || r.subject === fSubject) && (!fExam || r.exam_title === fExam))
    .forEach((r) => {
      const k = `${r.campus || ""}|${r.class_name}|${r.exam_title}|${r.session}`;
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
        campus: rows[0].campus || "",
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
               if (!ownsCampus(g.campus)) return alert("You can only delete exams of your own campus.");
    if (!confirm(`Delete the "${g.title}" exam of ${g.cls}? All its subjects will be removed.`)) return;
    const { error } = await supabase.from("exams").delete().in("id", g.ids);
    if (error) return alert("Could not delete: " + error.message);
    loadData();
  }

  const label = "mb-1 block text-xs font-semibold text-navy";

  return (
    <main className="flex flex-col gap-3 p-4">
      <section>
        <Link href="/examinations" className="mb-2 flex w-fit items-center gap-2 text-sm text-brand hover:underline">
          <ArrowLeft className="size-4" /> Back to Examinations
        </Link>
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="grid size-14 place-items-center rounded-xl bg-brand text-white"><FileText className="size-7" /></span>
            <div>
              <h1 className="text-3xl font-bold text-navy">Create New Exam</h1>
              <p className="text-sm text-brand">Create a new exam and assign it to classes.</p>
            </div>
          </div>

          {/* Campus (right side) */}
          <label className="relative flex w-fit items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-white shadow-sm">
            <Building2 className="size-4" />
            <select
              className="min-w-40 cursor-pointer appearance-none bg-transparent pr-6 text-sm font-semibold text-white outline-none"
              value={campus}
              onChange={(e) => { setCampusSel(e.target.value); setPicked([]); }}
            >
              <option value="" className="text-navy">All Campuses</option>
              {campusList.map((c) => <option key={c.name} value={c.name} className="text-navy">{c.name}</option>)}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 size-4" />
          </label>
        </div>
      </section>

      {!canCreate && (
        <p className="flex items-center gap-2 rounded-lg bg-amber-50 px-4 py-2 text-xs text-amber-700">
          <Lock className="size-4 shrink-0" />
          {campus ? `${campus} data is view-only.` : "Showing data of all campuses."}{" "}
          To create a new exam, {isAdmin ? "select a campus." : `select your own campus (${myCampus || "-"}).`}
        </p>
      )}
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
            {!loading && classOptions.length === 0 && <p className="mt-1 text-[0.65rem] text-red-500">No classes found in the database.</p>}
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
          <button type="button" onClick={createExam} disabled={busy || !canCreate} className="flex items-center gap-2 rounded-lg bg-brand px-6 py-3 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60">
            <Plus className="size-4" /> {busy ? "Saving..." : "Create Exam"}
          </button>
        </div>
      </section>

      {/* Exam records */}
      <section className={card + " p-5"}>
        <h3 className="mb-4 flex items-center gap-2 text-lg font-bold text-navy"><FileText className="size-5 text-brand" /> Exam Records</h3>
                <div className="mb-4 grid grid-cols-3 gap-4">
          <div>
            <label className={label}>Class</label>
            <select className={field} value={fClass} onChange={(e) => setFClass(e.target.value)}>
              <option value="">All Classes</option>
              {filterClassOptions.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className={label}>Subject</label>
            <select className={field} value={fSubject} onChange={(e) => setFSubject(e.target.value)}>
              <option value="">All Subjects</option>
              {filterSubjectOptions.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className={label}>Exam</label>
            <select className={field} value={fExam} onChange={(e) => setFExam(e.target.value)}>
              <option value="">All Exams</option>
              {filterExamOptions.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
        </div>
        <table className="w-full text-left text-sm">
          <thead className="bg-blue-50">
            <tr>{["Class", "Exam", "Exam Date", "Academic Year", "Exam Type", "Subjects", "Result Status", ""].map((h) => <th key={h} className="p-3 font-semibold text-navy">{h}</th>)}</tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={8} className="p-4 text-center text-muted">Loading...</td></tr>}
            {!loading && list.length === 0 && <tr><td colSpan={8} className="p-4 text-center text-muted">No exams have been created yet.</td></tr>}
            {list.map((g) => (
              <tr key={g.key} className="border-b border-slate-100">
                  <td className="p-3 font-semibold text-navy">
    {g.cls}
    {!campus && g.campus && <small className="block text-[0.65rem] font-normal text-muted">{g.campus}</small>}
  </td>
                <td className="p-3 text-brand">{g.title}</td>
                <td className="p-3 text-brand">{fmtDate(g.first)}</td>
                <td className="p-3 text-brand">{g.session}</td>
                <td className="p-3 text-brand">{g.type}</td>
              <td className="p-3 text-navy">{g.subjects.join(", ")}</td>
                <td className="p-3">
                  <span className={"rounded-full px-3 py-1 text-xs " + (g.done ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700")}>{g.done ? "Completed" : "Upcoming"}</span>
                </td>
                <td className="relative p-3">
                  {ownsCampus(g.campus) ? (
    <button type="button" onClick={() => setMenuKey(menuKey === g.key ? null : g.key)} aria-label="More"><MoreVertical className="size-4 text-navy" /></button>
  ) : (
       <span title="View only (exam of another campus)"><Lock className="size-3.5 text-slate-300" /></span>
  )}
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