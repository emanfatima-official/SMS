"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import {
  Bell,
  Search,
  GraduationCap,
  BookOpen,
  UserCheck,
  Users,
  UserPlus,
  Filter,
  Zap,
  PlusCircle,
  Layers,
  UserCog,
  Eye,
  Pencil,
  Trash2,
  BarChart3,
  Building2,
  Calendar,
  Clock,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";
import Link from "next/link";
import { supabase } from "@/components/supabaseClient";
import { GRADES, gradeShort, normGrade } from "@/components/gradeData";
import { useProfile } from "@/components/profileContext";

interface ClassRow {
  id: string;
  code: string;
  name: string;
  grade: string;
  section: string;
  teacher: string;
  students_count: number;
  status: string;
  color: string;
  academic_year: string;
  created_at: string;
  campus?: string | null;
}

interface StudentRow {
  id: string;
  status: string;
  grade: string;
  section: string;
  campus: string;
}

interface TeacherRow {
  name: string;
  campus: string;
}

type ModalName = null | "upload" | "promote" | "cards" | "sections" | "teacher";

const quick: { name: string; icon: typeof PlusCircle; cls: string; href?: string; action?: "sections" | "teacher" }[] = [
  { name: "Add New Class", icon: PlusCircle, href: "/classes/new", cls: "bg-blue-50 text-brand hover:bg-blue-100" },
  { name: "Manage Sections", icon: Layers, action: "sections", cls: "bg-violet-50 text-violet-600 hover:bg-violet-100" },
  { name: "Assign Teacher", icon: UserCog, action: "teacher", cls: "bg-emerald-50 text-emerald-600 hover:bg-emerald-100" },
  { name: "View Students", icon: Eye, href: "/students", cls: "bg-cyan-50 text-cyan-600 hover:bg-cyan-100" },
];

const card = "rounded-xl border border-slate-100 bg-white p-4 shadow-sm";
const btn = "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-brand";
const field = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none";
const gradeColors = ["#12c47a", "#9b4dff", "#1a6dff", "#f5a623", "#06b6d4", "#ec4899", "#6366f1", "#14b8a6", "#ef4444"];
const PAGE_SIZE = 12;
// students counted as enrolled in a class
const ENROLLED = ["active", "new admission"];

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();

function esc(v: unknown) {
  return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cur += '"'; i++; } else inQ = false;
      } else cur += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ",") { row.push(cur); cur = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cur); cur = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else cur += ch;
  }
  row.push(cur);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

