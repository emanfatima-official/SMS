"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect, useRef, ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell,
  Search,
  Download,
  Printer,
  Building2,
  Calendar,
  Clock,
  Users,
  CheckCircle2,
  XCircle,
  Timer,
  BarChart3,
  Trophy,
  Zap,
  FileText,
  Plus,
  ClipboardEdit,
  ChevronRight,
  ChevronDown,
  Eye,
  Pencil,
  MoreVertical,
  Info,
  CalendarCheck,
  UserX,
  X,
  Lock,
} from "lucide-react";
import { campuses } from "@/components/campusData";
import { supabase } from "@/components/supabaseClient";
import { useProfile } from "@/components/profileContext";

// A student passes a subject when marks are at least this percentage. Change it here.
const PASS_PERCENT = 40;

interface Result {
  id: string;
  exam_name: string;
  session: string;
  campus: string;
  grade: string;
  section: string;
  roll_no: string;
  student_id: string;
  student_name: string;
  subject: string;
  obtained: number;
  total: number;
  absent: boolean;
  created_at: string;
}

interface Att {
  campus: string | null;
  grade: string | null;
  section: string | null;
  status: string;
}

const card = "rounded-xl bg-white p-4 shadow-sm";
const field = "rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none";
const barColors = ["#1a6dff", "#12c47a", "#9b4dff", "#f5a623", "#ff5c8a", "#06b6d4", "#64748b", "#ef4444"];
const avatarColors = ["#1a6dff", "#12c47a", "#f5a623", "#ef4444", "#9b4dff", "#0ea5e9", "#14b8a6", "#ec4899"];
const defaultSubjects = ["Mathematics", "Physics", "Chemistry", "English", "Urdu", "Computer Science", "Science"];
const campusList = campuses.filter((c) => c.name !== "All Campuses");

