"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect, useRef, ReactNode } from "react";
import Link from "next/link";
import * as XLSX from "xlsx";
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
// class key: "Grade 3" -> "3", "P.G" -> "pg", "Nursery" -> "nursery"
const ckey = (v: unknown) => {
  const t = String(v ?? "").trim().toLowerCase().replace(/^(grade|class)\s*/, "").replace(/[^a-z0-9]/g, "");
  return /^\d+(st|nd|rd|th)?$/.test(t) ? t.replace(/\D/g, "") : t;
};
const isNumKey = (k: string) => /^\d+$/.test(k);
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
  return `${r.roll_no}|${r.student_name}|${ckey(r.grade)}`.toLowerCase();
}

function cval(row: any, keys: string[]) {
  for (const k of keys) if (row?.[k] !== undefined && row[k] !== null && String(row[k]).trim() !== "") return String(row[k]).trim();
  return "";
}
const classGrade = (row: any) => cval(row, ["grade", "class_name", "class", "name", "title"]).replace(/\D/g, "");
const classRaw = (row: any) => cval(row, ["grade", "class_name", "class", "name", "title"]);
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

function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
      <div className={"max-h-[85vh] w-full overflow-y-auto rounded-xl bg-white p-4 shadow-xl " + (wide ? "max-w-4xl" : "max-w-lg")}>        <div className="mb-3 flex items-center">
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
  // the admin and the All-Campuses account may look at and change every campus
  const seeAll = isAdmin || (!!profile && (!myCampus || /^all\b/i.test(myCampus)));

  const [results, setResults] = useState<Result[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [classRows, setClassRows] = useState<any[]>([]);
    const [examRows, setExamRows] = useState<any[]>([]);
  const [attendance, setAttendance] = useState<Att[]>([]);
  const [pendingApps, setPendingApps] = useState(0);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState<Date | null>(null);

  // Shuru mein apna campus (admin ke liye All Campuses); dropdown sab ke liye khula hai
  const [campusSel, setCampusSel] = useState<string | null>(null);
  const campus = campusSel ?? (seeAll ? "" : myCampus);
  const viewOnly = !seeAll && !sameText(campus, myCampus);

  const [session, setSession] = useState("");
  const [fClass, setFClass] = useState("");
  const [fSection, setFSection] = useState("");

  const [tClass, setTClass] = useState("");
  const [tSection, setTSection] = useState("");
  const [tSubject, setTSubject] = useState("");
  const [search, setSearch] = useState("");
  const [perPageInput, setPerPageInput] = useState("10");
  const perPage = Math.max(1, Math.min(1000, parseInt(perPageInput, 10) || 10));
  const [page, setPage] = useState(1);
  const [menuId, setMenuId] = useState<string | null>(null);

 const [modal, setModal] = useState<null | "view" | "form" | "card" | "report" | "stat">(null);
  const [active, setActive] = useState<Result | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [cardKey, setCardKey] = useState("");
    const [rCampus, setRCampus] = useState("");
  const [rSession, setRSession] = useState("");
  const [rClass, setRClass] = useState("");
  const [rSection, setRSection] = useState("");
  const [statKind, setStatKind] = useState<"published" | "pending" | "appeared" | "absent">("published");
  const [busy, setBusy] = useState(false);

  async function loadData() {
    setLoading(true);
    const today = toISO(new Date());
        const [r, s, a, p, c, ex] = await Promise.all([
      supabase.from("exam_results").select("*").order("created_at", { ascending: false }),
      supabase.from("students").select("*"),
      supabase.from("student_attendance").select("campus,grade,section,status").eq("att_date", today),
      supabase.from("applications").select("status"),
            supabase.from("classes").select("*"),
      supabase.from("exams").select("*"),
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
        if (!ex.error) setExamRows(ex.data || []);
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
  // only the classes and sections that really exist in the selected campus
  const inSelectedCampus = (c: any) => !campus || sameText(c.campus, campus);
  const campusClassRows = classRows.filter(inSelectedCampus);
  const campusStudentRows = students.filter(inSelectedCampus);
  const classLabelMap = new Map<string, string>();
  [...campusClassRows.map(classRaw), ...campusStudentRows.map((s) => String(s.grade ?? "")), ...results.filter(inSelectedCampus).map((r) => r.grade)].forEach((raw) => {
    const k = ckey(raw);
    if (k && !classLabelMap.has(k)) classLabelMap.set(k, isNumKey(k) ? "Class " + k : String(raw).trim().replace(/^(grade|class)\s*/i, ""));
  });
  // P.G, Nursery etc. first, numbered classes after
  const classOptions = Array.from(classLabelMap.entries()).sort((a, b) => {
    const na = isNumKey(a[0]);
    const nb = isNumKey(b[0]);
    if (na && nb) return Number(a[0]) - Number(b[0]);
    if (na !== nb) return na ? 1 : -1;
    return a[0].localeCompare(b[0]);
  });
  const sectionOptions = Array.from(
    new Set(
      [
        ...campusClassRows.filter((c) => !fClass || ckey(classRaw(c)) === fClass).map(classSection),
        ...campusStudentRows.filter((s) => !fClass || ckey(s.grade) === fClass).map((s) => String(s.section ?? "").trim()),
      ].filter(Boolean)
    )
  ).sort();
  const subjectOptions = Array.from(new Set([...defaultSubjects, ...results.map((r) => r.subject).filter(Boolean)])).sort();
  const studentNames = Array.from(new Set(students.map((s) => String(s.name ?? s.full_name ?? s.student_name ?? "")).filter(Boolean)));

  // ---------- Scoped data (top filters) ----------
  const scopedResults = results.filter(
    (r) =>
      (!campus || sameText(r.campus, campus)) &&
      (!session || r.session === session) &&
      (!fClass || ckey(r.grade) === fClass) &&
      (!fSection || sameText(r.section, fSection))
  );
  const scopedStudents = students.filter(
    (s) =>
      (!campus || sameText(s.campus, campus)) &&
      (!fClass || ckey(s.grade) === fClass) &&
      (!fSection || sameText(s.section, fSection))
  );
  const scopedAtt = attendance.filter(
    (a) =>
      (!campus || sameText(a.campus, campus)) &&
      (!fClass || ckey(a.grade) === fClass) &&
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
      (!tClass || ckey(r.grade) === tClass) &&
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
    setForm({ ...emptyForm(), campus: seeAll ? campus : myCampus, session: session || currentSession() });
    setModal("form");
  }
  function openEdit(r: Result) {
    if (!ownsCampus(r.campus))return alert("You can only edit results from your own campus.");
    setMenuId(null);
    setEditingId(r.id);
    setForm({
      exam_name: r.exam_name,
      session: r.session,
      campus: r.campus,
      grade: ckey(r.grade),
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
    if (!ownsCampus(form.campus))return alert("You can only add or edit results for your own campus.");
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
            grade: isNumKey(form.grade) ? "Grade " + form.grade : classLabelMap.get(form.grade) ?? form.grade,
      section: form.section.trim(),
      roll_no: form.roll_no.trim(),
      student_name: form.student_name.trim(),
      subject: form.subject.trim(),
      marks_obtained: obtained,
      total_marks: total,
      is_absent: form.is_absent,
    };
    const { data: saved, error } = editingId
      ? await supabase.from("exam_results").update(payload).eq("id", editingId).select("id")
      : await supabase.from("exam_results").insert(payload).select("id");
    setBusy(false);
    if (error) return alert("Could not save: " + error.message);
    if (!saved || saved.length === 0) return alert("Not saved: the database did not allow this change (permission / RLS).");
    setModal(null);
    loadData();
  }

  async function deleteResult(r: Result) {
    setMenuId(null);
    if (!ownsCampus(r.campus)) return alert("You can only delete results from your own campus.");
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
  // ---------- Exam publishing cards ----------
  const examClassKey = (e: any) => {
    const raw = String(e.class_name ?? "");
    const lead = raw.match(/^\s*(?:grade|class)?\s*(\d+)/i);
    if (lead) return lead[1];
    const k = ckey(raw);
    const hit = Array.from(classLabelMap.keys()).filter((x) => !isNumKey(x) && k.startsWith(x)).sort((a, b) => b.length - a.length)[0];
    return hit ?? k;
  };
  const examSecOf = (e: any) => {
    const raw = String(e.class_name ?? "");
    const lead = raw.match(/^\s*(?:grade|class)?\s*\d+\s*(.*)$/i);
    if (lead) return lead[1].trim().toLowerCase();
    return ckey(raw).slice(examClassKey(e).length);
  };
  const examGroups = new Map<string, { title: string; session: string; cls: string; section: string }>();
  examRows
    .filter(
      (e) =>
        (!campus || !e.campus || sameText(e.campus, campus)) &&
        (!session || e.session === session) &&
        (!fClass || examClassKey(e) === fClass) &&
        (!fSection || examSecOf(e) === "" || examSecOf(e) === String(fSection).trim().toLowerCase())
    )
    .forEach((e) => {
      const g = { title: String(e.exam_title ?? ""), session: String(e.session ?? ""), cls: examClassKey(e), section: examSecOf(e) };
      examGroups.set(`${g.title}|${g.session}|${g.cls}|${g.section}`.toLowerCase(), g);
    });
  // an exam (title + session + class + section) is published once its marks are saved
  const publishedKeys = new Set(
    scopedResults.map((r) => `${r.exam_name}|${r.session}|${ckey(r.grade)}|${String(r.section).trim()}`.toLowerCase())
  );
  const totalPublished = publishedKeys.size;
  const pendingList = Array.from(examGroups.values()).filter(
    (g) =>
      !scopedResults.some(
        (r) =>
          sameText(r.exam_name, g.title) &&
          r.session === g.session &&
          ckey(r.grade) === g.cls &&
          (g.section === "" || sameText(r.section, g.section))
      )
  );
  const publishPending = pendingList.length;
  const appeared = sumTotal - absentRes;
    // ---------- Card detail lists ----------
  const clsLabel = (k: string) => classLabelMap.get(k) ?? (isNumKey(k) ? "Class " + k : k);

  // published exams (same grouping as totalPublished)
  const publishedMap = new Map<string, { title: string; session: string; grade: string; section: string; campuses: Set<string>; students: Set<string>; subjects: Set<string> }>();
  scopedResults.forEach((r) => {
    const key = `${r.exam_name}|${r.session}|${ckey(r.grade)}|${String(r.section).trim()}`.toLowerCase();
    const g = publishedMap.get(key) || {
      title: r.exam_name || "-",
      session: r.session,
      grade: r.grade,
      section: String(r.section).trim(),
      campuses: new Set<string>(),
      students: new Set<string>(),
      subjects: new Set<string>(),
    };
    if (r.campus) g.campuses.add(r.campus);
    g.students.add(studentKey(r));
    g.subjects.add(r.subject);
    publishedMap.set(key, g);
  });
  const publishedList = Array.from(publishedMap.values());

  // one row per student (appeared / absent)
  const studentRows = Array.from(
    scopedResults.reduce((m, r) => m.set(studentKey(r), [...(m.get(studentKey(r)) || []), r]), new Map<string, Result[]>()).values()
  ).map((list) => {
    const obtained = list.reduce((s, r) => s + (r.absent ? 0 : r.obtained), 0);
    const total = list.reduce((s, r) => s + r.total, 0);
    const allAbsent = list.every((r) => r.absent);
    const result = allAbsent ? "Absent" : list.some((r) => statusOf(r) === "Failed") ? "Failed" : "Passed";
    return { first: list[0], obtained, total, allAbsent, result };
  });
  const appearedList = studentRows.filter((s) => !s.allAbsent);
  const absentList = studentRows.filter((s) => s.allAbsent);
    // ---------- Download report (class-wise Excel) ----------
  const reportCampus = seeAll ? rCampus : myCampus; // a campus user can only download their own campus
  const reportPool = results.filter((r) => (!reportCampus || sameText(r.campus, reportCampus)) && (!rSession || r.session === rSession));
  const reportClassMap = new Map<string, string>();
  reportPool.forEach((r) => {
    const k = ckey(r.grade);
    if (k && !reportClassMap.has(k)) reportClassMap.set(k, isNumKey(k) ? "Class " + k : String(r.grade).trim().replace(/^(grade|class)\s*/i, ""));
  });
  const reportClassOptions = Array.from(reportClassMap.entries()).sort((a, b) => {
    const na = isNumKey(a[0]);
    const nb = isNumKey(b[0]);
    if (na && nb) return Number(a[0]) - Number(b[0]);
    if (na !== nb) return na ? 1 : -1; // P.G, Nursery first, numbered classes after
    return a[0].localeCompare(b[0]);
  });
  const reportSectionOptions = Array.from(
    new Set(reportPool.filter((r) => ckey(r.grade) === rClass).map((r) => String(r.section ?? "").trim()).filter(Boolean))
  ).sort();

  function openReport() {
    setRCampus(seeAll ? campus : myCampus);
    setRSession(session);
    setRClass("");
    setRSection("");
    setModal("report");
  }

  function downloadReport() {
    if (!rClass) return alert("Please select a class.");
    const rows = reportPool.filter((r) => ckey(r.grade) === rClass && (!rSection || sameText(r.section, rSection)));
    if (rows.length === 0) return alert("No results found for the selected class and section.");

    const wb = XLSX.utils.book_new();
    const usedNames = new Set<string>();
    const exams = Array.from(new Set(rows.map((r) => r.exam_name || "Results")));

    exams.forEach((exam) => {
      const er = rows.filter((r) => (r.exam_name || "Results") === exam);
      const subs = Array.from(new Set(er.map((r) => r.subject))).sort();
      const totalOf = (sub: string) => er.find((r) => r.subject === sub)?.total ?? 0;

      const stuMap = new Map<string, Result[]>();
      er.forEach((r) => {
        const k = studentKey(r);
        stuMap.set(k, [...(stuMap.get(k) || []), r]);
      });
      const students = Array.from(stuMap.values()).sort(
        (a, b) => String(a[0].roll_no).localeCompare(String(b[0].roll_no), undefined, { numeric: true }) || a[0].student_name.localeCompare(b[0].student_name)
      );

      const header = ["Sr", "Student ID", "Student Name", "Roll No", "Section", ...subs.map((s) => `${s} (${totalOf(s)})`), "Obtained", "Total", "Percentage", "Result"];
      const data = students.map((list, i) => {
        const first = list[0];
        const obtained = list.reduce((s, r) => s + (r.absent ? 0 : r.obtained), 0);
        const total = list.reduce((s, r) => s + r.total, 0);
        const result = list.every((r) => r.absent) ? "Absent" : list.some((r) => statusOf(r) === "Failed") ? "Failed" : "Passed";
        return [
          i + 1,
          regOfResult(first),
          first.student_name,
          first.roll_no || "-",
          first.section || "-",
          ...subs.map((s) => {
            const r = list.find((x) => x.subject === s);
            return r ? (r.absent ? "Absent" : r.obtained) : "-";
          }),
          obtained,
          total,
          total ? ((obtained / total) * 100).toFixed(1) + "%" : "-",
          result,
        ];
      });

      const sheetRows = [header, ...data];
      const ws = XLSX.utils.aoa_to_sheet(sheetRows);
      ws["!cols"] = header.map((_, c) => ({ wch: Math.max(...sheetRows.map((row) => String(row[c] ?? "").length)) + 3 }));

      // sheet names: max 31 characters, no special characters, and unique
      let name = String(exam).replace(/[\[\]:*?/\\]/g, " ").trim().slice(0, 28) || "Results";
      let n = 1;
      while (usedNames.has(name.toLowerCase())) name = name.slice(0, 25) + " " + ++n;
      usedNames.add(name.toLowerCase());
      XLSX.utils.book_append_sheet(wb, ws, name);
    });

    const safe = (v: string) => v.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "");
    XLSX.writeFile(
      wb,
      ["results", safe(reportCampus || "all-campuses"), safe(reportClassMap.get(rClass) || rClass), rSection ? "section-" + safe(rSection) : ""].filter(Boolean).join("-") + ".xlsx"
    );
    setModal(null);
  }
  const topCards = [
    { kind: "published" as const, title: "Total Published", value: show(totalPublished), sub: "Exams with marks entered", icon: CheckCircle2, box: "bg-white", ring: "bg-sky-100 text-brand", text: "text-navy", subColor: "text-brand" },
    { kind: "pending" as const, title: "Publish Pending", value: show(publishPending), sub: "Marks not entered yet", icon: Clock, box: "bg-amber-50", ring: "bg-amber-400 text-white", text: "text-amber-600", subColor: "text-amber-500" },
    { kind: "appeared" as const, title: "Students Appeared", value: show(appeared), sub: ratio(appeared, sumTotal).toFixed(1) + "% of students with results", icon: Users, box: "bg-emerald-50", ring: "bg-emerald-500 text-white", text: "text-emerald-700", subColor: "text-emerald-600" },
    { kind: "absent" as const, title: "Absent Students", value: show(absentRes), sub: ratio(absentRes, sumTotal).toFixed(1) + "% of students with results", icon: UserX, box: "bg-red-50", ring: "bg-red-500 text-white", text: "text-red-600", subColor: "text-red-500" },
  ];

  const quick = [
    
    { name: "Create Exam", icon: Plus, cls: "bg-emerald-50 text-emerald-700", onClick: () => router.push("/examinations/create") },
    { name: "Manage Marks", icon: ClipboardEdit, cls: "bg-violet-50 text-violet-700", onClick: () => router.push("/examinations/marks") },
    { name: "Download Report", icon: Download, cls: "bg-sky-50 text-brand", onClick: openReport, note: "Export results report" },
    { name: "Generate Result Card", icon: FileText, cls: "bg-sky-50 text-brand", onClick: () => router.push("/examinations/result-card") },
  ];

  return (
        <main className="flex flex-col gap-3 px-4 pb-4 pt-2">
      

      {/* Title row */}
      <section className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs text-brand">Academics / Examination</p>
          <h1 className="text-3xl font-bold text-navy">Examination &amp; Result Dashboard</h1>
          <p className="text-sm text-muted">View and manage exam results, track academic performance and analyze student progress.</p>
        </div>
                <div className="flex flex-col items-end gap-2.5 text-xs">
          <div className="flex items-center gap-2">
            <div className="grid size-10 place-items-center rounded-full bg-navy text-white">{displayName.trim()[0]?.toUpperCase() || "U"}</div>
            <div className="leading-tight">
              <b className="text-sm text-navy">{displayName}</b>
              <small className="block text-xs text-muted">{roleLabel}</small>
            </div>
          </div>
          <div className="flex items-center gap-4 text-[0.7rem] text-brand">
            <span className="flex items-center gap-1.5"><Calendar className="size-4" />{now ? now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : ""}</span>
            <span className="flex items-center gap-1.5"><Clock className="size-4" />{now ? now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }) : ""}</span>
            <label className="relative flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-white shadow-sm">
              <Building2 className="size-4" />
              <select className="min-w-36 cursor-pointer appearance-none bg-transparent pr-6 text-xs font-semibold text-white outline-none" value={campus} onChange={(e) => { setCampusSel(e.target.value); setFClass(""); setFSection(""); }}>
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
            Showing data for {campus || "All Campuses"}. Changes can only be made to results of your own campus ({myCampus || "-"}).
          </span>
        </div>
      )}

      {/* Class + section filters */}
      <section className="grid grid-cols-2 gap-3">
        <select className={field + " w-full bg-white py-2.5 text-sm font-medium text-navy"} value={fClass} onChange={(e) => { setFClass(e.target.value); setFSection(""); }}>
          <option value="">All Classes</option>
          {classOptions.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
        <select className={field + " w-full bg-white py-2.5 text-sm font-medium text-navy"} value={fSection} onChange={(e) => setFSection(e.target.value)}>
          <option value="">All Section</option>
          {sectionOptions.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </section>

      {/* Top cards */}
      <section className="grid grid-cols-4 gap-3">
        {topCards.map((c) => (
           <div
            key={c.title}
            role="button"
            tabIndex={0}
            onClick={() => { setStatKind(c.kind); setModal("stat"); }}
            onKeyDown={(e) => { if (e.key === "Enter") { setStatKind(c.kind); setModal("stat"); } }}
            className={"flex cursor-pointer items-center gap-4 rounded-xl p-4 shadow-sm transition hover:shadow-md " + c.box}
          >            <div className={"grid size-14 shrink-0 place-items-center rounded-full " + c.ring}>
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

       <section className="grid grid-cols-[1.2fr_1.2fr_1fr] gap-3">
            {/* Result summary */}
            <div className={card + " flex flex-col"}>
               <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy"><Users className="size-4 text-brand" /> Class-wise Result Summary</h3>
              <div className="flex flex-1 items-center justify-around">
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

            {/* Quick actions */}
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
      </section>
       {/* Recent results (full width) */}
      <section>
          <div className={card} ref={tableRef}>
                      <div className="mb-3 flex flex-wrap items-center gap-2">
              <h3 className="mr-auto flex items-center gap-2 text-base font-semibold text-navy"><Trophy className="size-5 text-brand" /> Recent Results ({tableRows.length})</h3>
              <select className={field} value={tClass} onChange={(e) => setTClass(e.target.value)}>
                <option value="">All Class</option>
                {classOptions.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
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
                            <select
      aria-label="Rows per page"
      value={perPageInput}
      onChange={(e) => { setPerPageInput(e.target.value); setPage(1); }}
      className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-navy outline-none focus:border-blue-500"
    >
      <option value="10">10</option>
      <option value="25">25</option>
      <option value="50">50</option>
      <option value="100">100</option>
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
              <select className={field + " w-full disabled:bg-slate-100"} value={form.campus} disabled={!seeAll} onChange={(e) => setForm({ ...form, campus: e.target.value })}>
                <option value="">Select campus</option>
                {campusList.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block font-medium text-navy">Class *</label>
                <select className={field + " w-full"} value={form.grade} onChange={(e) => setForm({ ...form, grade: e.target.value })}>
                  <option value="">Class</option>
                  {classOptions.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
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

      {/* Download report */}
      {modal === "report" && (
        <Modal title="Download Class Report" onClose={() => setModal(null)}>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="col-span-2">
              <label className="mb-1 block font-medium text-navy">Campus</label>
              {seeAll ? (
                <select className={field + " w-full"} value={rCampus} onChange={(e) => { setRCampus(e.target.value); setRClass(""); setRSection(""); }}>
                  <option value="">All Campuses</option>
                  {campusList.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
                </select>
              ) : (
                <select className={field + " w-full cursor-not-allowed bg-slate-100"} value={myCampus} disabled>
                  <option value={myCampus}>{myCampus}</option>
                </select>
              )}
            </div>
            <div className="col-span-2">
              <label className="mb-1 block font-medium text-navy">Session</label>
              <select className={field + " w-full"} value={rSession} onChange={(e) => { setRSession(e.target.value); setRClass(""); setRSection(""); }}>
                <option value="">All Sessions</option>
                {sessionOptions.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Class *</label>
              <select className={field + " w-full"} value={rClass} onChange={(e) => { setRClass(e.target.value); setRSection(""); }}>
                <option value="">Select Class</option>
                {reportClassOptions.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Section</label>
              <select className={field + " w-full"} value={rSection} onChange={(e) => setRSection(e.target.value)} disabled={!rClass}>
                <option value="">All Sections</option>
                {reportSectionOptions.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
          {reportClassOptions.length === 0 && <p className="mt-3 text-xs text-muted">No results have been entered for this campus and session yet.</p>}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setModal(null)} className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs text-navy">Cancel</button>
            <button type="button" onClick={downloadReport} disabled={!rClass} className="flex items-center gap-2 rounded-lg bg-brand px-4 py-1.5 text-xs text-white disabled:opacity-60">
              <Download className="size-3.5" /> Download Excel
            </button>
          </div>
        </Modal>
      )}

            {/* Card details */}
      {modal === "stat" && (
        <Modal
          wide
          title={
            statKind === "published" ? `Published Exams (${publishedList.length})`
            : statKind === "pending" ? `Publish Pending (${pendingList.length})`
            : statKind === "appeared" ? `Students Appeared (${appearedList.length})`
            : `Absent Students (${absentList.length})`
          }
          onClose={() => setModal(null)}
        >
          <div className="overflow-x-auto text-xs">
            {statKind === "published" && (
              <table className="w-full text-left">
                <thead className="bg-blue-50">
                  <tr>{["Sr.#", "Exam", "Class", "Section", "Session", "Campus", "Students", "Subjects"].map((h) => <th key={h} className="p-2 font-semibold text-navy">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {publishedList.length === 0 && <tr><td colSpan={8} className="p-4 text-center text-muted">No exams have been published yet.</td></tr>}
                  {publishedList.map((g, i) => (
                    <tr key={i} className="border-b border-slate-100">
                      <td className="p-2">{i + 1}.</td>
                      <td className="p-2 font-medium text-navy">{g.title}</td>
                      <td className="p-2">{g.grade || "-"}</td>
                      <td className="p-2">{g.section || "-"}</td>
                      <td className="p-2">{g.session || "-"}</td>
                      <td className="p-2">{Array.from(g.campuses).join(", ") || "-"}</td>
                      <td className="p-2">{g.students.size}</td>
                      <td className="p-2">{Array.from(g.subjects).join(", ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {statKind === "pending" && (
              <table className="w-full text-left">
                <thead className="bg-amber-50">
                  <tr>{["Sr.#", "Exam", "Class", "Section", "Session", "Status"].map((h) => <th key={h} className="p-2 font-semibold text-navy">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {pendingList.length === 0 && <tr><td colSpan={6} className="p-4 text-center text-muted">No pending exams. Marks are entered for all exams.</td></tr>}
                  {pendingList.map((g, i) => (
                    <tr key={i} className="border-b border-slate-100">
                      <td className="p-2">{i + 1}.</td>
                      <td className="p-2 font-medium text-navy">{g.title || "-"}</td>
                      <td className="p-2">{clsLabel(g.cls)}</td>
                      <td className="p-2 uppercase">{g.section || "-"}</td>
                      <td className="p-2">{g.session || "-"}</td>
                      <td className="p-2"><span className="rounded-full bg-amber-100 px-3 py-1 text-amber-700">Marks not entered</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {(statKind === "appeared" || statKind === "absent") && (
              <table className="w-full text-left">
                <thead className={statKind === "absent" ? "bg-red-50" : "bg-emerald-50"}>
                  <tr>
                    {(statKind === "appeared"
                      ? ["Sr.#", "Student ID", "Student Name", "Class", "Section", "Roll No", "Obtained / Total", "Result"]
                      : ["Sr.#", "Student ID", "Student Name", "Class", "Section", "Roll No", "Campus"]
                    ).map((h) => <th key={h} className="p-2 font-semibold text-navy">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {(statKind === "appeared" ? appearedList : absentList).length === 0 && (
                    <tr><td colSpan={8} className="p-4 text-center text-muted">{statKind === "appeared" ? "No students found." : "No absent students."}</td></tr>
                  )}
                  {(statKind === "appeared" ? appearedList : absentList).map((s, i) => (
                    <tr key={i} className="border-b border-slate-100">
                      <td className="p-2">{i + 1}.</td>
                      <td className="p-2 text-muted">{regOfResult(s.first)}</td>
                      <td className="p-2 font-medium text-navy">{s.first.student_name}</td>
                      <td className="p-2">{s.first.grade || "-"}</td>
                      <td className="p-2">{s.first.section || "-"}</td>
                      <td className="p-2">{s.first.roll_no || "-"}</td>
                      {statKind === "appeared" ? (
                        <>
                          <td className="p-2">{s.obtained} / {s.total} ({s.total ? ((s.obtained / s.total) * 100).toFixed(1) : "0"}%)</td>
                          <td className="p-2"><span className={"rounded-full px-3 py-1 " + statusClass(s.result)}>{s.result}</span></td>
                        </>
                      ) : (
                        <td className="p-2">{s.first.campus || "-"}</td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="mt-4 flex justify-end">
            <button type="button" onClick={() => setModal(null)} className="rounded-lg bg-brand px-4 py-1.5 text-xs text-white">Close</button>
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