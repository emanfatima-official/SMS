"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, FileText, Pencil, Search, Save, RefreshCw, CheckCircle2, X } from "lucide-react";
import { campuses } from "@/components/campusData";
import { supabase } from "@/components/supabaseClient";

const card = "rounded-xl bg-white shadow-sm";
const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500";
const campusList = campuses.filter((c) => c.name !== "All Campuses");
const PASS_PERCENT = 33;     // pass hone ke liye kam az kam fisad
  const PASS_LABEL = "Passed";
  const FAIL_LABEL = "Failed"; // "Fail" ya "Failed"

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();
const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const val = (row: any, keys: string[]) => {
  for (const k of keys) if (row?.[k] !== undefined && row[k] !== null && String(row[k]).trim() !== "") return String(row[k]).trim();
  return "";
};
const nameOf = (s: any) => val(s, ["name", "full_name", "student_name"]);
const rollOf = (s: any) => val(s, ["roll_no", "roll_number"]);
const regOf = (s: any) => val(s, ["registration_no", "reg_no", "registration_number", "admission_no", "admission_number", "reg_number"]);
const gradeOf = (s: any) => val(s, ["grade", "class", "class_name"]);
const secOf = (s: any) => val(s, ["section", "section_name"]);

// Class ki pehchan: "Grade 2" -> "2", "P.G" -> "pg", "Prep" -> "prep"
const ckey = (v: unknown) => {
  const t = norm(v).replace(/^(grade|class)\s*/, "").replace(/[^a-z0-9]/g, "");
  return /^\d+(st|nd|rd|th)?$/.test(t) ? t.replace(/\D/g, "") : t;
};
const isNumKey = (k: string) => /^\d+$/.test(k);
const gradeLabel = (s: any) => (isNumKey(ckey(gradeOf(s))) ? `Grade ${ckey(gradeOf(s))}` : gradeOf(s));

// Har student ki apni id se key, taake ek jaise naam wale students ke marks mix na hon
const mkey = (s: any, subject: string) => `${s.id}#${subject}`;
const fmtDate = (d: string) => {
  const x = new Date(d);
  return isNaN(x.getTime()) ? d : x.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
};