function toISO(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function sameText(a: unknown, b: unknown) {
  return String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
}
function gradeNumber(g: unknown): number {
  const n = parseInt(String(g ?? "").replace(/\D/g, ""), 10);
  return isNaN(n) ? 0 : n;
}
function pctOf(r: Result) {
  return r.total ? (r.obtained / r.total) * 100 : 0;
}
function statusOf(r: Result): "Passed" | "Failed" | "Absent" {
  if (r.absent) return "Absent";
  return pctOf(r) >= PASS_PERCENT ? "Passed" : "Failed";
}
function statusClass(s: string) {
  if (s === "Passed") return "bg-emerald-100 text-emerald-700";
  if (s === "Failed") return "bg-red-100 text-red-600";
  return "bg-sky-100 text-sky-700";
}
function studentKey(r: Result) {
  return `${r.roll_no}|${r.student_name}|${gradeNumber(r.grade)}`.toLowerCase();
}

function cval(row: any, keys: string[]) {
  for (const k of keys) if (row?.[k] !== undefined && row[k] !== null && String(row[k]).trim() !== "") return String(row[k]).trim();
  return "";
}
const classGrade = (row: any) => cval(row, ["grade", "class_name", "class", "name", "title"]).replace(/\D/g, "");
const classSection = (row: any) => cval(row, ["section", "section_name"]);
function ratio(n: number, total: number) {
  return total ? (n / total) * 100 : 0;
}
function currentSession() {
  const d = new Date();
  const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return `${y} - ${y + 1}`;
}
function esc(v: unknown) {
  return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
      <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-4 shadow-xl">
        <div className="mb-3 flex items-center">
          <h3 className="mr-auto text-sm font-semibold text-navy">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close">
            <X className="size-5 text-muted" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const emptyForm = () => ({
  exam_name: "",
  session: currentSession(),
  campus: "",
  grade: "",
  section: "",
  roll_no: "",
  student_name: "",
  subject: "",
  total_marks: "100",
  marks_obtained: "",
  is_absent: false,
});

export default function Examination() {
  const router = useRouter();
  const sessionSet = useRef(false);
  const tableRef = useRef<HTMLDivElement>(null);

  // Login ki pehchan: admin sab jagah edit kar sakta hai, campus wala sirf apne campus mein
  const { profile, isAdmin, campus: myCampus, ownsCampus } = useProfile();
  const displayName = profile?.fullName || "User";
  const roleLabel = isAdmin ? "Administrator" : "Campus Staff";

  const [results, setResults] = useState<Result[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [classRows, setClassRows] = useState<any[]>([]);
  const [attendance, setAttendance] = useState<Att[]>([]);
  const [pendingApps, setPendingApps] = useState(0);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState<Date | null>(null);

  // Shuru mein apna campus (admin ke liye All Campuses); dropdown sab ke liye khula hai
  const [campusSel, setCampusSel] = useState<string | null>(null);
  const campus = campusSel ?? myCampus;
  const viewOnly = !isAdmin && !sameText(campus, myCampus);

  const [session, setSession] = useState("");
  const [fClass, setFClass] = useState("");
  const [fSection, setFSection] = useState("");

  const [tClass, setTClass] = useState("");
  const [tSection, setTSection] = useState("");
  const [tSubject, setTSubject] = useState("");
  const [search, setSearch] = useState("");
  const [perPage, setPerPage] = useState(10);
  const [page, setPage] = useState(1);
  const [menuId, setMenuId] = useState<string | null>(null);

  const [modal, setModal] = useState<null | "view" | "form" | "card">(null);
  const [active, setActive] = useState<Result | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [cardKey, setCardKey] = useState("");
  const [busy, setBusy] = useState(false);

  async function loadData() {
    setLoading(true);
    const today = toISO(new Date());
    const [r, s, a, p, c] = await Promise.all([
      supabase.from("exam_results").select("*").order("created_at", { ascending: false }),
      supabase.from("students").select("*"),
      supabase.from("student_attendance").select("campus,grade,section,status").eq("att_date", today),
      supabase.from("applications").select("status"),
      supabase.from("classes").select("*"),
    ]);
    if (r.error) console.log(r.error);
    else {
      const list: Result[] = ((r.data || []) as any[]).map((x) => ({
        id: String(x.id),
        exam_name: x.exam_name || "",
        session: x.session || "",
        campus: x.campus || "",
        grade: x.grade || "",
        section: x.section || "",
        roll_no: x.roll_no || "",
        student_id: x.student_id ? String(x.student_id) : "",
        student_name: x.student_name || "",
        subject: x.subject || "",
        obtained: Number(x.marks_obtained) || 0,
        total: Number(x.total_marks) || 0,
        absent: !!x.is_absent,
        created_at: x.created_at || "",
      }));
      setResults(list);
      if (!sessionSet.current) {
        sessionSet.current = true;
        const sessions = Array.from(new Set(list.map((x) => x.session).filter(Boolean))).sort().reverse();
        if (sessions.length) setSession(sessions[0]);
      }
    }
    if (!s.error) setStudents(s.data || []);
    if (!c.error) setClassRows(c.data || []);
    if (!a.error) setAttendance((a.data || []) as Att[]);
    if (!p.error) setPendingApps((p.data || []).filter((x: any) => x.status === "Pending").length);
    setLoading(false);
  }

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    setPage(1);
  }, [campus, session, fClass, fSection, tClass, tSection, tSubject, search, perPage]);

  // ---------- Options ----------
  const sessionOptions = Array.from(new Set(results.map((r) => r.session).filter(Boolean))).sort().reverse();
  const classOptions = Array.from(new Set(classRows.map(classGrade).filter(Boolean))).sort((a, b) => Number(a) - Number(b));
  const sectionOptions = Array.from(new Set(classRows.map(classSection).filter(Boolean))).sort();
  const subjectOptions = Array.from(new Set([...defaultSubjects, ...results.map((r) => r.subject).filter(Boolean)])).sort();
  const studentNames = Array.from(new Set(students.map((s) => String(s.name ?? s.full_name ?? s.student_name ?? "")).filter(Boolean)));

  // ---------- Scoped data (top filters) ----------
  const scopedResults = results.filter(
    (r) =>
      (!campus || sameText(r.campus, campus)) &&
      (!session || r.session === session) &&
      (!fClass || gradeNumber(r.grade) === Number(fClass)) &&
      (!fSection || sameText(r.section, fSection))
  );
  const scopedStudents = students.filter(
    (s) =>
      (!campus || sameText(s.campus, campus)) &&
      (!fClass || gradeNumber(s.grade) === Number(fClass)) &&
      (!fSection || sameText(s.section, fSection))
  );
  const scopedAtt = attendance.filter(
    (a) =>
      (!campus || sameText(a.campus, campus)) &&
      (!fClass || gradeNumber(a.grade) === Number(fClass)) &&
      (!fSection || sameText(a.section, fSection))
  );

  // ---------- Top cards ----------
  const totalStudents = scopedStudents.length;
  const present = scopedAtt.filter((a) => a.status === "Present").length;
  const absentToday = scopedAtt.filter((a) => a.status === "Absent").length;
  const late = scopedAtt.filter((a) => a.status === "Late").length;
  const show = (n: number) => (loading ? "-" : n.toLocaleString());

  // ---------- Result summary (one status per student) ----------
  const perStudent = new Map<string, { fail: boolean; anyPresent: boolean }>();
  scopedResults.forEach((r) => {
    const k = studentKey(r);
    const cur = perStudent.get(k) || { fail: false, anyPresent: false };
    if (!r.absent) {
      cur.anyPresent = true;
      if (statusOf(r) === "Failed") cur.fail = true;
    }
    perStudent.set(k, cur);
  });
  const sumTotal = perStudent.size;
  let passed = 0;
  let failed = 0;
  let absentRes = 0;
  perStudent.forEach((v) => {
    if (!v.anyPresent) absentRes += 1;
    else if (v.fail) failed += 1;
    else passed += 1;
  });
  const pPass = ratio(passed, sumTotal);
  const pFail = ratio(failed, sumTotal);
  const donut = sumTotal
    ? `conic-gradient(#12a150 0 ${pPass}%, #ef4444 ${pPass}% ${pPass + pFail}%, #1a6dff ${pPass + pFail}% 100%)`
    : "#e2e8f0";

  // ---------- Subject averages ----------
  const subjMap = new Map<string, number[]>();
  scopedResults
    .filter((r) => !r.absent)
    .forEach((r) => {
      const list = subjMap.get(r.subject) || [];
      list.push(pctOf(r));
      subjMap.set(r.subject, list);
    });
  const subjects = Array.from(subjMap.entries())
    .map(([name, list]) => ({ name, avg: list.reduce((s, v) => s + v, 0) / list.length }))
    .sort((a, b) => a.name.localeCompare(b.name));

  // registration number (like F-4103) of a student, found by the student's real id
  const regMap = new Map(
    students.map((s) => [
      String(s.id),
      cval(s, ["registration_no", "reg_no", "registration_number", "admission_no", "admission_number", "reg_number"]),
    ])
  );
  const regOfResult = (r: Result) => regMap.get(r.student_id) || "-";

  // ---------- Recent results table ----------
  const q = search.trim().toLowerCase();
  const tableRows = scopedResults.filter(
    (r) =>
      (!tClass || gradeNumber(r.grade) === Number(tClass)) &&
      (!tSection || sameText(r.section, tSection)) &&
      (!tSubject || sameText(r.subject, tSubject)) &&
      (!q || [r.student_name, regOfResult(r), r.grade, r.subject].some((v) => v.toLowerCase().includes(q)))
  );
  const totalPages = Math.max(1, Math.ceil(tableRows.length / perPage));
  const currentPage = Math.min(page, totalPages);
  const pageRows = tableRows.slice((currentPage - 1) * perPage, currentPage * perPage);

  // ---------- Result card students ----------
  const cardStudents = Array.from(
    scopedResults.reduce((m, r) => m.set(studentKey(r), r), new Map<string, Result>()).entries()
  );

  // ---------- Actions ----------
  function openAdd() {
    setEditingId(null);
    setForm({ ...emptyForm(), campus: isAdmin ? campus : myCampus, session: session || currentSession() });
    setModal("form");
  }
  function openEdit(r: Result) {
    if (!ownsCampus(r.campus)) return alert("Aap sirf apne campus ke results badal sakte hain.");
    setMenuId(null);
    setEditingId(r.id);
    setForm({
      exam_name: r.exam_name,
      session: r.session,
      campus: r.campus,
      grade: String(gradeNumber(r.grade) || ""),
      section: r.section,
      roll_no: r.roll_no,
      student_name: r.student_name,
      subject: r.subject,
      total_marks: String(r.total),
      marks_obtained: String(r.obtained),
      is_absent: r.absent,
    });
    setModal("form");
  }

  async function saveResult() {
    if (!form.student_name.trim()) return alert("Student name is required.");
    if (!form.subject.trim()) return alert("Subject is required.");
    if (!form.campus) return alert("Please select a campus.");
    if (!ownsCampus(form.campus)) return alert("Aap sirf apne campus ke results add ya edit kar sakte hain.");
    if (!form.grade) return alert("Please select a class.");
    const total = Number(form.total_marks);
    const obtained = form.is_absent ? 0 : Number(form.marks_obtained);
    if (!total || total <= 0) return alert("Total marks must be greater than 0.");
    if (!form.is_absent && (form.marks_obtained === "" || isNaN(obtained) || obtained < 0 || obtained > total))
      return alert("Marks obtained must be between 0 and the total marks.");

    setBusy(true);
    const payload = {
      exam_name: form.exam_name.trim(),
      session: form.session.trim(),
      campus: form.campus,
      grade: "Grade " + form.grade,
      section: form.section.trim(),
      roll_no: form.roll_no.trim(),
      student_name: form.student_name.trim(),
      subject: form.subject.trim(),
      marks_obtained: obtained,
      total_marks: total,
      is_absent: form.is_absent,
    };
    const { error } = editingId
      ? await supabase.from("exam_results").update(payload).eq("id", editingId)
      : await supabase.from("exam_results").insert(payload);
    setBusy(false);
    if (error) return alert("Could not save: " + error.message);
    setModal(null);
    loadData();
  }

  async function deleteResult(r: Result) {
    setMenuId(null);
    if (!ownsCampus(r.campus)) return alert("Aap sirf apne campus ke results delete kar sakte hain.");
    if (!confirm(`Delete ${r.subject} result of "${r.student_name}"? This cannot be undone.`)) return;
    const { error } = await supabase.from("exam_results").delete().eq("id", r.id);
    if (error) return alert("Could not delete: " + error.message);
    loadData();
  }

  function exportCSV() {
    if (tableRows.length === 0) return alert("There are no results to export.");
    const q2 = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const header = ["Student ID", "Student Name", "Class", "Section", "Subject", "Exam", "Marks Obtained", "Total Marks", "Percentage", "Status", "Campus", "Session"];
    const lines = tableRows.map((r) =>
      [regOfResult(r), r.student_name, r.grade, r.section, r.subject, r.exam_name, r.absent ? "" : r.obtained, r.total, r.absent ? "" : pctOf(r).toFixed(1) + "%", statusOf(r), r.campus, r.session]
        .map(q2)
        .join(",")
    );
    const blob = new Blob([[header.map(q2).join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "results.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function printCard() {
    const entry = cardStudents.find(([k]) => k === cardKey);
    if (!entry) return alert("Please select a student.");
    const rep = entry[1];
    const rows = scopedResults.filter((r) => studentKey(r) === cardKey);
    const obtained = rows.reduce((s, r) => s + (r.absent ? 0 : r.obtained), 0);
    const total = rows.reduce((s, r) => s + r.total, 0);
    const percent = total ? (obtained / total) * 100 : 0;
    const overall = rows.every((r) => r.absent) ? "Absent" : rows.some((r) => statusOf(r) === "Failed") ? "Failed" : "Passed";
    const w = window.open("", "_blank");
    if (!w) return alert("Please allow pop-ups to print the result card.");
    w.document.write(`<html><head><title>Result Card</title><style>
      body{font-family:Arial,sans-serif;padding:24px;max-width:700px;margin:auto}
      h1{text-align:center;color:#0b3fa8;margin:0}h3{text-align:center;margin:4px 0 16px}
      table{width:100%;border-collapse:collapse;margin-top:12px}
      th,td{border:1px solid #999;padding:8px;text-align:left;font-size:13px}th{background:#e8f0ff}
      .i{display:flex;flex-wrap:wrap;gap:6px 24px;font-size:13px}
    </style></head><body>
      <h1>Muslim Model High School Pattoki</h1><h3>Result Card ${esc(rep.session)}</h3>
      <div class="i"><span><b>Name:</b> ${esc(rep.student_name)}</span><span><b>Roll No:</b> ${esc(rep.roll_no || "-")}</span>
      <span><b>Class:</b> ${esc(rep.grade)} ${esc(rep.section)}</span><span><b>Campus:</b> ${esc(rep.campus)}</span></div>
      <table><tr><th>Subject</th><th>Obtained</th><th>Total</th><th>%</th><th>Status</th></tr>
      ${rows.map((r) => `<tr><td>${esc(r.subject)}</td><td>${r.absent ? "-" : r.obtained}</td><td>${r.total}</td><td>${r.absent ? "-" : pctOf(r).toFixed(1) + "%"}</td><td>${statusOf(r)}</td></tr>`).join("")}
      <tr><th>Total</th><th>${obtained}</th><th>${total}</th><th>${percent.toFixed(1)}%</th><th>${overall}</th></tr></table>
    </body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  }

  const topCards = [
    { title: "Total Students", value: show(totalStudents), sub: "Across selected classes", icon: Users, box: "bg-white", ring: "bg-sky-100 text-brand", text: "text-navy", subColor: "text-brand" },
    { title: "Present Today", value: show(present), sub: ratio(present, totalStudents).toFixed(1) + "% of total", icon: CheckCircle2, box: "bg-emerald-50", ring: "bg-emerald-500 text-white", text: "text-emerald-700", subColor: "text-emerald-600" },
    { title: "Absent Today", value: show(absentToday), sub: ratio(absentToday, totalStudents).toFixed(1) + "% of total", icon: XCircle, box: "bg-red-50", ring: "bg-red-500 text-white", text: "text-red-600", subColor: "text-red-500" },
    { title: "Late Today", value: show(late), sub: ratio(late, totalStudents).toFixed(1) + "% of total", icon: Timer, box: "bg-amber-50", ring: "bg-amber-400 text-white", text: "text-amber-600", subColor: "text-amber-500" },
  ];

  const quick = [
    { name: "Generate Result Card", icon: FileText, cls: "bg-sky-50 text-brand", onClick: () => router.push("/examinations/result-card") },
    { name: "Create Exam", icon: Plus, cls: "bg-emerald-50 text-emerald-700", onClick: () => router.push("/examinations/create") },
    { name: "Manage Marks", icon: ClipboardEdit, cls: "bg-violet-50 text-violet-700", onClick: () => router.push("/examinations/marks") },
    { name: "Download Report", icon: Download, cls: "bg-sky-50 text-brand", onClick: exportCSV, note: "Export results report" },
  ];

  return (
    <main className="flex flex-col gap-3 p-4">
      {/* Top bar */}
      <header className="flex h-12 items-center gap-4">
        <div className={field + " flex max-w-xl flex-1 items-center gap-2 rounded-full bg-sky-50 py-2.5"}>
          <Search className="size-4 text-muted" />
          <input className="w-full bg-transparent outline-none" placeholder="Search here..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="ml-auto flex items-center gap-4">
          <Link href="/admissions" className="relative" aria-label="Pending admissions">
            <Bell className="size-5 text-navy" />
            {pendingApps > 0 && <span className="absolute -right-2 -top-2 grid size-4 place-items-center rounded-full bg-red-500 text-[0.55rem] text-white">{pendingApps}</span>}
          </Link>
          <div className="flex items-center gap-2">
            <div className="grid size-10 place-items-center rounded-full bg-navy text-white">{displayName.trim()[0]?.toUpperCase() || "U"}</div>
            <div className="leading-tight">
              <b className="text-sm text-navy">{displayName}</b>
              <small className="block text-xs text-muted">{roleLabel}</small>
            </div>
          </div>
        </div>
      </header>

      {/* Title row */}
      <section className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs text-brand">Academics / Examination</p>
          <h1 className="text-3xl font-bold text-navy">Examination &amp; Result Dashboard</h1>
          <p className="text-sm text-muted">View and manage exam results, track academic performance and analyze student progress.</p>
        </div>
        <div className="flex flex-col items-end gap-2.5 text-xs">
          <div className="flex items-center gap-4 text-[0.7rem] text-brand">
            <span className="flex items-center gap-1.5"><Calendar className="size-4" />{now ? now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : ""}</span>
            <span className="flex items-center gap-1.5"><Clock className="size-4" />{now ? now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }) : ""}</span>
            <label className="relative flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-white shadow-sm">
              <Building2 className="size-4" />
              <select className="min-w-36 cursor-pointer appearance-none bg-transparent pr-6 text-xs font-semibold text-white outline-none" value={campus} onChange={(e) => setCampusSel(e.target.value)}>
                <option value="" className="text-navy">All Campuses</option>
                {campusList.map((c) => <option key={c.name} value={c.name} className="text-navy">{c.name}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 size-4" />
            </label>
          </div>
          <div className="flex items-center gap-2">
            <label className={field + " flex items-center gap-1 bg-white py-2 text-navy"}>
              <Calendar className="size-4 text-brand" />
              <select className="bg-transparent outline-none" value={session} onChange={(e) => setSession(e.target.value)}>
                <option value="">All Sessions</option>
                {sessionOptions.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <button type="button" onClick={exportCSV} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-brand shadow-sm">
              <Download className="size-4" /> Export
            </button>
            <button type="button" onClick={() => window.print()} className="flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-xs font-medium text-white">
              <Printer className="size-4" /> Print
            </button>
          </div>
        </div>
      </section>

      {/* Doosre campus ka data: sirf dekhne ke liye */}
      {viewOnly && (
        <div className="flex items-center gap-2 rounded-lg bg-amber-50 px-4 py-2 text-xs text-amber-700">
          <Lock className="size-4 shrink-0" />
          <span>
            {campus || "All Campuses"} ka data dikh raha hai. Tabdeeli sirf apne campus ({myCampus || "-"}) ke results mein ho sakti hai.
          </span>
        </div>
      )}

      {/* Class + section filters */}
      <section className="grid grid-cols-2 gap-3">
        <select className={field + " w-full bg-white py-2.5 text-sm font-medium text-navy"} value={fClass} onChange={(e) => setFClass(e.target.value)}>
          <option value="">All Classes</option>
          {classOptions.map((g) => <option key={g} value={g}>Class {g}</option>)}
        </select>
        <select className={field + " w-full bg-white py-2.5 text-sm font-medium text-navy"} value={fSection} onChange={(e) => setFSection(e.target.value)}>
          <option value="">All Section</option>
          {sectionOptions.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </section>

      {/* Top cards */}
      <section className="grid grid-cols-4 gap-3">
        {topCards.map((c) => (
          <div key={c.title} className={"flex items-center gap-4 rounded-xl p-4 shadow-sm " + c.box}>
            <div className={"grid size-14 shrink-0 place-items-center rounded-full " + c.ring}>
              <c.icon className="size-7" />
            </div>
            <div className="flex-1">
              <h4 className={"text-sm font-semibold " + c.text}>{c.title}</h4>
              <div className="text-3xl font-bold text-navy">{c.value}</div>
              <div className={"text-xs " + c.subColor}>{c.sub}</div>
            </div>
            <ChevronRight className="size-4 text-muted" />
          </div>
        ))}
      </section>

      <section className="grid grid-cols-[2.4fr_1fr] gap-3">
        {/* Left column */}
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            {/* Result summary */}
            <div className={card}>
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy"><Users className="size-4 text-brand" /> Class-wise Result Summary</h3>
              <div className="flex items-center justify-around">
                <div className="grid size-36 shrink-0 place-items-center rounded-full" style={{ background: donut }}>
                  <span className="grid size-24 place-content-center rounded-full bg-white text-center text-[0.6rem] text-muted">
                    <b className="text-2xl text-navy">{sumTotal}</b>
                    Total Students
                  </span>
                </div>
                <ul className="space-y-3 text-xs">
                  {[
                    { n: "Passed", v: passed, c: "#12a150" },
                    { n: "Failed", v: failed, c: "#ef4444" },
                    { n: "Absent", v: absentRes, c: "#1a6dff" },
                  ].map((x) => (
                    <li key={x.n} className="flex items-center gap-2">
                      <i className="size-3 rounded-full" style={{ background: x.c }} />
                      <span className="w-12 text-navy">{x.n}</span>
                      <b className="w-8 text-right text-navy">{x.v}</b>
                      <span className="text-muted">({ratio(x.v, sumTotal).toFixed(0)}%)</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Subject averages */}
            <div className={card}>
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy"><BarChart3 className="size-4 text-brand" /> Subject-wise Average Marks</h3>
              <div className="flex flex-col gap-2.5">
                {subjects.length === 0 && <p className="py-6 text-center text-xs text-muted">No marks entered yet.</p>}
                {subjects.map((s, i) => (
                  <div key={s.name} className="flex items-center gap-3 text-xs">
                    <span className="w-28 shrink-0 text-brand">{s.name}</span>
                    <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                      <div className="h-full rounded-full" style={{ width: s.avg + "%", background: barColors[i % barColors.length] }} />
                    </div>
                    <span className="w-10 text-right text-muted">{s.avg.toFixed(0)}%</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Recent results */}
          <div className={card} ref={tableRef}>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <h3 className="mr-auto flex items-center gap-2 text-base font-semibold text-navy"><Trophy className="size-5 text-brand" /> Recent Results ({tableRows.length})</h3>
              <select className={field} value={tClass} onChange={(e) => setTClass(e.target.value)}>
                <option value="">All Class</option>
                {Array.from({ length: 10 }, (_, i) => <option key={i} value={i + 1}>Class {i + 1}</option>)}
              </select>
              <select className={field} value={tSection} onChange={(e) => setTSection(e.target.value)}>
                <option value="">All Section</option>
                {sectionOptions.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <select className={field} value={tSubject} onChange={(e) => setTSubject(e.target.value)}>
                <option value="">All Subjects</option>
                {subjectOptions.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <div className={field + " flex w-56 items-center gap-2"}>
                <Search className="size-3.5 text-brand" />
                <input className="w-full bg-transparent outline-none" placeholder="Search by Name, Student ID, or Class..." value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
            </div>

            <table className="w-full text-left text-xs">
              <thead className="bg-blue-50">
                <tr>
                  {["Sr.#", "Student ID", "Student Name", "Class", "Section", "Subject", "Marks Obtained", "Total Marks", "Status", "Action"].map((h) => (
                    <th key={h} className="p-2 font-semibold text-navy">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading && <tr><td colSpan={10} className="p-4 text-center text-muted">Loading...</td></tr>}
                {!loading && pageRows.length === 0 && <tr><td colSpan={10} className="p-4 text-center text-muted">No results found. Use Create Exam to add marks.</td></tr>}
                {pageRows.map((r, i) => {
                  const st = statusOf(r);
                  const canEdit = ownsCampus(r.campus);
                  return (
                    <tr key={r.id} className="border-b border-slate-100">
                      <td className="p-2">{(currentPage - 1) * perPage + i + 1}.</td>
                      <td className="p-2 text-muted">{regOfResult(r)}</td>
                      <td className="p-2">
                        <div className="flex items-center gap-2 text-navy">
                          <span className="grid size-6 place-items-center rounded-full text-[0.6rem] font-bold text-white" style={{ background: avatarColors[(r.student_name.charCodeAt(0) || 0) % avatarColors.length] }}>
                            {r.student_name.trim()[0]?.toUpperCase() || "S"}
                          </span>
                          {r.student_name}
                        </div>
                      </td>
                      <td className="p-2">{r.grade || "-"}</td>
                      <td className="p-2">{r.section || "-"}</td>
                      <td className="p-2">{r.subject}</td>
                      <td className="p-2">{r.absent ? "Absent" : `${r.obtained} / ${r.total}`}</td>
                      <td className={"p-2 " + (st === "Failed" ? "text-red-500" : "")}>{r.absent ? "-" : pctOf(r).toFixed(0) + "%"}</td>
                      <td className="p-2"><span className={"rounded-full px-3 py-1 " + statusClass(st)}>{st}</span></td>
                      <td className="relative p-2">
                        <span className="flex items-center gap-2 text-brand">
                          <button type="button" onClick={() => { setActive(r); setModal("view"); }} aria-label="View result"><Eye className="size-4" /></button>
                          {canEdit ? (
                            <>
                              <button type="button" onClick={() => openEdit(r)} aria-label="Edit result"><Pencil className="size-4" /></button>
                              <button type="button" onClick={() => setMenuId(menuId === r.id ? null : r.id)} aria-label="More actions"><MoreVertical className="size-4 text-muted" /></button>
                            </>
                          ) : (
                            <span title="Sirf dekhne ke liye (doosre campus ka record)"><Lock className="size-3.5 text-slate-300" /></span>
                          )}
                        </span>
                        {canEdit && menuId === r.id && (
                          <>
                            <div className="fixed inset-0 z-10" onClick={() => setMenuId(null)} />
                            <div className="absolute right-2 top-8 z-20 w-36 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                              <button type="button" onClick={() => deleteResult(r)} className="block w-full px-3 py-1.5 text-left text-xs text-red-500 hover:bg-red-50">Delete result</button>
                            </div>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="mt-3 flex items-center justify-between text-xs text-muted">
              <div className="flex items-center gap-4">
                <span className="flex items-center gap-2">
                  <Info className="size-4 text-brand" />
                  Showing {tableRows.length === 0 ? 0 : (currentPage - 1) * perPage + 1} - {Math.min(currentPage * perPage, tableRows.length)} of {tableRows.length} results
                </span>
                <span className="flex items-center gap-2">
                  Rows per page
                  <select className={field} value={perPage} onChange={(e) => setPerPage(Number(e.target.value))}>
                    {[5, 10, 20, 50].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} className="rounded-lg border border-slate-300 px-2.5 py-1 disabled:opacity-40">‹</button>
                {Array.from({ length: totalPages }, (_, i) => i + 1)
                  .filter((n) => n === 1 || n === totalPages || Math.abs(n - currentPage) <= 1)
                  .map((n, i, arr) => (
                    <span key={n} className="flex items-center gap-1">
                      {i > 0 && n - arr[i - 1] > 1 && <span>...</span>}
                      <button type="button" onClick={() => setPage(n)} className={"rounded-lg border px-2.5 py-1 " + (n === currentPage ? "border-brand bg-brand text-white" : "border-slate-300 text-navy")}>{n}</button>
                    </span>
                  ))}
                <button type="button" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)} className="rounded-lg border border-slate-300 px-2.5 py-1 disabled:opacity-40">›</button>
              </div>
            </div>
          </div>
        </div>

        {/* Right column */}
        <div className="flex flex-col gap-3">
          <div className={card}>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy"><Zap className="size-4 text-brand" /> Quick Actions</h3>
            <div className="flex flex-col gap-2.5">
              {quick.map((x) => (
                <button key={x.name} type="button" onClick={x.onClick} className={"flex items-center gap-3 rounded-lg px-3 py-3 text-left text-xs font-medium hover:opacity-80 " + x.cls}>
                  <span className="grid size-9 place-items-center rounded-lg bg-white/70"><x.icon className="size-5" /></span>
                  <span className="flex-1">
                    {x.name}
                    {x.note && <small className="block text-[0.65rem] font-normal text-muted">{x.note}</small>}
                  </span>
                  <ChevronRight className="size-4" />
                </button>
              ))}
            </div>
          </div>

          <div className={card}>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy"><CalendarCheck className="size-4 text-brand" /> Today&apos;s Attendance</h3>
            <div className="flex flex-col gap-2.5">
              {[
                { n: "Present", note: "Update daily attendance", v: present, cls: "bg-emerald-50 text-emerald-700", icon: CalendarCheck },
                { n: "Absent", note: "View detailed reports", v: absentToday, cls: "bg-red-50 text-red-600", icon: UserX },
                { n: "Late", note: "View detailed attendances", v: late, cls: "bg-amber-50 text-amber-600", icon: Timer },
              ].map((x) => (
                <Link key={x.n} href="/attendance" className={"flex items-center gap-3 rounded-lg px-3 py-3 text-xs hover:opacity-80 " + x.cls}>
                  <span className="grid size-10 place-items-center rounded-full bg-white/70"><x.icon className="size-5" /></span>
                  <span className="flex-1">
                    <b className="block text-sm">{x.n}</b>
                    <small className="text-[0.65rem] opacity-80">{x.note}</small>
                  </span>
                  <b className="text-xl">{show(x.v)}</b>
                </Link>
              ))}
            </div>
            {!loading && attendance.length === 0 && <p className="mt-2 text-[0.65rem] text-muted">No attendance has been marked today.</p>}
          </div>
        </div>
      </section>

      {/* View result */}
      {modal === "view" && active && (
        <Modal title="Result Details" onClose={() => setModal(null)}>
          <div className="flex flex-col text-xs">
            {[
              ["Student", active.student_name],
              ["Student ID", regOfResult(active)],
              ["Class", `${active.grade} ${active.section}`],
              ["Subject", active.subject],
              ["Exam", active.exam_name || "-"],
              ["Marks", active.absent ? "Absent" : `${active.obtained} / ${active.total} (${pctOf(active).toFixed(1)}%)`],
              ["Status", statusOf(active)],
              ["Campus", active.campus || "-"],
              ["Session", active.session || "-"],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 border-b border-slate-100 py-2 last:border-0">
                <span className="text-muted">{k}</span>
                <b className="text-right text-navy">{v}</b>
              </div>
            ))}
          </div>
          {ownsCampus(active.campus) && (
            <div className="mt-4 flex justify-end">
              <button type="button" onClick={() => openEdit(active)} className="rounded-lg bg-brand px-4 py-1.5 text-xs text-white">Edit</button>
            </div>
          )}
        </Modal>
      )}

      {/* Create / edit */}
      {modal === "form" && (
        <Modal title={editingId ? "Edit Marks" : "Create Exam / Add Marks"} onClose={() => setModal(null)}>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="mb-1 block font-medium text-navy">Exam Name</label>
              <input className={field + " w-full"} placeholder="e.g. Mid Term" value={form.exam_name} onChange={(e) => setForm({ ...form, exam_name: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Session</label>
              <input className={field + " w-full"} value={form.session} onChange={(e) => setForm({ ...form, session: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Campus *</label>
              <select className={field + " w-full disabled:bg-slate-100"} value={form.campus} disabled={!isAdmin} onChange={(e) => setForm({ ...form, campus: e.target.value })}>
                <option value="">Select campus</option>
                {campusList.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block font-medium text-navy">Class *</label>
                <select className={field + " w-full"} value={form.grade} onChange={(e) => setForm({ ...form, grade: e.target.value })}>
                  <option value="">Class</option>
                  {Array.from({ length: 10 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-navy">Section</label>
                <input className={field + " w-full"} list="exam-sections" value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} />
                <datalist id="exam-sections">{sectionOptions.map((s) => <option key={s} value={s} />)}</datalist>
              </div>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Roll No.</label>
              <input className={field + " w-full"} value={form.roll_no} onChange={(e) => setForm({ ...form, roll_no: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Student Name *</label>
              <input className={field + " w-full"} list="exam-students" value={form.student_name} onChange={(e) => setForm({ ...form, student_name: e.target.value })} />
              <datalist id="exam-students">{studentNames.map((n) => <option key={n} value={n} />)}</datalist>
            </div>
            <div className="col-span-2">
              <label className="mb-1 block font-medium text-navy">Subject *</label>
              <input className={field + " w-full"} list="exam-subjects" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
              <datalist id="exam-subjects">{subjectOptions.map((s) => <option key={s} value={s} />)}</datalist>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Total Marks *</label>
              <input type="number" min="1" className={field + " w-full"} value={form.total_marks} onChange={(e) => setForm({ ...form, total_marks: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Marks Obtained *</label>
              <input type="number" min="0" disabled={form.is_absent} className={field + " w-full disabled:bg-slate-100"} value={form.is_absent ? "" : form.marks_obtained} onChange={(e) => setForm({ ...form, marks_obtained: e.target.value })} />
            </div>
            <label className="col-span-2 flex items-center gap-2 text-navy">
              <input type="checkbox" checked={form.is_absent} onChange={(e) => setForm({ ...form, is_absent: e.target.checked })} />
              Student was absent in this exam
            </label>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setModal(null)} className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs text-navy">Cancel</button>
            <button type="button" onClick={saveResult} disabled={busy} className="rounded-lg bg-brand px-4 py-1.5 text-xs text-white disabled:opacity-60">
              {busy ? "Saving..." : editingId ? "Save Changes" : "Save Marks"}
            </button>
          </div>
        </Modal>
      )}

      {/* Result card */}
      {modal === "card" && (
        <Modal title="Generate Result Card" onClose={() => setModal(null)}>
          {cardStudents.length === 0 ? (
            <p className="text-xs text-muted">There are no results for the selected filters yet.</p>
          ) : (
            <div className="text-xs">
              <label className="mb-1 block font-medium text-navy">Select student</label>
              <select className={field + " w-full"} value={cardKey} onChange={(e) => setCardKey(e.target.value)}>
                {cardStudents.map(([k, r]) => (
                  <option key={k} value={k}>{r.student_name} ({r.grade} {r.section}{r.roll_no ? ", Roll " + r.roll_no : ""})</option>
                ))}
              </select>
            </div>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setModal(null)} className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs text-navy">Cancel</button>
            <button type="button" onClick={printCard} disabled={cardStudents.length === 0} className="rounded-lg bg-brand px-4 py-1.5 text-xs text-white disabled:opacity-60">Print Result Card</button>
          </div>
        </Modal>
      )}
    </main>
  );
}