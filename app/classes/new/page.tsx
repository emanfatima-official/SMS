"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  UsersRound,
  ClipboardList,
  UserCog,
  Info,
  BookOpen,
  Plus,
  Trash2,
  User,
  Calculator,
  Languages,
  FlaskConical,
  Notebook,
  Globe,
  BookMarked,
  Calendar,
  RotateCcw,
  Save,
  Atom,
  Dna,
  Monitor,
  Palette,
  Landmark,
  Lightbulb,
  Building2,
} from "lucide-react";
import { supabase } from "@/components/supabaseClient";
import { GRADES, gradeShort } from "@/components/gradeData";
import { campuses as allCampuses } from "@/components/campusData";
import { useProfile } from "@/components/profileContext";

// remove any "All Campuses" entry from campusData
const campusList = allCampuses.filter((c) => !/^\s*all\b/i.test(c.name));

const field = "flex w-full items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs";
const label = "mb-1 block text-xs font-medium text-navy";
const input = "w-full text-xs outline-none placeholder:text-slate-400 bg-transparent";
const card = "rounded-xl bg-white p-4 shadow-sm";

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();

// ---------- Subjects ----------
// Icon + colour for each subject. Any subject that is not listed here
// (for example a custom one) gets the default icon.
const DEFAULT_META = { icon: BookOpen, bg: "bg-slate-100 text-slate-700" };
const subjectMeta: Record<string, { icon: typeof Calculator; bg: string }> = {
  Mathematics: { icon: Calculator, bg: "bg-blue-100 text-brand" },
  English: { icon: Languages, bg: "bg-violet-100 text-violet-700" },
  Urdu: { icon: Notebook, bg: "bg-orange-100 text-orange-600" },
  Science: { icon: FlaskConical, bg: "bg-emerald-100 text-emerald-700" },
  "General Science": { icon: FlaskConical, bg: "bg-emerald-100 text-emerald-700" },
  "Social Studies": { icon: Globe, bg: "bg-cyan-100 text-cyan-700" },
  Islamiat: { icon: BookMarked, bg: "bg-pink-100 text-pink-700" },
  "Nazra Quran": { icon: BookMarked, bg: "bg-pink-100 text-pink-700" },
  "Tarjuma-tul-Quran": { icon: BookMarked, bg: "bg-pink-100 text-pink-700" },
  "General Knowledge": { icon: Lightbulb, bg: "bg-amber-100 text-amber-700" },
  Drawing: { icon: Palette, bg: "bg-rose-100 text-rose-600" },
  "Rhymes & Stories": { icon: Notebook, bg: "bg-yellow-100 text-yellow-700" },
  Computer: { icon: Monitor, bg: "bg-sky-100 text-sky-700" },
  "Computer Science": { icon: Monitor, bg: "bg-sky-100 text-sky-700" },
  Physics: { icon: Atom, bg: "bg-indigo-100 text-indigo-700" },
  Chemistry: { icon: FlaskConical, bg: "bg-teal-100 text-teal-700" },
  Biology: { icon: Dna, bg: "bg-lime-100 text-lime-700" },
  "Pakistan Studies": { icon: Landmark, bg: "bg-green-100 text-green-700" },
  Civics: { icon: Landmark, bg: "bg-green-100 text-green-700" },
  History: { icon: Landmark, bg: "bg-stone-100 text-stone-700" },
  Geography: { icon: Globe, bg: "bg-cyan-100 text-cyan-700" },
};