function downloadFile(name: string, content: string) {
  const blob = new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
      <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
        <div className="mb-3 flex items-center">
          <h3 className="mr-auto text-base font-semibold text-navy">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close"><X className="size-5 text-muted" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export default function Classes() {
  // who is logged in: the admin sees every campus, a campus user sees only their own campus
  const { profile, isAdmin, campus: myCampus } = useProfile();

  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [teacherRows, setTeacherRows] = useState<TeacherRow[]>([]);
  const [pendingApps, setPendingApps] = useState(0);
  const [now, setNow] = useState<Date | null>(null);

  const [campusSel, setCampusSel] = useState("");
  // a campus user is always locked to their own campus
  const campusFilter = isAdmin ? campusSel : myCampus;

  // active filters (they change the list)
  const [search, setSearch] = useState("");
  const [gradeFilter, setGradeFilter] = useState("");
  const [sectionFilter, setSectionFilter] = useState("");
  const [teacherFilter, setTeacherFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  // draft filters of the side panel (they are applied with the Apply Filter button)
  const [dGrade, setDGrade] = useState("");
  const [dSection, setDSection] = useState("");
  const [dTeacher, setDTeacher] = useState("");
  const [dStatus, setDStatus] = useState("");

  const [page, setPage] = useState(1);
  const [modal, setModal] = useState<ModalName>(null);
  const [busy, setBusy] = useState(false);

  // bulk promotion / ID cards
  const [fromGrade, setFromGrade] = useState("");
  const [toGrade, setToGrade] = useState("");
  const [promoSection, setPromoSection] = useState("");
  const [cardGrade, setCardGrade] = useState("");
  const [cardSection, setCardSection] = useState("");

  // manage sections / assign teacher
  const [secGrade, setSecGrade] = useState("");
  const [secLetter, setSecLetter] = useState("");
  const [secTeacher, setSecTeacher] = useState("");
  const [assignId, setAssignId] = useState("");
  const [assignTeacher, setAssignTeacher] = useState("");

  async function loadClasses() {
    let cq = supabase.from("classes").select("*").order("created_at", { ascending: false });
    // a campus user only receives the classes of their own campus
    if (!isAdmin) cq = cq.ilike("campus", myCampus);
    const { data, error } = await cq;
    if (error) {
      console.log(error);
    } else {
      setClasses(((data || []) as ClassRow[]).filter((c) => isAdmin || norm(c.campus) === norm(myCampus)));
    }
  }

  // read every student (the database returns at most 1000 rows per request)
  async function loadStudents() {
    const all: StudentRow[] = [];
    for (let p = 0; p < 40; p++) {
      let sq = supabase.from("students").select("id,status,grade,section,campus");
      if (!isAdmin) sq = sq.ilike("campus", myCampus);
      const { data, error } = await sq.range(p * 1000, p * 1000 + 999);
      if (error) {
        console.log(error);
        break;
      }
      all.push(...((data || []) as StudentRow[]));
      if (!data || data.length < 1000) break;
    }
    setStudents(all.filter((s) => isAdmin || norm(s.campus) === norm(myCampus)));
  }

  async function loadOthers() {
    let aq = supabase.from("applications").select("status");
    let tq = supabase.from("teachers").select("*");
    if (!isAdmin) {
      aq = aq.ilike("campus", myCampus);
      tq = tq.ilike("campus", myCampus);
    }
    const [a, t] = await Promise.all([aq, tq]);
    if (!a.error) setPendingApps((a.data || []).filter((x: any) => x.status === "Pending").length);
    if (!t.error && t.data) {
      setTeacherRows(
        (t.data as any[])
          .map((r) => ({ name: String(r.name ?? r.full_name ?? r.teacher_name ?? "").trim(), campus: String(r.campus ?? "") }))
          .filter((r) => r.name)
      );
    }
  }

  useEffect(() => {
    // wait until we know who is logged in
    if (!isAdmin && !myCampus) return;
    loadClasses();
    loadStudents();
    loadOthers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, myCampus]);

  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    setPage(1);
  }, [search, gradeFilter, sectionFilter, teacherFilter, statusFilter, campusFilter]);

  // ---------- Campus scope ----------
  // The classes table has a campus column. The admin can narrow the list with the campus box.
  const hasCampusCol = classes.some((c) => c.campus);
  const scoped = classes.filter((c) => {
    if (!isAdmin) return norm(c.campus) === norm(myCampus);
    return !campusFilter || !hasCampusCol || norm(c.campus) === norm(campusFilter);
  });

  // ---------- Live student count of every class ----------
  const countMap = new Map<string, number>();
  students.forEach((s) => {
    if (!ENROLLED.includes(norm(s.status))) return;
    if (campusFilter && norm(s.campus) !== norm(campusFilter)) return;
    const k = norm(normGrade(s.grade)) + "|" + norm(s.section);
    countMap.set(k, (countMap.get(k) || 0) + 1);
  });
  const countOf = (c: ClassRow) => countMap.get(norm(normGrade(c.grade)) + "|" + norm(c.section)) || 0;

  async function handleDelete(c: ClassRow) {
    const n = countOf(c);
    const msg = n > 0
      ? `${c.name} has ${n} enrolled student(s). Deleting the class will not delete the students. Delete this class anyway?`
      : `Do you want to delete ${c.name}?`;
    if (!confirm(msg)) return;
    const { error } = await supabase.from("classes").delete().eq("id", c.id);
    if (error) {
      alert("Could not delete: " + error.message);
      return;
    }
    loadClasses();
  }

  // ---------- Export ----------
  function exportClasses() {
    if (filteredClasses.length === 0) return alert("There are no classes to export.");
    const q2 = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const header = ["Class Name", "Grade", "Section", "Teacher", "Students", "Status", "Academic Year", "Campus"];
    const lines = filteredClasses.map((c) =>
      [c.name, c.grade, c.section, c.teacher, countOf(c), c.status, c.academic_year, c.campus].map(q2).join(",")
    );
    downloadFile("classes.csv", [header.map(q2).join(","), ...lines].join("\n"));
  }

  // ---------- Bulk Upload ----------
  function downloadTemplate() {
    downloadFile("classes-template.csv", "grade,section,teacher,academic_year\nGrade 1,A,Ms. Ayesha,2025-2026\nNursery,B,,2025-2026");
  }

  async function handleUpload(file: File) {
    // every uploaded class is saved in one campus: the campus of the user, or the campus chosen at the top by the admin
    const targetCampus = isAdmin ? campusFilter : myCampus;
    if (!targetCampus) return alert("Please select a campus at the top of the page first.");

    const rows = parseCsv((await file.text()).replace(/^\uFEFF/, ""));
    if (rows.length < 2) return alert("The file is empty or contains only a header row.");
    const head = rows[0].map((h) => h.trim().toLowerCase());
    const col = (n: string) => head.indexOf(n);
    if (col("grade") < 0 || col("section") < 0) return alert("The file must contain 'grade' and 'section' columns. Download the template to see the format.");

    const seen = new Set(
      classes
        .filter((c) => norm(c.campus) === norm(targetCampus))
        .map((c) => String(c.grade).trim().toLowerCase() + "|" + String(c.section).trim().toLowerCase())
    );
    const toAdd: any[] = [];
    const skipped: string[] = [];
    rows.slice(1).forEach((r, n) => {
      let g = (r[col("grade")] ?? "").trim();
      if (/^\d+$/.test(g)) g = "Grade " + g;
      const grade = GRADES.find((x) => x.toLowerCase() === g.toLowerCase());
      const section = (r[col("section")] ?? "").trim().toUpperCase();
      if (!grade || !section) return skipped.push(`Row ${n + 2}: grade or section is not valid`);
      const key = grade.toLowerCase() + "|" + section.toLowerCase();
      if (seen.has(key)) return skipped.push(`Row ${n + 2}: ${grade} - ${section} already exists`);
      seen.add(key);
      toAdd.push({
        code: gradeShort(grade) + section,
        name: `${grade} - ${section}`,
        grade,
        section,
        teacher: col("teacher") >= 0 ? (r[col("teacher")] ?? "").trim() : "",
        students_count: 0,
        status: "Active",
        color: gradeColors[GRADES.indexOf(grade) % gradeColors.length],
        academic_year: col("academic_year") >= 0 ? (r[col("academic_year")] ?? "").trim() : "",
        campus: targetCampus,
      });
    });

    if (toAdd.length === 0) return alert("No new classes were added.\n" + skipped.slice(0, 8).join("\n"));
    setBusy(true);
    const { error } = await supabase.from("classes").insert(toAdd);
    setBusy(false);
    if (error) return alert("Upload failed: " + error.message);
    setModal(null);
    loadClasses();
    alert(`${toAdd.length} classes added.` + (skipped.length ? `\n${skipped.length} rows were skipped:\n` + skipped.slice(0, 8).join("\n") : ""));
  }

  // ---------- Bulk Promotion ----------
  const PASS_OUT = "__passout";
  const nextGrades = fromGrade ? GRADES.slice(GRADES.indexOf(fromGrade) + 1) : [];

  async function runPromotion() {
    if (!fromGrade || !toGrade) return alert("Please select both classes first.");
    let cq = supabase.from("students").select("id", { count: "exact", head: true }).eq("grade", fromGrade).eq("status", "Active");
    if (promoSection) cq = cq.eq("section", promoSection);
    if (campusFilter) cq = cq.ilike("campus", campusFilter);
    const { count, error: cErr } = await cq;
    if (cErr) return alert("Problem while counting students: " + cErr.message);
    if (!count) return alert("No active students found in this class.");

    const target = toGrade === PASS_OUT ? "Pass Out (status: Passed Out)" : toGrade;
    const missing = toGrade !== PASS_OUT && promoSection && !scoped.some((c) => c.grade === toGrade && c.section === promoSection);
    if (!confirm(`Move ${count} students from ${fromGrade}${promoSection ? " - " + promoSection : ""} to ${target}?` + (campusFilter ? `\nCampus: ${campusFilter}` : "\nCampus: all campuses") + (missing ? `\n\nNote: the class ${toGrade} - ${promoSection} has not been created yet.` : ""))) return;

    setBusy(true);
    const patch = toGrade === PASS_OUT ? { status: "Passed Out" } : { grade: toGrade };
    let uq = supabase.from("students").update(patch).eq("grade", fromGrade).eq("status", "Active");
    if (promoSection) uq = uq.eq("section", promoSection);
    if (campusFilter) uq = uq.ilike("campus", campusFilter);
    const { data, error } = await uq.select("id");
    setBusy(false);
    if (error) return alert("Promotion failed: " + error.message);
    setModal(null);
    loadStudents();
    alert(`${(data || []).length} students promoted.`);
  }

  // ---------- ID Cards ----------
  async function printCards() {
    if (!cardGrade) return alert("Please select a class.");
    setBusy(true);
    let sq = supabase.from("students").select("*").eq("grade", cardGrade).in("status", ["Active", "New Admission"]);
    if (cardSection) sq = sq.eq("section", cardSection);
    if (campusFilter) sq = sq.ilike("campus", campusFilter);
    const { data, error } = await sq.order("name");
    setBusy(false);
    if (error) return alert("Could not load students: " + error.message);
    if (!data || data.length === 0) return alert("No students found in this class.");

    const w = window.open("", "_blank");
    if (!w) return alert("Please allow pop-ups to print.");
    const cards = data.map((s: any) => `
      <div class="c">
        <div class="h">Muslim Model High School Pattoki</div>
        <div class="b">
          <div class="p">Photo</div>
          <div class="t">
            <b>${esc(s.name)}</b>
            <div>Father: ${esc(s.father_name ?? s.father ?? "-")}</div>
            <div>Class: ${esc(s.grade)}${s.section ? " - " + esc(s.section) : ""}</div>
            <div>Roll No: ${esc(s.roll_number ?? s.roll_no ?? "-")}</div>
            <div>Reg No: ${esc(s.registration_number ?? "-")}</div>
            <div>${esc(s.campus ?? "")}</div>
          </div>
        </div>
      </div>`).join("");
    w.document.write(`<html><head><title>ID Cards</title><style>
      @page{size:A4;margin:10mm}
      body{font-family:Arial,sans-serif;margin:0}
      .g{display:grid;grid-template-columns:repeat(2,86mm);gap:6mm}
      .c{width:86mm;height:54mm;border:1.5px solid #0b3fa8;border-radius:6px;overflow:hidden;page-break-inside:avoid}
      .h{background:#0b3fa8;color:#fff;text-align:center;font-size:11px;font-weight:bold;padding:6px}
      .b{display:flex;gap:8px;padding:8px}
      .p{width:22mm;height:28mm;border:1px dashed #999;display:grid;place-items:center;font-size:10px;color:#888}
      .t{font-size:11px;line-height:1.5}.t b{font-size:13px}
    </style></head><body><div class="g">${cards}</div></body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
    setModal(null);
  }

  // ---------- Manage Sections: add a new section to a grade ----------
  function openAction(a: "sections" | "teacher") {
    setSecGrade("");
    setSecLetter("");
    setSecTeacher("");
    setAssignId("");
    setAssignTeacher("");
    setModal(a);
  }

  async function addSection() {
    const targetCampus = isAdmin ? campusFilter : myCampus;
    if (!targetCampus) return alert("Please select a campus at the top of the page first.");
    const letter = secLetter.trim().toUpperCase();
    if (!secGrade || !letter) return alert("Please select a grade and enter a section.");
    if (classes.some((c) => norm(c.campus) === norm(targetCampus) && norm(normGrade(c.grade)) === norm(secGrade) && norm(c.section) === norm(letter))) {
      return alert(`${secGrade} - ${letter} already exists in this campus.`);
    }
    // reuse the academic year of an existing class of the same grade (or any class)
    const sameGrade = classes.find((c) => norm(normGrade(c.grade)) === norm(secGrade) && c.academic_year);
    const academicYear = sameGrade?.academic_year || classes.find((c) => c.academic_year)?.academic_year || "";

    const row: Record<string, any> = {
      code: gradeShort(secGrade) + letter,
      name: `${secGrade} - ${letter}`,
      grade: secGrade,
      section: letter,
      teacher: secTeacher.trim(),
      students_count: 0,
      status: "Active",
      color: gradeColors[GRADES.indexOf(secGrade) % gradeColors.length],
      academic_year: academicYear,
      campus: targetCampus,
    };

    setBusy(true);
    const { error } = await supabase.from("classes").insert(row);
    setBusy(false);
    if (error) return alert("Could not add the section: " + error.message);
    setModal(null);
    loadClasses();
    alert(`${secGrade} - ${letter} added.`);
  }

  // ---------- Assign Teacher ----------
  const assignOptions = scoped.slice().sort((a, b) => {
    const ia = GRADES.indexOf(a.grade), ib = GRADES.indexOf(b.grade);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || String(a.section).localeCompare(String(b.section));
  });

  function pickAssignClass(id: string) {
    setAssignId(id);
    setAssignTeacher(classes.find((c) => c.id === id)?.teacher || "");
  }

  async function saveTeacher() {
    if (!assignId) return alert("Please select a class.");
    if (!assignTeacher.trim()) return alert("Please enter the teacher's name.");
    setBusy(true);
    const { data, error } = await supabase.from("classes").update({ teacher: assignTeacher.trim() }).eq("id", assignId).select("id");
    setBusy(false);
    if (error) return alert("Could not assign the teacher: " + error.message);
    if (!data || data.length === 0) return alert("The teacher could not be saved. The database did not allow the update.");
    setModal(null);
    loadClasses();
  }

  // ---------- Filters ----------
  function applyFilters() {
    setGradeFilter(dGrade);
    setSectionFilter(dSection);
    setTeacherFilter(dTeacher);
    setStatusFilter(dStatus);
  }
  function resetFilters() {
    setSearch("");
    setGradeFilter("");
    setSectionFilter("");
    setTeacherFilter("");
    setStatusFilter("");
    setDGrade("");
    setDSection("");
    setDTeacher("");
    setDStatus("");
  }
  // the Grade box above the table changes the filter directly
  function changeTopGrade(v: string) {
    setGradeFilter(v);
    setDGrade(v);
  }

  const q = search.trim().toLowerCase();
  const filteredClasses = scoped.filter(
    (c) =>
      (!q || [c.name, c.grade, c.section, c.teacher].some((v) => String(v ?? "").toLowerCase().includes(q))) &&
      (!gradeFilter || c.grade === gradeFilter) &&
      (!sectionFilter || c.section === sectionFilter) &&
      (!teacherFilter || c.teacher === teacherFilter) &&
      (!statusFilter || c.status === statusFilter)
  );

  const uniqueGrades = GRADES.filter((g) => scoped.some((c) => c.grade === g));
  const uniqueSections = Array.from(new Set(scoped.map((c) => c.section))).filter(Boolean);
  const uniqueTeachers = Array.from(new Set(scoped.map((c) => c.teacher))).filter(Boolean);
  const teacherSuggestions = Array.from(
    new Set([
      ...teacherRows.filter((t) => !campusFilter || norm(t.campus) === norm(campusFilter)).map((t) => t.name),
      ...scoped.map((c) => c.teacher),
    ])
  )
    .filter(Boolean)
    .sort();

  // ---------- Pagination ----------
  const totalPages = Math.max(1, Math.ceil(filteredClasses.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filteredClasses.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const from = filteredClasses.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const to = Math.min(currentPage * PAGE_SIZE, filteredClasses.length);

  // ---------- Stats ----------
  const totalSections = new Set(scoped.map((c) => c.grade + "-" + c.section)).size;
  const newThisMonth = scoped.filter((c) => {
    if (!c.created_at || !now) return false;
    const d = new Date(c.created_at);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  }).length;
  const withTeacher = scoped.filter((c) => c.teacher && c.teacher.trim()).length;

  const stats = [
    { title: "Total Classes", value: scoped.length, sub: "Across all grades & sections", icon: GraduationCap, box: "border-sky-100 bg-sky-50/60", circle: "bg-blue-100 text-brand", subColor: "text-brand" },
    { title: "Total Sections", value: totalSections, sub: "Across all classes", icon: BookOpen, box: "border-emerald-100 bg-emerald-50/60", circle: "bg-emerald-100 text-emerald-600", subColor: "text-emerald-600" },
    { title: "New Classes", value: newThisMonth, sub: "Created this month", icon: UserPlus, box: "border-violet-100 bg-violet-50/60", circle: "bg-violet-100 text-violet-600", subColor: "text-violet-600" },
    { title: "Classes with Teacher", value: withTeacher, sub: "Teacher assigned", icon: UserCheck, box: "border-orange-100 bg-orange-50/60", circle: "bg-orange-100 text-orange-500", subColor: "text-orange-500" },
  ];

  // ---------- Class overview ----------
  const gradeCounts: Record<string, number> = {};
  scoped.forEach((c) => {
    gradeCounts[c.grade] = (gradeCounts[c.grade] || 0) + 1;
  });
  const gradeOverview = uniqueGrades.map((name, i) => ({
    name,
    count: gradeCounts[name] || 0,
    color: gradeColors[i % gradeColors.length],
  }));

  let acc = 0;
  const donutStyle = scoped.length
    ? `conic-gradient(${gradeOverview
        .map((g) => {
          const start = acc;
          acc += (g.count / scoped.length) * 100;
          return `${g.color} ${start}% ${acc}%`;
        })
        .join(", ")})`
    : "conic-gradient(#e2e8f0 0 100%)";

  return (
    <main className="flex flex-col gap-4 p-4">
      {/* Top bar */}
      <header className="flex h-12 items-center gap-4">
        <div className={field + " flex max-w-xl flex-1 items-center gap-2 bg-sky-50 py-3"}>
          <Search className="size-4 text-brand" />
          <input
            className="w-full bg-transparent outline-none"
            placeholder="Search classes by name, grade, section..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="ml-auto flex items-center gap-5">
          <Link href="/admissions" className="relative" aria-label="Pending admissions">
            <Bell className="size-5 text-navy" />
            {pendingApps > 0 && (
              <span className="absolute -right-2 -top-2 grid size-4 place-items-center rounded-full bg-red-500 text-[0.55rem] text-white">
                {pendingApps}
              </span>
            )}
          </Link>
          <div className="flex items-center gap-2">
            <div className="grid size-10 place-items-center rounded-full bg-navy text-white">
              {(profile?.fullName || "A").trim()[0]?.toUpperCase()}
            </div>
            <div className="leading-tight">
              <b className="text-sm text-navy">{profile?.fullName || "Admin"}</b>
              <small className="block text-xs text-muted">{isAdmin ? "Administrator" : "Campus Staff"}</small>
            </div>
          </div>
        </div>
      </header>

      {/* Title row */}
      <section className="flex items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-3 text-3xl font-bold text-navy">
            <GraduationCap className="size-9" /> Classes
          </h1>
          <p className="mt-1 text-sm text-muted">Manage and view all classes across branches and campuses.</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-4 text-xs text-muted">
            <span className="flex items-center gap-1.5">
              <Calendar className="size-4 text-brand" />
              {now ? now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : ""}
            </span>
            <span className="flex items-center gap-1.5">
              <Clock className="size-4 text-brand" />
              {now ? now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }) : ""}
            </span>
            <label className="flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-1.5 text-white">
              <Building2 className="size-4" />
              {isAdmin ? (
                <select className="bg-transparent text-xs font-medium outline-none" value={campusSel} onChange={(e) => setCampusSel(e.target.value)}>
                  <option value="" className="text-black">All Campuses</option>
                  <option value="Bader Colony Campus" className="text-black">Bader Colony Campus</option>
                  <option value="Mega Road Campus" className="text-black">Mega Road Campus</option>
                  <option value="Abbas Park Campus" className="text-black">Abbas Park Campus</option>
                </select>
              ) : (
                <span className="text-xs font-medium">{myCampus}</span>
              )}
            </label>
          </div>
          <div className="flex gap-2">
            <button type="button" className={btn} onClick={() => setModal("upload")}>Bulk Upload</button>
            <button type="button" className={btn} onClick={() => setModal("promote")}>Bulk Promotion</button>
            <button type="button" className={btn} onClick={exportClasses}>Export</button>
            <button type="button" className={btn} onClick={() => setModal("cards")}>ID Cards</button>
          </div>
        </div>
      </section>

      {/* Stats */}
      <section className="grid grid-cols-4 gap-4">
        {stats.map((s) => (
          <div key={s.title} className={"flex items-center gap-4 rounded-xl border px-5 py-4 shadow-sm " + s.box}>
            <div className={"grid size-14 shrink-0 place-items-center rounded-full " + s.circle}>
              <s.icon className="size-6" />
            </div>
            <div className="leading-tight">
              <h4 className="text-sm font-semibold text-navy">{s.title}</h4>
              <div className="text-3xl font-bold text-navy">{s.value}</div>
              <div className={"mt-0.5 flex items-center gap-1 text-[0.65rem] " + s.subColor}>
                <s.icon className="size-3" /> {s.sub}
              </div>
            </div>
          </div>
        ))}
      </section>

      {/* Classes list + right panel */}
      <section className="grid grid-cols-[2.4fr_1fr] gap-4">
        {/* Classes list */}
        <div className={card + " p-5"}>
          <div className="mb-4 flex items-center gap-3">
            <h3 className="mr-auto flex items-center gap-3 text-lg font-semibold text-navy">
              <GraduationCap className="size-6" /> Classes List
            </h3>
            <div className={field + " flex w-60 items-center gap-2"}>
              <Search className="size-3.5 text-brand" />
              <input className="w-full bg-transparent outline-none" placeholder="Search classes..." value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <select className={field + " w-36"} value={gradeFilter} onChange={(e) => changeTopGrade(e.target.value)}>
              <option value="">All Grades</option>
              {uniqueGrades.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>

          <table className="w-full text-left text-xs">
            <thead className="bg-blue-50">
              <tr>
                {["#", "Class Name", "Grade", "Section", "Teacher", "Students", "Status", "Actions"].map((h) => (
                  <th key={h} className="px-3 py-3 font-semibold text-navy">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pageRows.length === 0 && (
                <tr><td colSpan={8} className="p-4 text-center text-muted">No classes found.</td></tr>
              )}
              {pageRows.map((c, i) => (
                <tr key={c.id} className="border-b border-slate-100 text-muted">
                  <td className="px-3 py-3.5">{(currentPage - 1) * PAGE_SIZE + i + 1}</td>
                  <td className="px-3 py-3.5">
                    <div className="flex items-center gap-2">
                      <span className="grid size-7 place-items-center rounded-lg text-[0.65rem] font-bold text-white" style={{ background: c.color }}>
                        {c.code}
                      </span>
                      {c.name}
                    </div>
                  </td>
                  <td className="px-3 py-3.5">
                    <span className="grid size-6 place-items-center rounded-md text-[0.7rem] font-bold text-white" style={{ background: c.color || "#1a6dff" }}>
                      {gradeShort(c.grade)}
                    </span>
                  </td>
                  <td className="px-3 py-3.5">{c.section}</td>
                  <td className="px-3 py-3.5">
                    <div className="flex items-center gap-2">
                      <span className="grid size-6 place-items-center rounded-full bg-blue-100 text-[0.6rem] font-medium text-brand">{c.teacher?.[0] ?? "T"}</span>
                      {c.teacher || "Not assigned"}
                    </div>
                  </td>
                  <td className="px-3 py-3.5">
                    <span className="flex items-center gap-1.5">
                      <Users className="size-4 text-brand" /> {countOf(c)}
                    </span>
                  </td>
                  <td className="px-3 py-3.5">
                    <span className={"rounded-full px-2.5 py-0.5 " + (norm(c.status) === "active" ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600")}>{c.status}</span>
                  </td>
                  <td className="px-3 py-3.5">
                    <span className="flex items-center gap-4">
                      <Link href={`/classes/edit/${c.id}`} aria-label="Edit class">
                        <Pencil className="size-4 text-brand hover:opacity-70" />
                      </Link>
                      <button type="button" onClick={() => handleDelete(c)} aria-label="Delete class">
                        <Trash2 className="size-4 text-red-500 hover:opacity-70" />
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-4 flex items-center justify-between text-xs text-muted">
            <span>Showing {from}-{to} of {filteredClasses.length} classes</span>
            <div className="flex items-center gap-2">
              <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} className="grid size-8 place-items-center rounded-md border border-slate-200 disabled:opacity-40">
                <ChevronLeft className="size-4" />
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setPage(n)}
                  className={"grid size-8 place-items-center rounded-md border text-xs " + (n === currentPage ? "border-brand bg-brand text-white" : "border-slate-200 text-navy")}
                >
                  {n}
                </button>
              ))}
              <button type="button" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)} className="grid size-8 place-items-center rounded-md border border-slate-200 disabled:opacity-40">
                <ChevronRight className="size-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Right panel */}
        <div className="flex flex-col gap-4">
          {/* Quick Actions */}
          <div className={card}>
            <h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-navy">
              <Zap className="size-5 text-brand" /> Quick Actions
            </h3>
            <div className="grid grid-cols-2 gap-3">
              {quick.map((qk) => {
                const cls = "flex flex-col items-center justify-center gap-2 rounded-lg px-2 py-5 text-xs font-medium " + qk.cls;
                return qk.href ? (
                  <Link key={qk.name} href={qk.href} className={cls}>
                    <qk.icon className="size-6" />
                    {qk.name}
                  </Link>
                ) : (
                  <button key={qk.name} type="button" onClick={() => openAction(qk.action!)} className={cls}>
                    <qk.icon className="size-6" />
                    {qk.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Filter Classes */}
          <div className={card}>
            <h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-navy">
              <Filter className="size-5 text-brand" /> Filter Classes
            </h3>
            <div className="flex flex-col gap-3">
              <div>
                <label className="mb-1 block text-xs text-muted">Grade</label>
                <select className={field + " w-full"} value={dGrade} onChange={(e) => setDGrade(e.target.value)}>
                  <option value="">All Grades</option>
                  {uniqueGrades.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-muted">Section</label>
                <select className={field + " w-full"} value={dSection} onChange={(e) => setDSection(e.target.value)}>
                  <option value="">All Sections</option>
                  {uniqueSections.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-muted">Teacher</label>
                <select className={field + " w-full"} value={dTeacher} onChange={(e) => setDTeacher(e.target.value)}>
                  <option value="">All Teachers</option>
                  {uniqueTeachers.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-muted">Status</label>
                <select className={field + " w-full"} value={dStatus} onChange={(e) => setDStatus(e.target.value)}>
                  <option value="">All Status</option>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={resetFilters} className="flex-1 rounded-lg border border-slate-300 bg-white py-2 text-xs text-navy">Reset</button>
                <button type="button" onClick={applyFilters} className="flex-1 rounded-lg bg-brand py-2 text-xs text-white">Apply Filter</button>
              </div>
            </div>
          </div>

          {/* Class Overview */}
          <div className={card}>
            <h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-navy">
              <BarChart3 className="size-5 text-brand" /> Class Overview
            </h3>
            <div className="flex items-center justify-around">
              <div className="grid size-24 place-items-center rounded-full" style={{ background: donutStyle }}>
                <span className="grid size-16 place-content-center rounded-full bg-white text-center text-[0.55rem] text-muted">
                  Total Classes
                  <b className="text-base text-navy">{scoped.length}</b>
                </span>
              </div>
              <ul className="space-y-1.5 text-[0.65rem]">
                {gradeOverview.length === 0 && <li className="text-muted">No data.</li>}
                {gradeOverview.map((g) => (
                  <li key={g.name} className="flex items-center gap-2 text-muted">
                    <i className="inline-block size-2.5 rounded-full" style={{ background: g.color }} />
                    {g.name} <b className="ml-auto pl-3 text-navy">{g.count}</b>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {modal === "upload" && (
        <Modal title="Bulk Upload Classes" onClose={() => setModal(null)}>
          <p className="mb-3 text-xs text-muted">The CSV file should have these columns: <b>grade</b>, <b>section</b> (required), <b>teacher</b>, <b>academic_year</b> (optional). Classes that already exist are skipped. The classes are added to {campusFilter || "the campus you select at the top"}.</p>
          <button type="button" onClick={downloadTemplate} className={btn + " mb-3"}>Download template</button>
          <label className="flex cursor-pointer items-center justify-center rounded-lg bg-brand py-2.5 text-xs font-medium text-white">
            {busy ? "Uploading..." : "Choose CSV file"}
            <input
              type="file"
              accept=".csv"
              className="hidden"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) handleUpload(f);
              }}
            />
          </label>
        </Modal>
      )}

      {modal === "promote" && (
        <Modal title="Bulk Promotion" onClose={() => setModal(null)}>
          <div className="flex flex-col gap-3 text-xs">
            <div>
              <label className="mb-1 block text-muted">From class</label>
              <select className={field + " w-full"} value={fromGrade} onChange={(e) => { setFromGrade(e.target.value); setToGrade(""); }}>
                <option value="">Select class</option>
                {GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-muted">To class</label>
              <select className={field + " w-full"} value={toGrade} onChange={(e) => setToGrade(e.target.value)} disabled={!fromGrade}>
                <option value="">Select class</option>
                {nextGrades.map((g) => <option key={g} value={g}>{g}</option>)}
                <option value={PASS_OUT}>Pass Out (left the school)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-muted">Section</label>
              <select className={field + " w-full"} value={promoSection} onChange={(e) => setPromoSection(e.target.value)}>
                <option value="">All sections</option>
                {uniqueSections.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <p className="text-muted">Only <b>Active</b> students are promoted{campusFilter ? ` in ${campusFilter}` : ""}. The section stays the same.</p>
            <button type="button" onClick={runPromotion} disabled={busy} className="rounded-lg bg-brand py-2.5 font-medium text-white disabled:opacity-60">
              {busy ? "Promoting..." : "Promote Students"}
            </button>
          </div>
        </Modal>
      )}

      {modal === "cards" && (
        <Modal title="Student ID Cards" onClose={() => setModal(null)}>
          <div className="flex flex-col gap-3 text-xs">
            <div>
              <label className="mb-1 block text-muted">Class</label>
              <select className={field + " w-full"} value={cardGrade} onChange={(e) => setCardGrade(e.target.value)}>
                <option value="">Select class</option>
                {GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-muted">Section</label>
              <select className={field + " w-full"} value={cardSection} onChange={(e) => setCardSection(e.target.value)}>
                <option value="">All sections</option>
                {uniqueSections.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <button type="button" onClick={printCards} disabled={busy} className="rounded-lg bg-brand py-2.5 font-medium text-white disabled:opacity-60">
              {busy ? "Loading..." : "Print ID Cards"}
            </button>
          </div>
        </Modal>
      )}

      {modal === "sections" && (
        <Modal title="Manage Sections" onClose={() => setModal(null)}>
          <div className="flex flex-col gap-3 text-xs">
            <p className="text-muted">Add a new section (for example A, B or C) to a grade. It is created as a new class in {campusFilter || "the campus you select at the top"}.</p>
            <div>
              <label className="mb-1 block text-muted">Grade</label>
              <select className={field + " w-full"} value={secGrade} onChange={(e) => setSecGrade(e.target.value)}>
                <option value="">Select grade</option>
                {GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-muted">Section</label>
              <input className={field + " w-full"} placeholder="e.g. C" maxLength={3} value={secLetter} onChange={(e) => setSecLetter(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-muted">Teacher (optional)</label>
              <input className={field + " w-full"} list="teacher-suggestions" placeholder="Enter teacher name" value={secTeacher} onChange={(e) => setSecTeacher(e.target.value)} />
            </div>
            {secGrade && (
              <p className="rounded-lg bg-blue-50 px-3 py-2 text-muted">
                Existing sections of {secGrade}:{" "}
                <b className="text-navy">
                  {scoped.filter((c) => norm(normGrade(c.grade)) === norm(secGrade)).map((c) => c.section).sort().join(", ") || "none yet"}
                </b>
              </p>
            )}
            <button type="button" onClick={addSection} disabled={busy} className="rounded-lg bg-brand py-2.5 font-medium text-white disabled:opacity-60">
              {busy ? "Adding..." : "Add Section"}
            </button>
          </div>
        </Modal>
      )}

      {modal === "teacher" && (
        <Modal title="Assign Teacher" onClose={() => setModal(null)}>
          <div className="flex flex-col gap-3 text-xs">
            <div>
              <label className="mb-1 block text-muted">Class</label>
              <select className={field + " w-full"} value={assignId} onChange={(e) => pickAssignClass(e.target.value)}>
                <option value="">Select class</option>
                {assignOptions.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}{c.teacher ? ` (current: ${c.teacher})` : ""}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-muted">Teacher</label>
              <input className={field + " w-full"} list="teacher-suggestions" placeholder="Enter teacher name" value={assignTeacher} onChange={(e) => setAssignTeacher(e.target.value)} />
            </div>
            <button type="button" onClick={saveTeacher} disabled={busy} className="rounded-lg bg-brand py-2.5 font-medium text-white disabled:opacity-60">
              {busy ? "Saving..." : "Save Teacher"}
            </button>
          </div>
        </Modal>
      )}

      <datalist id="teacher-suggestions">
        {teacherSuggestions.map((t) => <option key={t} value={t} />)}
      </datalist>
    </main>
  );
}