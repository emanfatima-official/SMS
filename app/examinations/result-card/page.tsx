"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import Link from "next/link";
import { Search, FileText, ListChecks, Download, Printer, Info, ArrowLeft } from "lucide-react";
import { campuses } from "@/components/campusData";
import { supabase } from "@/components/supabaseClient";
import html2canvas from "html2canvas-pro";
import { jsPDF } from "jspdf";


const TABLE = "exam_results";
const card = "rounded-xl bg-white shadow-sm";
const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500";
const campusList = campuses.filter((c) => c.name !== "All Campuses");

const K = {
  sid: ["student_id"],
  name: ["student_name", "name", "full_name"],
  cls: ["class", "class_name", "grade"],
  section: ["section", "section_name"],
  subject: ["subject", "subject_name"],
  exam: ["exam_type", "exam_name", "exam", "term"],
  total: ["total_marks", "max_marks", "total"],
  obtained: ["obtained_marks", "marks_obtained", "marks", "obtained"],
  father: ["father_name", "father"],
  admission: ["admission_no", "registration_no", "reg_no", "admission_number"],
  dob: ["date_of_birth", "dob"],
  roll: ["roll_no", "roll_number"],
};

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();
const num = (v: unknown) => Number(v) || 0;
function get(row: any, keys: string[]) {
  if (!row) return "";
  for (const k of keys) {
    if (row[k] !== undefined && row[k] !== null && String(row[k]).trim() !== "") return row[k];
  }
  return "";
}
const className = (v: unknown) => {
  const s = String(v ?? "").trim();
  if (!s) return "-";
  return /^\d+$/.test(s) ? "Class " + s : s;
};
const gradeOf = (p: number) => (p >= 85 ? "A" : p >= 80 ? "A-" : p >= 70 ? "B+" : p >= 60 ? "B" : p >= 55 ? "C+" : p >= 50 ? "C" : p >= 40 ? "D" : "F");