// Subjects for each group of classes. Change these lists to match your school's syllabus.
const PRE_PRIMARY = ["English", "Urdu", "Mathematics", "Islamiat", "General Knowledge", "Drawing", "Rhymes & Stories"];
const GRADE_1_2 = ["English", "Urdu", "Mathematics", "Islamiat", "Nazra Quran", "General Knowledge", "Drawing", "Computer"];
const GRADE_3_5 = ["English", "Urdu", "Mathematics", "Science", "Social Studies", "Islamiat", "Nazra Quran", "General Knowledge", "Computer", "Drawing"];
const GRADE_6_8 = ["English", "Urdu", "Mathematics", "General Science", "Social Studies", "Islamiat", "Nazra Quran", "Computer Science", "Geography", "History", "Drawing"];
const GRADE_9_10 = [
  "English",
  "Urdu",
  "Mathematics",
  "Islamiat",
  "Pakistan Studies",
  "Tarjuma-tul-Quran",
  "Physics",
  "Chemistry",
  "Biology",
  "Computer Science",
  "General Science",
  "Civics",
  "Geography",
  "Home Economics",
];

// the classes are named with words (One, Two ... Ten), so the words are turned into numbers
const GRADE_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };

function subjectsForGrade(grade: string): string[] {
  const g = grade.trim().toLowerCase();
  if (!g) return [];
  const m = g.match(/(\d+)/);
  const word = g.split(/[\s-]+/).map((w) => GRADE_WORDS[w]).find(Boolean);
  const n = m ? parseInt(m[1], 10) : word || 0;
  if (!n) return PRE_PRIMARY; // P.G, Nursery, Prep
  if (n <= 2) return GRADE_1_2;
  if (n <= 5) return GRADE_3_5;
  if (n <= 8) return GRADE_6_8;
  return GRADE_9_10;
}

const colors = ["#1a6dff", "#12c47a", "#9b4dff", "#f5a623", "#ef4444"];

// The academic year starts in April: from April 2026 it is "2026 - 2027"
function currentAcademicYear(): string {
  const d = new Date();
  const start = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return `${start} - ${start + 1}`;
}

const makeEmptyForm = () => ({ name: "", grade: "", section: "", academicYear: currentAcademicYear(), teacher: "", campus: "" });