export default function MarksEntry() {
  const startYear = new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1;
  const currentSession = `${startYear} - ${startYear + 1}`;

  const [exams, setExams] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [classRows, setClassRows] = useState<any[]>([]);
  const [subjectRows, setSubjectRows] = useState<any[]>([]);
  const [saved, setSaved] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [session, setSession] = useState(currentSession);
  const [campus, setCampus] = useState("");
  const [cls, setCls] = useState("");
  const [section, setSection] = useState("");
  const [search, setSearch] = useState("");
  const [showSug, setShowSug] = useState(false);
  const [marks, setMarks] = useState<Record<string, string>>({});
  const [totals, setTotals] = useState<Record<string, string>>({});

  useEffect(() => {
    (async () => {
      const [e, s, c, sb] = await Promise.all([
        supabase.from("exams").select("*"),
        supabase.from("students").select("*"),
        supabase.from("classes").select("*"),
        supabase.from("subjects").select("*"),
      ]);
      if (e.error) alert("Exams load nahi huay: " + e.error.message);
      if (s.error) alert("Students load nahi huay: " + s.error.message);
      setExams(e.data || []);
      setStudents(s.data || []);
      setClassRows(c.data || []);
      setSubjectRows(sb.data || []);
      setLoading(false);
    })();
  }, []);

  async function fetchSaved() {
    if (!title) return setSaved([]);
    const { data, error } = await supabase.from("exam_results").select("*").eq("exam_name", title).eq("session", session);
    if (error) alert("Marks load nahi huay: " + error.message);
    setSaved(data || []);
  }
  useEffect(() => {
    fetchSaved();
  }, [title, session]);

  function applySaved(rows: any[]) {
    const m: Record<string, string> = {};
    const t: Record<string, string> = {};
    rows.forEach((r) => {
      const k = `${r.student_id}#${r.subject}`;
      if (!r.is_absent) m[k] = String(r.marks_obtained ?? "");
      if (r.total_marks && !t[r.subject]) t[r.subject] = String(r.total_marks);
    });
    setMarks(m);
    setTotals(t);
  }
  useEffect(() => {
    applySaved(saved);
  }, [saved]);

  // ---------- options (sab Supabase se) ----------
  const sessionOptions = Array.from(new Set([currentSession, ...exams.map((e) => String(e.session ?? "")).filter(Boolean)])).sort().reverse();
  const titleOptions = Array.from(new Set(exams.filter((e) => e.session === session).map((e) => String(e.exam_title ?? "")).filter(Boolean))).sort();
  const dateOptions = Array.from(new Set(exams.filter((e) => e.session === session && e.exam_title === title).map((e) => String(e.exam_date ?? "")).filter(Boolean))).sort();

  const classLabels = new Map<string, string>();
  [...classRows.map((r) => val(r, ["grade", "class_name", "class", "name", "title"])), ...students.map((s) => gradeOf(s))].forEach((raw) => {
    const k = ckey(raw);
    if (k && !classLabels.has(k)) classLabels.set(k, isNumKey(k) ? `Class ${k}` : raw);
  });
  const classOptions = Array.from(classLabels.keys()).sort((a, b) => {
    const na = isNumKey(a);
    const nb = isNumKey(b);
    if (na && nb) return Number(a) - Number(b);
    if (na !== nb) return na ? 1 : -1; // P.G, Prep pehle, numbered baad mein
    return a.localeCompare(b);
  });
  const clsLabel = (k: string) => classLabels.get(k) ?? k;

  const secFromClasses = classRows
    .filter((r) => !cls || ckey(val(r, ["grade", "class_name", "class", "name", "title"])) === cls)
    .map((r) => val(r, ["section", "section_name"]))
    .filter(Boolean);
  const secFromStudents = students.filter((s) => !cls || ckey(gradeOf(s)) === cls).map((s) => secOf(s)).filter(Boolean);
  const sectionOptions = Array.from(new Set(secFromClasses.length ? secFromClasses : secFromStudents)).sort();

  // ---------- is exam + class ke subjects ----------
  const examMatchesClass = (e: any) => {
    const raw = String(e.class_name ?? "");
    if (isNumKey(cls)) {
      return digits(raw) === cls && (!section || norm(raw.replace(/^\d+/, "")) === norm(section));
    }
    const k = ckey(raw);
    if (!k.startsWith(cls)) return false;
    const rest = k.slice(cls.length);
    return !section || rest === "" || rest === ckey(section);
  };

  const subjects =
    !title || !cls
      ? []
      : Array.from(
          new Set(
            exams
              .filter((e) => e.session === session && e.exam_title === title && (!date || String(e.exam_date) === date) && examMatchesClass(e))
              .map((e) => String(e.subject))
          )
        ).sort();

  const classStudents = students.filter(
    (s) => (!campus || norm(s.campus) === norm(campus)) && ckey(gradeOf(s)) === cls && (!section || norm(secOf(s)) === norm(section))
  );
  const q = norm(search);
  const list = classStudents.filter((s) => !q || [nameOf(s), rollOf(s), regOf(s)].some((v) => norm(v).includes(q)));
  const suggestions = q
    ? students
        .filter((s) => (!campus || norm(s.campus) === norm(campus)) && [nameOf(s), rollOf(s), regOf(s)].some((v) => norm(v).includes(q)))
        .slice(0, 8)
    : [];

  function pickStudent(s: any) {
    const g = ckey(gradeOf(s));
    if (!g) return alert("Is student ki class set nahi hai.");
    setCls(g);
    setSection(secOf(s));
    setCampus("");
    setSearch(nameOf(s));
    setShowSug(false);
  }
  const rowTotal = (s: any) => subjects.reduce((sum, sub) => sum + (Number(marks[mkey(s, sub)]) || 0), 0);

  function setMark(s: any, sub: string, v: string) {
    setMarks((m) => ({ ...m, [mkey(s, sub)]: v }));
  }

  function flash(msg: string) {
    setNotice(msg);
    setTimeout(() => setNotice(""), 4000);
  }

  // Subject ki id: pehle exam ki row se, warna subjects table se (naam match kar ke). Na mile to null.
  function subjectId(sub: string) {
    const ex = exams.find((e) => e.session === session && e.exam_title === title && String(e.subject) === sub && examMatchesClass(e));
    if (ex?.subject_id) return ex.subject_id;
    const row = subjectRows.find((r) => norm(val(r, ["name", "subject_name", "title", "subject"])) === norm(sub));
    return row?.id ?? null;
  }

  async function save() {
    if (!title) return alert("Exam title select karein.");
    if (!cls) return alert("Class select karein.");
    if (subjects.length === 0) return alert("Is class ke is exam mein koi subject nahi. Pehle Create Exam se subject add karein.");

    const rows: any[] = [];
    const ids: Record<string, any[]> = {};
    for (const sub of subjects) {
      const total = Number(totals[sub]);
      for (const s of classStudents) {
        const v = marks[mkey(s, sub)];
        if (v === undefined || v === "") continue;
        const got = Number(v);
        if (!total || total <= 0) return alert(`${sub} ka total marks likhein.`);
        if (isNaN(got) || got < 0 || got > total) return alert(`${nameOf(s)} ke ${sub} ke marks 0 se ${total} ke darmiyan hone chahiye.`);
        rows.push({
          exam_name: title,
          session,
          campus: String(s.campus ?? ""),
          grade: gradeLabel(s),
          section: secOf(s),
          roll_no: rollOf(s),
          student_id: s.id,
          student_name: nameOf(s),
          subject: sub,
          subject_id: subjectId(sub),
          marks_obtained: got,
          total_marks: total,
          is_absent: false,
          status: (got / total) * 100 >= PASS_PERCENT ? PASS_LABEL : FAIL_LABEL,
        });
        (ids[sub] ||= []).push(s.id);
      }
    }
    if (rows.length === 0) return alert("Koi marks darj nahi kiye gaye.");

    setBusy(true);
    // Purane marks (usi exam, subject aur students ke) hata do, phir naye daalo
    for (const sub of Object.keys(ids)) {
      const del = await supabase
        .from("exam_results")
        .delete()
        .eq("exam_name", title)
        .eq("session", session)
        .eq("subject", sub)
        .in("student_id", ids[sub]);
      if (del.error) {
        setBusy(false);
        return alert("Save nahi hua: " + del.error.message);
      }
    }
    const { error } = await supabase.from("exam_results").insert(rows);
    setBusy(false);
    if (error) return alert("Save nahi hua: " + error.message);
    flash("Marks saved successfully.");
    fetchSaved();
  }

  const label = "mb-1 block text-xs font-semibold text-navy";
  const showTable = title && cls;

  return (
    <main className="flex flex-col gap-3 p-4">
      <section className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-4">
          <span className="grid size-14 place-items-center rounded-xl bg-brand text-white"><FileText className="size-7" /></span>
          <div>
            <h1 className="text-3xl font-bold text-navy">Marks Entry</h1>
            <p className="text-sm text-brand">Enter and manage student marks for the selected examination.</p>
          </div>
        </div>
        <Link href="/examinations" className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-medium text-navy hover:bg-slate-50">
          <ArrowLeft className="size-4" /> Back to Examination
        </Link>
      </section>

      {/* Filters */}
      <section className={card + " grid grid-cols-3 gap-4 p-5"}>
        <div>
          <label className={label}>Exam Title <span className="text-red-500">*</span></label>
          <select className={field} value={title} onChange={(e) => { setTitle(e.target.value); setDate(""); }}>
            <option value="">Select Exam Title</option>
            {titleOptions.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <label className={label}>Exam Date</label>
          <select className={field} value={date} onChange={(e) => setDate(e.target.value)}>
            <option value="">All Dates</option>
            {dateOptions.map((d) => <option key={d} value={d}>{fmtDate(d)}</option>)}
          </select>
        </div>
        <div>
          <label className={label}>Academic Year <span className="text-red-500">*</span></label>
          <select className={field} value={session} onChange={(e) => { setSession(e.target.value); setTitle(""); setDate(""); }}>
            {sessionOptions.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <label className={label}>Campus</label>
          <select className={field} value={campus} onChange={(e) => setCampus(e.target.value)}>
            <option value="">All Campuses</option>
            {campusList.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label className={label}>Class</label>
          <select className={field} value={cls} onChange={(e) => { setCls(e.target.value); setSection(""); }}>
            <option value="">Select Class</option>
            {classOptions.map((c) => <option key={c} value={c}>{clsLabel(c)}</option>)}
          </select>
        </div>
        <div>
          <label className={label}>Section</label>
          <select className={field} value={section} onChange={(e) => setSection(e.target.value)}>
            <option value="">All Sections</option>
            {sectionOptions.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </section>

      {/* Enter marks */}
      <section className={card + " p-5"}>
        <div className="mb-4 flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-brand text-white"><Pencil className="size-5" /></span>
          <div>
            <h3 className="text-xl font-bold text-navy">Enter Marks</h3>
            {showTable && (
              <p className="mt-1 w-fit rounded-md bg-sky-50 px-3 py-1 text-xs text-brand">
                {title} &bull; {clsLabel(cls)}{section ? ` \u2022 Section ${section}` : ""} &bull; {session}
              </p>
            )}
          </div>
        </div>

        <div className="relative mb-4">
          <div className="relative z-20 flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2.5">
            <Search className="size-4 text-brand" />
            <input
              className="w-full bg-transparent text-sm outline-none"
              placeholder="Search student by name, roll number or registration number..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setShowSug(true); }}
              onFocus={() => setShowSug(true)}
            />
            {search && (
              <button type="button" onClick={() => { setSearch(""); setShowSug(false); }} aria-label="Clear search">
                <X className="size-4 text-muted" />
              </button>
            )}
          </div>
          {showSug && q && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setShowSug(false)} />
              <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                {suggestions.length === 0 && <p className="px-3 py-2 text-xs text-muted">Koi student nahi mila.</p>}
                {suggestions.map((s) => (
                  <button key={String(s.id)} type="button" onClick={() => pickStudent(s)} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs hover:bg-blue-50">
                    <span className="font-medium text-navy">{nameOf(s)}</span>
                    <span className="text-muted">{gradeOf(s) || "-"} {secOf(s)}{regOf(s) ? " \u2022 " + regOf(s) : ""}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {loading && <p className="p-6 text-center text-sm text-muted">Loading...</p>}
        {!loading && titleOptions.length === 0 && <p className="p-6 text-center text-sm text-muted">Is session mein koi exam nahi bana. Pehle Create Exam se exam banayein.</p>}
        {!loading && titleOptions.length > 0 && !showTable && <p className="p-6 text-center text-sm text-muted">Exam title aur class select karein.</p>}
        {!loading && showTable && subjects.length === 0 && <p className="p-6 text-center text-sm text-muted">Is class ke liye is exam mein koi subject nahi mila. Create Exam se subject add karein.</p>}

        {showTable && subjects.length > 0 && (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-blue-50">
                <tr>
                  {["Roll No.", "Registration No.", "Student"].map((h) => <th key={h} className="p-3 font-semibold text-navy">{h}</th>)}
                  {subjects.map((s) => <th key={s} className="p-3 font-semibold text-navy">{s}</th>)}
                  <th className="p-3 font-semibold text-navy">Total Marks</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-t border-slate-200 bg-sky-50/50">
                  <td colSpan={3} className="p-3 font-semibold text-navy">Total Marks (Out of)</td>
                  {subjects.map((sub) => (
                    <td key={sub} className="p-2">
                      <input type="number" min="1" placeholder="Enter total" className="w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none focus:border-blue-500" value={totals[sub] ?? ""} onChange={(e) => setTotals((t) => ({ ...t, [sub]: e.target.value }))} />
                    </td>
                  ))}
                  <td />
                </tr>
                {list.length === 0 && <tr><td colSpan={subjects.length + 4} className="p-6 text-center text-muted">Koi student nahi mila.</td></tr>}
                {list.map((s, i) => (
                  <tr key={String(s.id ?? i)} className="border-t border-slate-100">
                    <td className="p-3 text-navy">{rollOf(s) || "-"}</td>
                    <td className="p-3 text-navy">{regOf(s) || "-"}</td>
                    <td className="p-3 text-navy">{nameOf(s) || "-"}</td>
                    {subjects.map((sub) => (
                      <td key={sub} className="p-2">
                        <input type="number" min="0" className="w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none focus:border-blue-500" value={marks[mkey(s, sub)] ?? ""} onChange={(e) => setMark(s, sub, e.target.value)} />
                      </td>
                    ))}
                    <td className="p-3 font-semibold text-navy">{rowTotal(s)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-4 flex items-center justify-between">
          <div>
            {notice && (
              <div className="flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-700">
                <CheckCircle2 className="size-4" /> {notice}
                <button type="button" onClick={() => setNotice("")} aria-label="Close"><X className="size-3.5" /></button>
              </div>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => applySaved(saved)} className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-xs font-semibold text-brand hover:bg-slate-50">
              <RefreshCw className="size-4" /> Cancel Changes
            </button>
            <button type="button" onClick={save} disabled={busy} className="flex items-center gap-2 rounded-lg bg-brand px-6 py-2.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60">
              <Save className="size-4" /> {busy ? "Saving..." : "Save Marks"}
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}