export default function GenerateResultCard() {
  const [results, setResults] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [classRows, setClassRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [dCampus, setDCampus] = useState("");
  const [dClass, setDClass] = useState("");
  const [dSection, setDSection] = useState("");
  const [dSubject, setDSubject] = useState("");
  const [dExam, setDExam] = useState("");
  const [applied, setApplied] = useState<null | { campus: string; cls: string; section: string; subject: string; exam: string }>(null);
  const [selectedKey, setSelectedKey] = useState("");

  useEffect(() => {
    (async () => {
       const [r, s, c] = await Promise.all([supabase.from(TABLE).select("*"), supabase.from("students").select("*"), supabase.from("classes").select("*")]);
  setClassRows(c.data || []);
      if (r.error) alert("Results load nahi huay: " + r.error.message);
      if (s.error) console.log(s.error);
      setResults(r.data || []);
      setStudents(s.data || []);
      setLoading(false);
    })();
  }, []);

  const uniq = (keys: string[]) => Array.from(new Set(results.map((r) => String(get(r, keys)).trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
   const classOptions = Array.from(new Set(classRows.map((r) => String(get(r, ["grade", "class_name", "class", "name", "title"])).replace(/\D/g, "")).filter(Boolean))).sort((a, b) => Number(a) - Number(b));
  const sectionOptions = Array.from(new Set(classRows.map((r) => String(get(r, ["section", "section_name"]))).filter(Boolean))).sort();
  const subjectOptions = uniq(K.subject);
  const examOptions = uniq(K.exam);

  function fetchResult() {
    setApplied({ campus: dCampus, cls: dClass, section: dSection, subject: dSubject, exam: dExam });
    setSelectedKey("");
  }

  // ---------- filtered rows grouped by student ----------
  const rows = applied
    ? results.filter(
        (r) =>
          (!applied.campus || norm(r.campus) === norm(applied.campus)) &&
           (!applied.cls || String(get(r, K.cls)).replace(/\D/g, "") === applied.cls) &&
          (!applied.section || norm(get(r, K.section)) === norm(applied.section)) &&
          (!applied.subject || norm(get(r, K.subject)) === norm(applied.subject)) &&
          (!applied.exam || norm(get(r, K.exam)) === norm(applied.exam))
      )
    : [];
  const groups = new Map<string, any[]>();
  rows.forEach((r) => {
    const key = String(get(r, K.sid) || get(r, K.name));
    groups.set(key, [...(groups.get(key) || []), r]);
  });
  const groupList = Array.from(groups.entries()).map(([key, list]) => ({ key, name: String(get(list[0], K.name) || "Unnamed"), list }));
  const selected = groupList.find((g) => g.key === selectedKey) || groupList[0];

  const first = selected?.list[0];
  const rec = first ? students.find((s) => String(s.id) === String(get(first, K.sid))) || students.find((s) => norm(get(s, K.name)) === norm(get(first, K.name))) : null;
  const either = (keys: string[]) => String(get(first, keys) || get(rec, keys) || "-");

  const lines = selected
    ? [...selected.list]
        .sort((a, b) => String(get(a, K.subject)).localeCompare(String(get(b, K.subject))))
        .map((r) => {
          const total = num(get(r, K.total)) || 100;
          const got = num(get(r, K.obtained));
          const p = (got / total) * 100;
          return { subject: String(get(r, K.subject) || "-"), total, got, p, grade: gradeOf(p) };
        })
    : [];
  const sumTotal = lines.reduce((a, l) => a + l.total, 0);
  const sumGot = lines.reduce((a, l) => a + l.got, 0);
  const overall = sumTotal ? (sumGot / sumTotal) * 100 : 0;
  const pass = overall >= 40;

  const now = new Date();
  const startYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;

    async function downloadPdf() {
    const el = document.getElementById("result-card");
    if (!el) return alert("Pehle Fetch Result dabayein, phir result card download karein.");
    const canvas = await html2canvas(el, { scale: 2, backgroundColor: "#ffffff" });
    const pdf = new jsPDF("p", "mm", "a4");
    const pageW = pdf.internal.pageSize.getWidth() - 20;
    const pageH = pdf.internal.pageSize.getHeight() - 20;
    let w = pageW;
    let h = (canvas.height * w) / canvas.width;
    if (h > pageH) {
      h = pageH;
      w = (canvas.width * h) / canvas.height;
    }
    pdf.addImage(canvas.toDataURL("image/png"), "PNG", (pdf.internal.pageSize.getWidth() - w) / 2, 10, w, h);
    pdf.save("result-card-" + String(get(first, K.name) || "student").replace(/\s+/g, "-") + ".pdf");
  }

  return (
    <main className="flex flex-col gap-4 p-4">
      <style>{`@mediay * { visibility: hidden; } #result-card, #result-card * { visibility: visible; } #result-card { position: absolute; left: 0; top: 0; width: 100%; } }`}</style>

       <section className="flex items-start justify-between gap-3 print:hidden">
    <div>
      <h1 className="text-3xl font-bold text-navy">Generate Result Card</h1>
      <p className="text-sm text-brand">Create and download student result cards for selected class and section.</p>
    </div>
    <Link href="/examinations" className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-medium text-navy hover:bg-slate-50">
      <ArrowLeft className="size-4" /> Back to Examination
    </Link>
  </section>

      <section className="grid grid-cols-[1fr_2.2fr] gap-4">
        {/* Criteria */}
        <div className={card + " h-fit p-5 print:hidden"}>
          <h3 className="mb-4 flex items-center gap-2 text-lg font-bold text-navy"><ListChecks className="size-5 text-brand" /> Select Criteria</h3>
          <div className="flex flex-col gap-3">
            <div>
              <label className="mb-1 block text-sm font-medium text-navy">Campus</label>
              <select className={field} value={dCampus} onChange={(e) => setDCampus(e.target.value)}>
                <option value="">All Campuses</option>
                {campusList.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-navy">Class</label>
              <select className={field} value={dClass} onChange={(e) => setDClass(e.target.value)}>
                <option value="">All Classes</option>
                {classOptions.map((c) => <option key={c} value={c}>{className(c)}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-navy">Section</label>
              <select className={field} value={dSection} onChange={(e) => setDSection(e.target.value)}>
                <option value="">All Sections</option>
                {sectionOptions.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-navy">Subject</label>
              <select className={field} value={dSubject} onChange={(e) => setDSubject(e.target.value)}>
                <option value="">All Subjects</option>
                {subjectOptions.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-navy">Exam Type</label>
              <select className={field} value={dExam} onChange={(e) => setDExam(e.target.value)}>
                <option value="">All Exams</option>
                {examOptions.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <button type="button" onClick={fetchResult} className="mt-1 flex items-center justify-center gap-2 rounded-lg bg-brand py-3 text-sm font-semibold text-white hover:opacity-90">
              <Search className="size-4" /> Fetch Result
            </button>

            {applied && groupList.length > 0 && (
              <div>
                <label className="mb-1 block text-sm font-medium text-navy">Student ({groupList.length})</label>
                <select className={field} value={selected?.key || ""} onChange={(e) => setSelectedKey(e.target.value)}>
                  {groupList.map((g) => <option key={g.key} value={g.key}>{g.name}</option>)}
                </select>
              </div>
            )}

            <div className="mt-1 flex gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs text-slate-600">
              <Info className="mt-0.5 size-4 shrink-0 text-brand" />
              <p><b className="block text-navy">Note:</b>Make sure the exam has been completed and results are published before generating the result card.</p>
            </div>
          </div>
        </div>

        {/* Preview */}
        <div className={card + " p-5"}>
          <div className="mb-4 flex items-center gap-3 print:hidden">
            <h3 className="mr-auto flex items-center gap-2 text-lg font-bold text-navy"><FileText className="size-5 text-brand" /> Result Card Preview</h3>
            <button type="button" onClick={downloadPdf} className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-brand"><Download className="size-4" /> Download PDF</button>
            <button type="button" onClick={() => window.print()} className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-navy"><Printer className="size-4" /> Print</button>
          </div>

          {loading && <p className="p-10 text-center text-sm text-muted">Loading...</p>}
          {!loading && !applied && <p className="p-10 text-center text-sm text-muted">Criteria select karke Fetch Result dabayein.</p>}
          {!loading && applied && !selected && <p className="p-10 text-center text-sm text-muted">Is criteria ka koi result nahi mila.</p>}

          {selected && (
            <div id="result-card" className="rounded-lg border-2 border-sky-200 bg-white p-6">
              <div className="mb-4 flex items-center gap-4">
                <span className="grid size-16 shrink-0 place-items-center rounded-full bg-blue-50 text-lg font-bold text-brand">MM</span>
                <div className="mr-auto text-center">
                  <h2 className="text-2xl font-bold text-navy">Muslim Model High School Pattoki</h2>
                  <p className="text-lg font-semibold text-navy">Result Card</p>
                  <p className="text-xs text-brand">Knowledge &bull; Character &bull; Success</p>
                </div>
                <div className="text-right text-sm text-brand">Academic Session<br />{startYear} - {startYear + 1}</div>
              </div>

              <div className="mb-4 grid grid-cols-2 gap-x-8 gap-y-1 rounded-lg border border-sky-100 bg-sky-50 p-4 text-xs">
                {[
                  ["Student Name", String(get(first, K.name) || "-")], ["Father Name", either(K.father)],
                  ["Class", className(get(first, K.cls))], ["Admission No", either(K.admission)],
                  ["Section", either(K.section)], ["Date of Birth", either(K.dob)],
                  ["Roll No", either(K.roll)], ["Exam Type", either(K.exam)],
                ].map(([k, v]) => (
                  <div key={k} className="flex gap-2"><span className="w-28 text-slate-500">{k}</span>: <b className="text-navy">{v}</b></div>
                ))}
              </div>

              <table className="w-full border border-slate-200 text-center text-xs">
                <thead className="bg-blue-600 text-white">
                  <tr>{["Sr. #", "Subject", "Total Marks", "Obtained Marks", "Percentage", "Grade"].map((h) => <th key={h} className="px-2 py-2 font-semibold">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={i} className="border-t border-slate-200">
                      <td className="px-2 py-2">{i + 1}</td>
                      <td className="px-2 py-2 text-left">{l.subject}</td>
                      <td className="px-2 py-2">{l.total}</td>
                      <td className="px-2 py-2">{l.got}</td>
                      <td className="px-2 py-2">{l.p.toFixed(0)}%</td>
                      <td className="px-2 py-2">{l.grade}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="mt-3 grid grid-cols-4 divide-x divide-slate-200 rounded-lg bg-sky-50 py-3 text-center text-xs">
                <div><p className="text-slate-500">Total Marks</p><b className="text-xl text-navy">{sumTotal}</b></div>
                <div><p className="text-slate-500">Obtained Marks</p><b className="text-xl text-navy">{sumGot}</b></div>
                <div><p className="text-slate-500">Percentage</p><b className="text-xl text-brand">{overall.toFixed(2)}%</b></div>
                <div><p className="text-slate-500">Result</p><b className={"rounded-full px-4 py-1 " + (pass ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-600")}>{pass ? "Pass" : "Fail"}</b></div>
              </div>

              <div className="mt-10 flex items-end justify-between text-xs text-slate-600">
                <div className="w-44 border-t border-slate-300 pt-1 text-center">Class Teacher</div>
                <div className="text-center font-semibold text-navy">Muslim Model High School<br />Pattoki</div>
                <div className="w-44 border-t border-slate-300 pt-1 text-center">Principal</div>
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}