export default function NewClass() {
  const router = useRouter();
  // who is logged in: the admin chooses a campus, a campus user is locked to their own campus
  const { profile, isAdmin, campus: myCampus } = useProfile();
  // the admin and the All-Campuses account can choose any campus
  const seeAll = isAdmin || (!!profile && (!myCampus || /^all\b/i.test(myCampus)));

  const [form, setForm] = useState(makeEmptyForm);
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [subjectToAdd, setSubjectToAdd] = useState("");
  const [customSubject, setCustomSubject] = useState("");
  const [saving, setSaving] = useState(false);
  const [classRows, setClassRows] = useState<{ section: string; teacher: string; campus: string }[]>([]);
  const [teacherRows, setTeacherRows] = useState<{ name: string; campus: string }[]>([]);

  // the campus this class will belong to
  const targetCampus = seeAll ? form.campus : myCampus;

  useEffect(() => {
    supabase.from("classes").select("section, teacher, campus").then(({ data, error }) => {
      if (!error && data) {
        setClassRows(
          (data as any[]).map((r) => ({
            section: String(r.section ?? "").trim(),
            teacher: String(r.teacher ?? "").trim(),
            campus: String(r.campus ?? ""),
          }))
        );
      }
    });
    // teachers added in the Teachers module
    supabase.from("teachers").select("*").then(({ data, error }) => {
      if (!error && data) {
        setTeacherRows(
          (data as any[])
            .map((t) => ({ name: String(t.name ?? t.full_name ?? t.teacher_name ?? "").trim(), campus: String(t.campus ?? "") }))
            .filter((t) => t.name)
        );
      }
    });
  }, []);

  // only the sections and teachers of the chosen campus are suggested
  const campusClasses = classRows.filter((c) => !targetCampus || norm(c.campus) === norm(targetCampus));
  const sectionOptions = Array.from(new Set(["A", "B", "C", "D", ...campusClasses.map((c) => c.section)]))
    .filter(Boolean)
    .sort();
  const teacherNames = Array.from(
    new Set([
      ...teacherRows.filter((t) => !targetCampus || norm(t.campus) === norm(targetCampus)).map((t) => t.name),
      ...campusClasses.map((c) => c.teacher),
    ])
  )
    .filter(Boolean)
    .sort();

  // subjects that belong to the selected grade
  const gradeSubjects = subjectsForGrade(form.grade);
  const remainingSubjects = gradeSubjects.filter((s) => !selectedSubjects.includes(s));

  function update(key: keyof typeof form, value: string) {
    setForm({ ...form, [key]: value });
  }

  // Subjects are different for every class, so they start fresh when the grade changes
  function changeGrade(value: string) {
    setForm({ ...form, grade: value });
    setSelectedSubjects([]);
    setSubjectToAdd("");
  }

  // the teacher belongs to a campus, so a new campus starts with no teacher
  function changeCampus(value: string) {
    setForm({ ...form, campus: value, teacher: "" });
  }

  function addSubject() {
    if (subjectToAdd && !selectedSubjects.includes(subjectToAdd)) {
      setSelectedSubjects([...selectedSubjects, subjectToAdd]);
    }
    setSubjectToAdd("");
  }

  function addAllSubjects() {
    setSelectedSubjects(Array.from(new Set([...selectedSubjects, ...gradeSubjects])));
    setSubjectToAdd("");
  }

  function addCustomSubject() {
    const name = customSubject.trim();
    if (!name) return;
    const exists = selectedSubjects.some((s) => s.toLowerCase() === name.toLowerCase());
    if (!exists) {
      // use the standard spelling if the typed name matches a known subject
      const known = Object.keys(subjectMeta).find((s) => s.toLowerCase() === name.toLowerCase());
      setSelectedSubjects([...selectedSubjects, known || name]);
    }
    setCustomSubject("");
  }

  function removeSubject(name: string) {
    setSelectedSubjects(selectedSubjects.filter((s) => s !== name));
  }

  async function handleSave() {
    if (!targetCampus) {
      alert("Please select a Campus.");
      return;
    }
    if (!form.name || !form.grade || !form.section.trim() || !form.teacher) {
      alert("Class Name, Grade Level, Section and Teacher are required.");
      return;
    }
    const section = form.section.trim().toUpperCase();

    // the same grade and section cannot be created twice in the same campus
    const { data: existing, error: checkError } = await supabase
      .from("classes")
      .select("id, campus")
      .eq("grade", form.grade)
      .eq("section", section);
    if (checkError) {
      alert("Could not check for duplicates: " + checkError.message);
      return;
    }
    if ((existing || []).some((r: any) => norm(r.campus) === norm(targetCampus))) {
      alert(`${form.grade} - ${section} already exists in ${targetCampus}. Please choose a different section.`);
      return;
    }

    setSaving(true);
    const code = gradeShort(form.grade) + section;
    const color = colors[GRADES.indexOf(form.grade) % colors.length];
    const { data: saved, error } = await supabase.from("classes").insert({
      code,
      name: form.name,
      grade: form.grade,
      section,
      academic_year: form.academicYear,
      teacher: form.teacher,
      subjects: selectedSubjects.join(", "),
      students_count: 0,
      status: "Active",
      color,
      campus: targetCampus,
    }).select("id");
    setSaving(false);
    if (error) {
      alert("Could not save: " + error.message);
      return;
    }
    if (!saved || saved.length === 0) {
      alert("Not saved: the database did not allow this change (permission / RLS).");
      return;
    }
    router.push("/classes");
  }

  return (
    <main className="flex flex-col gap-3 p-4">
      <Link href="/classes" className="flex w-fit items-center gap-1 text-xs text-slate-700 hover:text-brand">
        <ArrowLeft className="size-4" /> Back to Classes
      </Link>

      {/* Title */}
      <section className="flex items-center gap-3">
        <div className="grid size-11 shrink-0 place-items-center rounded-full bg-blue-100 text-brand">
          <UsersRound className="size-5" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-navy">Add New Class</h1>
          <p className="text-xs text-slate-700">Create a new class and assign subjects, teacher and students.</p>
        </div>
      </section>

      <section className="grid grid-cols-[1.6fr_1fr] gap-3">
        {/* Left column */}
        <div className="flex flex-col gap-3">
          {/* 1. Class Information */}
          <div className={card}>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy">
              <ClipboardList className="size-4" /> 1. Class Information
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={label}>Campus *</label>
                <div className={field + (seeAll ? "" : " bg-slate-50")}>
                  <Building2 className="size-3.5 text-slate-700" />
                  {seeAll ? (
                    <select className={input} value={form.campus} onChange={(e) => changeCampus(e.target.value)}>
                      <option value="">Select campus</option>
                      {campusList.map((c) => (
                        <option key={c.name} value={c.name}>{c.name}</option>
                      ))}
                    </select>
                  ) : (
                    <input className={input + " font-medium text-navy"} value={myCampus || "Loading..."} readOnly />
                  )}
                </div>
              </div>
              <div>
                <label className={label}>Class Name *</label>
                <div className={field}><input className={input} placeholder="Enter class name (e.g. Class 1-A)" value={form.name} onChange={(e) => update("name", e.target.value)} /></div>
              </div>
              <div>
                <label className={label}>Grade Level *</label>
                <div className={field}>
                  <select className={input} value={form.grade} onChange={(e) => changeGrade(e.target.value)}>
                    <option value="">Select grade level</option>
                    {GRADES.map((g) => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className={label}>Section *</label>
                <div className={field}>
                  <input
                    className={input}
                    list="section-options"
                    placeholder="Type or select section"
                    value={form.section}
                    onChange={(e) => update("section", e.target.value)}
                  />
                  <datalist id="section-options">
                    {sectionOptions.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </div>
              </div>
              <div className="col-span-2">
                <label className={label}>Academic Year *</label>
                <div className={field}><Calendar className="size-3.5 text-slate-700" /><input className={input} value={form.academicYear} onChange={(e) => update("academicYear", e.target.value)} /></div>
              </div>
            </div>
          </div>

          {/* 2. Assign Teacher */}
          <div className={card}>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy">
              <UserCog className="size-4" /> 2. Assign Teacher
            </h3>
            <div className="grid grid-cols-[1fr_1.3fr] items-start gap-3">
              <div>
                <label className={label}>Teacher *</label>
                <div className={field}>
                  <User className="size-3.5 text-slate-700" />
                  <input
                    className={input}
                    list="teacher-options"
                    placeholder={targetCampus ? "Enter or select teacher name" : "Select campus first"}
                    value={form.teacher}
                    onChange={(e) => update("teacher", e.target.value)}
                  />
                  <datalist id="teacher-options">
                    {teacherNames.map((t) => (
                      <option key={t} value={t} />
                    ))}
                  </datalist>
                </div>
              </div>
              <div className="flex items-start gap-2 rounded-lg bg-blue-50 p-3 text-[0.7rem] text-navy">
                <Info className="size-4 shrink-0 text-brand" />
                The selected teacher will be assigned to this class and can manage attendance, grades and subjects.
              </div>
            </div>
          </div>

          {/* 3. Subjects */}
          <div className={card}>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy">
              <BookOpen className="size-4" /> 3. Subjects
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className={label}>
                  Available Subjects{form.grade ? ` (${form.grade})` : ""}
                </label>
                <div className={field}>
                  <BookOpen className="size-3.5 text-slate-700" />
                  <select
                    className={input}
                    value={subjectToAdd}
                    onChange={(e) => setSubjectToAdd(e.target.value)}
                    disabled={!form.grade}
                  >
                    <option value="">{form.grade ? "Select subject" : "Select grade level first"}</option>
                    {remainingSubjects.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={addSubject}
                    disabled={!subjectToAdd}
                    className="flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-xs text-white disabled:opacity-50"
                  >
                    <Plus className="size-4" /> Add Subject
                  </button>
                  <button
                    type="button"
                    onClick={addAllSubjects}
                    disabled={!form.grade || remainingSubjects.length === 0}
                    className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs text-brand disabled:opacity-50"
                  >
                    Add All Subjects
                  </button>
                </div>

                <label className={label + " mt-4"}>Other Subject (not in the list)</label>
                <div className="flex gap-2">
                  <div className={field}>
                    <input
                      className={input}
                      placeholder="Type subject name"
                      value={customSubject}
                      onChange={(e) => setCustomSubject(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addCustomSubject();
                        }
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={addCustomSubject}
                    disabled={!customSubject.trim()}
                    className="shrink-0 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs text-brand disabled:opacity-50"
                  >
                    Add
                  </button>
                </div>
              </div>
              <div>
                <label className={label}>Selected Subjects ({selectedSubjects.length})</label>
                <div className="flex min-h-[2.5rem] flex-col rounded-lg border border-slate-200">
                  {selectedSubjects.length === 0 && (
                    <div className="p-3 text-center text-[0.7rem] text-slate-700">No subjects added yet.</div>
                  )}
                  {selectedSubjects.map((name) => {
                    const s = subjectMeta[name] || DEFAULT_META;
                    return (
                      <div key={name} className="flex items-center gap-2 border-b border-slate-100 px-3 py-2 text-xs last:border-0">
                        <span className={"grid size-6 place-items-center rounded-full " + s.bg}>
                          <s.icon className="size-3.5" />
                        </span>
                        <span className="flex-1">{name}</span>
                        <Trash2 className="size-4 cursor-pointer text-red-500" onClick={() => removeSubject(name)} />
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right column */}
        <div className="flex flex-col gap-3">
          <div className={card}>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy">
              <ClipboardList className="size-4" /> Class Preview
            </h3>
            <div className="mb-3 flex items-center gap-3">
              <div className="grid size-14 shrink-0 place-items-center rounded-full bg-blue-100 text-brand">
                <UsersRound className="size-6" />
              </div>
              <div>
                <b className="block text-lg text-navy">{form.name || "Class Name"}</b>
                <div className="flex gap-1">
                  <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[0.6rem] text-brand">{form.grade || "Grade"}</span>
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[0.6rem] text-emerald-700">{form.section ? "Section " + form.section.toUpperCase() : "Section"}</span>
                </div>
              </div>
            </div>
            <div className="flex flex-col text-xs">
              {[
                ["Campus", targetCampus || "Not selected"],
                ["Academic Year", form.academicYear],
                ["Teacher", form.teacher || "Not assigned"],
                ["Subjects", selectedSubjects.length + " Subjects"],
                ["Students", "0 Students"],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between border-b border-slate-100 py-2 last:border-0">
                  <span className="text-slate-700">{k}</span>
                  <b className="text-navy">{v}</b>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-blue-50 p-4 text-xs text-navy">
            <h4 className="mb-2 flex items-center gap-2 font-semibold">
              <Info className="size-4 text-brand" /> Note
            </h4>
            <ul className="list-disc space-y-1 pl-4 text-[0.7rem]">
              <li>You can add students later from the class management page.</li>
              <li>Each class can have one teacher.</li>
              <li>You can manage subjects anytime from the class details.</li>
            </ul>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setForm(makeEmptyForm());
                setSelectedSubjects([]);
                setSubjectToAdd("");
                setCustomSubject("");
              }}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white py-2 text-xs text-navy"
            >
              <RotateCcw className="size-4" /> Reset
            </button>
            <button type="button" onClick={handleSave} disabled={saving} className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-brand py-2 text-xs text-white disabled:opacity-60">
              <Save className="size-4" /> {saving ? "Saving..." : "Save Class"}
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}