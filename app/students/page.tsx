"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect, useRef, ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell,
  Search,
  Users,
  CheckCircle2,
  UserX,
  UserPlus,
  UserMinus,
  BarChart3,
  Zap,
  Download,
  Upload,
  CreditCard,
  Pencil,
  Eye,
  MoreHorizontal,
  MapPin,
  Calendar,
  Clock,
  GraduationCap,
  Lock,
  X,
} from "lucide-react";
import { campuses as allCampuses } from "@/components/campusData";
import { supabase } from "@/components/supabaseClient";
import { studentTable, downloadCSV } from "@/components/studentColumns";
import { GRADES } from "@/components/gradeData";
import { useProfile } from "@/components/profileContext";

// Remove any "All Campuses" entry that already exists in campusData,
// so it is only added once by this page.
const campuses = allCampuses.filter((c) => !/^\s*all\b/i.test(c.name));

type Row = Record<string, any>;

interface Student {
  id: string;
  code: string;
  name: string;
  father: string;
  grade: string;
  section: string;
  gender: "Male" | "Female" | "";
  status: string;
  campus: string;
  raw: Row;
}

const card = "rounded-xl bg-white p-4 shadow-sm";
const btn = "flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-brand hover:bg-blue-50";
const field = "rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none";
const barColors = ["#0b3fa8", "#1a8cff", "#9b4dff", "#12c47a", "#f5a623", "#ef4444"];
const avatarColors = ["#1a6dff", "#12c47a", "#f5a623", "#ef4444", "#9b4dff", "#0ea5e9", "#14b8a6", "#ec4899"];
const PAGE_SIZE = 10;
const STATUSES = ["Active", "Inactive", "New Admission", "Dropped"];

function sameText(a: unknown, b: unknown) {
  return String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
}

// Old students may have only a number (3) or "Grade 3". Both become "Grade 3".
// P.G, Nursery and Prep stay as they are.
function normGrade(g: unknown): string {
  const v = String(g ?? "").trim();
  if (!v) return "";
  const m = v.match(/^(?:grade\s*)?(\d+)$/i);
  return m ? "Grade " + m[1] : v;
}

function normGender(g: unknown): "Male" | "Female" | "" {
  const v = String(g ?? "").trim().toLowerCase();
  if (["boy", "male", "m"].includes(v)) return "Male";
  if (["girl", "female", "f"].includes(v)) return "Female";
  return "";
}

function statusClass(status: string) {
  const s = status.toLowerCase();
  if (s === "active") return "bg-emerald-100 text-emerald-700";
  if (s === "inactive") return "bg-violet-100 text-violet-700";
  if (s === "new admission") return "bg-fuchsia-100 text-fuchsia-700";
  if (s === "dropped") return "bg-orange-100 text-orange-600";
  return "bg-slate-200 text-slate-600";
}

function pageList(total: number, current: number): (number | string)[] {
  const set = new Set<number>([1, total, current - 1, current, current + 1]);
  const nums = Array.from(set).filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
  const out: (number | string)[] = [];
  nums.forEach((n, i) => {
    if (i > 0 && n - nums[i - 1] > 1) out.push("...");
    out.push(n);
  });
  return out;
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

export default function Students() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);

  // The admin can change every campus.
  // A campus user can SEE every campus, but can only change the students of their own campus.
  const { profile, isAdmin, campus: myCampus, ownsCampus } = useProfile();

  const [rows, setRows] = useState<Row[]>([]);
  const [pendingApps, setPendingApps] = useState(0);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState<Date | null>(null);

  // the dropdown opens on the campus of the logged-in user (the admin starts on All Campuses)
  const [campus, setCampus] = useState(isAdmin ? "" : myCampus);

  const [search, setSearch] = useState("");
  const [fClass, setFClass] = useState("");
  const [fSection, setFSection] = useState("");
  const [fGender, setFGender] = useState("");
  const [fStatus, setFStatus] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [menuId, setMenuId] = useState<string | null>(null);

  const [modal, setModal] = useState<null | "view" | "edit">(null);
  const [active, setActive] = useState<Student | null>(null);
  const [editForm, setEditForm] = useState({ name: "", father: "", grade: "", section: "", gender: "Boy", status: "Active", campus: "" });
  const [busy, setBusy] = useState(false);

  async function loadData() {
    setLoading(true);
    // all campuses are loaded, because every user may view every campus
    let aq = supabase.from("applications").select("status");
    // the notification count shows the pending applications of the user's own campus
    if (!isAdmin) aq = aq.ilike("campus", myCampus);
    const [s, a] = await Promise.all([supabase.from("students").select("*"), aq]);
    if (s.error) console.log(s.error);
    else setRows((s.data || []) as Row[]);
    if (!a.error) setPendingApps((a.data || []).filter((x: Row) => x.status === "Pending").length);
    setLoading(false);
  }

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    setPage(1);
  }, [campus, search, fClass, fSection, fGender, fStatus]);

  // ---------- Detect your real column names ----------
  const sample = rows[0];
  const pick = (opts: string[], fallback: string) => (sample ? opts.find((k) => k in sample) : undefined) || fallback;
  const nameKey = pick(["name", "full_name", "student_name"], "name");
  const fatherKey = pick(["father_name", "father"], "father_name");
  const gradeKey = pick(["grade", "class", "class_name"], "grade");
  const genderKey = pick(["gender"], "gender");

  const students: Student[] = rows.map((r) => ({
    id: String(r.id),
    code: String(r.registration_number ?? ""),
    name: String(r[nameKey] ?? "Unnamed student"),
    father: String(r.father_name || r.father || ""),
    grade: normGrade(r[gradeKey]),
    section: String(r.section ?? ""),
    gender: normGender(r[genderKey]),
    status: String(r.status || "Active"),
    campus: String(r.campus ?? ""),
    raw: r,
  }));

  // ---------- Data for the selected campus ----------
  const campusStudents = students.filter((s) => !campus || sameText(s.campus, campus));

  // only the classes that have students, in the correct order (P.G, Nursery, Prep, Grade 1 ...)
  const classOptions = GRADES.filter((g) => campusStudents.some((s) => s.grade === g));
  const sectionOptions = Array.from(new Set(campusStudents.map((s) => s.section.trim()).filter(Boolean))).sort();

  const filtered = campusStudents.filter((s) => {
    const q = search.trim().toLowerCase();
    const matchSearch =
      !q || [s.name, s.father, s.code, s.section, s.grade, String(s.raw.roll_number ?? s.raw.roll_no ?? "")].some((v) => v.toLowerCase().includes(q));
    return (
      matchSearch &&
      (!fClass || s.grade === fClass) &&
      (!fSection || s.section === fSection) &&
      (!fGender || s.gender === fGender) &&
      (!fStatus || s.status.toLowerCase() === fStatus.toLowerCase())
    );
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  // a campus user who is looking at another campus (or at all campuses) gets a notice
  const viewingOthers = !isAdmin && !sameText(campus, myCampus);

  // ---------- Stats ----------
  const total = campusStudents.length;
  const countStatus = (name: string) => campusStudents.filter((s) => s.status.toLowerCase() === name).length;
  const activeCount = countStatus("active");
  const inactiveCount = countStatus("inactive");
  const newCount = countStatus("new admission");
  const droppedCount = countStatus("dropped");
  const pct = (n: number) => (total ? Math.round((n / total) * 100) + "% of total" : "No students yet");
  const show = (n: number) => (loading ? "-" : n.toLocaleString());

  const stats = [
    { title: "Total Students", value: show(total), sub: campus || "All campuses", icon: Users, bg: "bg-blue-100", color: "text-brand" },
    { title: "Active Students", value: show(activeCount), sub: pct(activeCount), icon: CheckCircle2, bg: "bg-emerald-100", color: "text-emerald-600" },
    { title: "Inactive Students", value: show(inactiveCount), sub: pct(inactiveCount), icon: UserX, bg: "bg-slate-200", color: "text-slate-600" },
    { title: "New Admissions", value: show(newCount), sub: pct(newCount), icon: UserPlus, bg: "bg-violet-100", color: "text-violet-600" },
    { title: "Dropped Students", value: show(droppedCount), sub: pct(droppedCount), icon: UserMinus, bg: "bg-orange-100", color: "text-orange-500" },
  ];

  // ---------- Charts (real data) ----------
  const distribution = [
    { name: "All Campuses", value: "", count: students.length },
    ...campuses.map((c) => ({ name: c.name, value: c.name, count: students.filter((s) => sameText(s.campus, c.name)).length })),
  ];
  const maxCount = Math.max(1, ...distribution.map((d) => d.count));

  const male = campusStudents.filter((s) => s.gender === "Male").length;
  const female = campusStudents.filter((s) => s.gender === "Female").length;
  const genderTotal = male + female;
  const malePct = genderTotal ? (male / genderTotal) * 100 : 0;
  const femalePct = genderTotal ? 100 - malePct : 0;
  const donut = genderTotal ? `conic-gradient(#1a8cff 0 ${malePct}%, #ff3d9a ${malePct}% 100%)` : "#e2e8f0";

  // ---------- Selection ----------
  const allOnPageSelected = pageRows.length > 0 && pageRows.every((s) => selected.includes(s.id));
  function toggleOne(id: string) {
    setSelected((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  }
  function toggleAllOnPage() {
    const ids = pageRows.map((s) => s.id);
    setSelected((p) => (allOnPageSelected ? p.filter((x) => !ids.includes(x)) : Array.from(new Set([...p, ...ids]))));
  }

  // ---------- Actions ----------
  function resetFilters() {
    setSearch("");
    setFClass("");
    setFSection("");
    setFGender("");
    setFStatus("");
  }

  function openView(s: Student) {
    setActive(s);
    setModal("view");
  }

  function openEdit(s: Student) {
    if (!ownsCampus(s.campus)) return alert("You can only edit students of your own campus.");
    setActive(s);
    setEditForm({
      name: s.name,
      father: s.father,
      grade: s.grade,
      section: s.section,
      gender: s.gender === "Female" ? "Girl" : "Boy",
      status: s.status,
      campus: s.campus,
    });
    setModal("edit");
  }

  async function saveEdit() {
    if (!active) return;
    if (!ownsCampus(active.campus)) return alert("You can only edit students of your own campus.");
    if (!editForm.name.trim()) {
      alert("Student name is required.");
      return;
    }
    setBusy(true);
    const payload: Row = {
      [nameKey]: editForm.name.trim(),
      [fatherKey]: editForm.father.trim(),
      section: editForm.section.trim(),
      [genderKey]: editForm.gender,
      status: editForm.status,
      // a campus user can never move a student to another campus
      campus: isAdmin ? editForm.campus : myCampus,
    };
    if (editForm.grade) payload[gradeKey] = editForm.grade;
    const { error } = await supabase.from("students").update(payload).eq("id", active.raw.id);
    setBusy(false);
    if (error) {
      alert("Could not update: " + error.message);
      return;
    }
    setModal(null);
    loadData();
  }

  async function setStatus(s: Student, status: string) {
    setMenuId(null);
    if (!ownsCampus(s.campus)) return alert("You can only change students of your own campus.");
    const { error } = await supabase.from("students").update({ status }).eq("id", s.raw.id);
    if (error) {
      alert("Could not change status: " + error.message);
      return;
    }
    loadData();
  }

  async function deleteStudent(s: Student) {
    setMenuId(null);
    if (!ownsCampus(s.campus)) return alert("You can only delete students of your own campus.");
    if (!confirm(`Delete student "${s.name}"? This cannot be undone.`)) return;
    const { error } = await supabase.from("students").delete().eq("id", s.raw.id);
    if (error) {
      alert("Could not delete: " + error.message);
      return;
    }
    setSelected((p) => p.filter((x) => x !== s.id));
    loadData();
  }

  // Moves each student to the next class: P.G > Nursery > Prep > Grade 1 > ... > Grade 10
  // A campus user can only promote the students of their own campus.
  async function bulkPromotion() {
    const eligible = filtered.filter((s) => {
      const i = GRADES.indexOf(s.grade);
      return i >= 0 && i < GRADES.length - 1 && s.status.toLowerCase() !== "dropped";
    });
    const list = eligible.filter((s) => ownsCampus(s.campus));
    const skipped = eligible.length - list.length;
    if (list.length === 0) {
      alert(
        skipped > 0
          ? "These students belong to another campus. You can only promote the students of your own campus."
          : "No students to promote (Grade 10 and dropped students are skipped)."
      );
      return;
    }
    const note = skipped > 0 ? `\n\n${skipped} student(s) of other campuses will be skipped.` : "";
    if (!confirm(`Promote ${list.length} student(s) shown by the current filters to the next class?${note}`)) return;
    const results = await Promise.all(
      list.map((s) => supabase.from("students").update({ [gradeKey]: GRADES[GRADES.indexOf(s.grade) + 1] }).eq("id", s.raw.id))
    );
    const failed = results.find((r) => r.error);
    if (failed?.error) alert("Some students could not be promoted: " + failed.error.message);
    loadData();
  }

  // Exports EVERY column of the students shown by the current filters
  function exportCSV() {
    if (filtered.length === 0) {
      alert("There are no students to export.");
      return;
    }
    const t = studentTable(filtered.map((s) => s.raw));
    downloadCSV("students.csv", t.header, t.rows);
  }

  async function handleBulkUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const text = await file.text();
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) {
      alert("The CSV file needs a header row and at least one data row.");
      return;
    }
    const header = lines[0].split(",").map((h) => h.trim().toLowerCase());
    const idx = (n: string) => header.indexOf(n);
    if (idx("name") < 0) {
      alert("The header row must contain: name (optional: father_name, grade, section, gender, campus, status).");
      return;
    }
    const out: Row[] = [];
    for (const line of lines.slice(1)) {
      const cols = line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
      const get = (n: string) => (idx(n) >= 0 ? cols[idx(n)] || "" : "");
      if (!get("name")) continue;
      const g = normGrade(get("grade"));
      out.push({
        [nameKey]: get("name"),
        [fatherKey]: get("father_name"),
        ...(GRADES.includes(g) ? { [gradeKey]: g } : {}),
        section: get("section"),
        [genderKey]: get("gender"),
        // a campus user can only upload students into their own campus
        campus: isAdmin ? get("campus") || campus : myCampus,
        status: get("status") || "Active",
      });
    }
    if (out.length === 0) {
      alert("No valid rows found. Each row needs a name.");
      return;
    }
    const { error } = await supabase.from("students").insert(out);
    if (error) {
      alert("Upload failed: " + error.message);
      return;
    }
    alert(out.length + " student(s) uploaded" + (isAdmin ? "." : " to " + myCampus + "."));
    loadData();
  }

  function printIdCards() {
    const list = selected.length ? students.filter((s) => selected.includes(s.id)) : filtered;
    if (list.length === 0) {
      alert("There are no students to print.");
      return;
    }
    if (!selected.length && !confirm(`No students are selected. Print ID cards for all ${list.length} student(s) in the current list?`)) return;
    const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const cards = list
      .map(
        (s) => `<div class="c"><div class="h">Muslim Model High School Pattoki</div>
        <div class="n">${esc(s.name)}</div>
        <p>Father: ${esc(s.father || "-")}</p>
        <p>Class: ${esc(s.grade || "-")} &nbsp; Section: ${esc(s.section || "-")}</p>
        <p>Campus: ${esc(s.campus || "-")}</p>
        <p class="i">Registration No: ${esc(s.code || "-")}</p></div>`
      )
      .join("");
    const w = window.open("", "_blank");
    if (!w) {
      alert("Please allow pop-ups to print ID cards.");
      return;
    }
    w.document.write(`<html><head><title>ID Cards</title><style>
      body{font-family:Arial,sans-serif;display:flex;flex-wrap:wrap;gap:12px;padding:12px}
      .c{width:290px;border:2px solid #0b3fa8;border-radius:10px;overflow:hidden;font-size:12px;page-break-inside:avoid}
      .h{background:#0b3fa8;color:#fff;padding:8px;text-align:center;font-weight:bold}
      .n{font-size:16px;font-weight:bold;padding:10px 10px 2px;color:#0b3fa8}
      p{margin:3px 10px}.i{color:#666;padding-bottom:8px}
    </style></head><body>${cards}</body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  }

  const quick = [
    { name: "Add Student", icon: UserPlus, cls: "bg-blue-50 text-brand", onClick: () => router.push("/students/new") },
    { name: "Bulk Upload", icon: Upload, cls: "bg-emerald-50 text-emerald-600", onClick: () => fileRef.current?.click() },
    { name: "ID Cards", icon: CreditCard, cls: "bg-violet-50 text-violet-600", onClick: printIdCards },
    { name: "Export", icon: Download, cls: "bg-orange-50 text-orange-500", onClick: exportCSV },
  ];

  // campuses offered in the edit window: a campus user can only keep the student in their own campus
  const editCampuses = isAdmin ? campuses : campuses.filter((c) => sameText(c.name, myCampus));

  return (
    <main className="flex flex-col gap-3 p-4">
      <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={handleBulkUpload} />

      {/* Top bar */}
      <header className="flex h-12 items-center gap-4">
        <div className={field + " flex flex-1 items-center gap-2 py-3"}>
          <Search className="size-4 text-muted" />
          <input
            className="w-full bg-transparent outline-none"
            placeholder="Search students by name, registration no, roll number, class, section..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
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
            <b className="text-sm">{profile?.fullName || "Admin"}</b>
            <small className="block text-xs text-muted">{isAdmin ? "Administrator" : "Campus Staff"}</small>
          </div>
        </div>
      </header>

      {/* Title */}
      <section className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <GraduationCap className="size-10 text-brand" />
          <div>
            <h1 className="text-3xl font-bold text-navy">Students</h1>
            <p className="text-sm text-muted">Manage and view all enrolled students across branches and campuses.</p>
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-3 text-xs text-muted">
            <span className="flex items-center gap-1">
              <Calendar className="size-4" />
              {now ? now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : ""}
            </span>
            <span className="flex items-center gap-1">
              <Clock className="size-4" />
              {now ? now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }) : ""}
            </span>
            <label className="flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-1.5 text-white">
              <MapPin className="size-4" />
              <select className="bg-transparent text-xs font-medium outline-none" value={campus} onChange={(e) => setCampus(e.target.value)}>
                <option value="" className="text-black">All Campuses</option>
                {campuses.map((c) => (
                  <option key={c.name} value={c.name} className="text-black">{c.name}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex gap-2">
            <button type="button" className={btn} onClick={() => fileRef.current?.click()}><Upload className="size-4" /> Bulk Upload</button>
            <button type="button" className={btn} onClick={bulkPromotion}><GraduationCap className="size-4" /> Bulk Promotion</button>
            <button type="button" className={btn} onClick={exportCSV}><Download className="size-4" /> Export</button>
            <button type="button" className={btn} onClick={printIdCards}><CreditCard className="size-4" /> ID Cards</button>
          </div>
        </div>
      </section>

      {/* View-only notice for a campus user who is looking at another campus */}
      {viewingOthers && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          <Lock className="size-4 shrink-0" />
          <span>
            You are viewing <b>{campus || "all campuses"}</b>. These students are <b>view only</b>. You can add, edit or delete only the students of <b>{myCampus}</b>.
          </span>
        </div>
      )}

      {/* Stats */}
      <section className="grid grid-cols-5 gap-3">
        {stats.map((s) => (
          <div key={s.title} className={card + " flex items-center gap-3"}>
            <div className={"grid size-12 shrink-0 place-items-center rounded-full " + s.bg}>
              <s.icon className={"size-5 " + s.color} />
            </div>
            <div>
              <h4 className="text-xs font-semibold text-navy">{s.title}</h4>
              <div className="text-2xl font-bold text-navy">{s.value}</div>
              <div className="text-[0.65rem] text-muted">{s.sub}</div>
            </div>
          </div>
        ))}
      </section>

      {/* Charts + quick actions */}
      <section className="grid grid-cols-[1.4fr_1.1fr_1fr] gap-3">
        <div className={card}>
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy">
            <BarChart3 className="size-4 text-brand" /> Student Distribution by Campus
          </h3>
          <div className="flex h-40 items-end justify-around gap-3 border-b border-slate-200 px-2">
            {distribution.map((d, i) => {
              const isActive = sameText(campus, d.value);
              return (
                <button
                  type="button"
                  key={d.name}
                  onClick={() => setCampus(d.value)}
                  className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                  title={"Show " + d.name}
                >
                  <b className="text-xs text-navy">{loading ? "-" : d.count}</b>
                  <div
                    className="w-full max-w-14 rounded-t-md transition-opacity"
                    style={{
                      height: Math.max((d.count / maxCount) * 100, 2) + "%",
                      background: barColors[i % barColors.length],
                      opacity: isActive ? 1 : 0.45,
                    }}
                  />
                </button>
              );
            })}
          </div>
          <div className="mt-1 flex justify-around gap-3 px-2">
            {distribution.map((d) => (
              <span
                key={d.name}
                className={"flex-1 text-center text-[0.65rem] " + (sameText(campus, d.value) ? "font-bold text-brand" : "font-medium text-navy")}
              >
                {d.name}
              </span>
            ))}
          </div>
        </div>

        <div className={card}>
          <h3 className="mb-3 text-sm font-semibold text-navy">
            Gender Distribution <span className="font-normal text-muted">({campus || "All Campuses"})</span>
          </h3>
          <div className="flex items-center justify-around">
            <div className="grid size-36 place-items-center rounded-full" style={{ background: donut }}>
              <span className="grid size-24 place-content-center rounded-full bg-white text-center text-[0.6rem] text-muted">
                Total Students
                <b className="text-xl text-navy">{genderTotal}</b>
              </span>
            </div>
            <ul className="space-y-3 text-sm">
              <li className="flex items-center gap-3">
                <i className="inline-block size-3 rounded-full bg-[#1a8cff]"></i> Male
                <span className="ml-4 text-muted">{malePct.toFixed(1)}% ({male})</span>
              </li>
              <li className="flex items-center gap-3">
                <i className="inline-block size-3 rounded-full bg-[#ff3d9a]"></i> Female
                <span className="ml-4 text-muted">{femalePct.toFixed(1)}% ({female})</span>
              </li>
            </ul>
          </div>
        </div>

        <div className={card}>
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy">
            <Zap className="size-4 text-brand" /> Quick Actions
          </h3>
          <div className="grid grid-cols-2 gap-3">
            {quick.map((q) => (
              <button
                key={q.name}
                type="button"
                onClick={q.onClick}
                className={"flex items-center gap-2 rounded-xl px-3 py-5 text-xs font-medium hover:opacity-80 " + q.cls}
              >
                <q.icon className="size-5" /> {q.name}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Student list */}
      <section className={card}>
        <div className="mb-3 flex items-center gap-2">
          <h3 className="mr-auto flex items-center gap-2 text-base font-semibold text-navy">
            <Users className="size-5 text-brand" /> Student List
          </h3>
          <div className={field + " flex w-56 items-center gap-2"}>
            <Search className="size-3.5 text-muted" />
            <input className="w-full bg-transparent outline-none" placeholder="Search by name, registration no..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select className={field} value={fClass} onChange={(e) => setFClass(e.target.value)}>
            <option value="">All Classes</option>
            {classOptions.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
          <select className={field} value={fSection} onChange={(e) => setFSection(e.target.value)}>
            <option value="">All Sections</option>
            {sectionOptions.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select className={field} value={fGender} onChange={(e) => setFGender(e.target.value)}>
            <option value="">All Genders</option>
            <option value="Male">Male</option>
            <option value="Female">Female</option>
          </select>
          <select className={field} value={fStatus} onChange={(e) => setFStatus(e.target.value)}>
            <option value="">All Status</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <button type="button" onClick={resetFilters} className="text-xs font-medium text-brand">View All →</button>
        </div>

        <table className="w-full text-left text-xs">
          <thead className="bg-blue-50">
            <tr>
              <th className="w-8 p-2"><input type="checkbox" checked={allOnPageSelected} onChange={toggleAllOnPage} /></th>
              {["#", "Registration No", "Student Name", "Father Name", "Class", "Section", "Gender", "Status", "Action"].map((h) => (
                <th key={h} className="p-2 font-semibold text-navy">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={10} className="p-4 text-center text-muted">Loading...</td></tr>}
            {!loading && pageRows.length === 0 && <tr><td colSpan={10} className="p-4 text-center text-muted">No students found.</td></tr>}
            {pageRows.map((s, i) => {
              // true when this student belongs to the campus of the logged-in user (always true for the admin)
              const mine = ownsCampus(s.campus);
              return (
                <tr key={s.id} className="border-b border-slate-100">
                  <td className="p-2"><input type="checkbox" checked={selected.includes(s.id)} onChange={() => toggleOne(s.id)} /></td>
                  <td className="p-2">{(currentPage - 1) * PAGE_SIZE + i + 1}</td>
                  <td className="p-2 font-medium text-navy">{s.code || "-"}</td>
                  <td className="p-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="grid size-7 place-items-center rounded-full text-[0.65rem] font-bold text-white"
                        style={{ background: avatarColors[(s.name.charCodeAt(0) || 0) % avatarColors.length] }}
                      >
                        {s.name.trim()[0]?.toUpperCase() || "S"}
                      </span>
                      {s.name}
                    </div>
                  </td>
                  <td className="p-2">{s.father || "-"}</td>
                  <td className="p-2">{s.grade || "-"}</td>
                  <td className="p-2">{s.section || "-"}</td>
                  <td className="p-2">
                    {s.gender ? (
                      <span className={"flex items-center gap-1 " + (s.gender === "Female" ? "text-pink-500" : "text-blue-600")}>
                        <i className={"inline-block size-2 rounded-full " + (s.gender === "Female" ? "bg-pink-500" : "bg-blue-600")}></i>
                        {s.gender === "Female" ? "Girl" : "Boy"}
                      </span>
                    ) : "-"}
                  </td>
                  <td className="p-2">
                    <span className={"rounded-full px-2.5 py-0.5 " + statusClass(s.status)}>{s.status}</span>
                  </td>
                  <td className="relative p-2">
                    <span className="flex items-center gap-3 text-brand">
                      <button type="button" onClick={() => openView(s)} aria-label="View student"><Eye className="size-4" /></button>
                      {mine ? (
                        <>
                          <button type="button" onClick={() => openEdit(s)} aria-label="Edit student"><Pencil className="size-4" /></button>
                          <button type="button" onClick={() => setMenuId(menuId === s.id ? null : s.id)} aria-label="More actions"><MoreHorizontal className="size-4 text-muted" /></button>
                        </>
                      ) : (
                        <span className="flex items-center gap-1 text-[0.65rem] text-muted"><Lock className="size-3" /> View only</span>
                      )}
                    </span>
                    {mine && menuId === s.id && (
                      <>
                        <div className="fixed inset-0 z-10" onClick={() => setMenuId(null)} />
                        <div className="absolute right-2 top-8 z-20 w-40 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                          {["Active", "Inactive", "Dropped"].map((st) => (
                            <button key={st} type="button" onClick={() => setStatus(s, st)} className="block w-full px-3 py-1.5 text-left text-xs text-navy hover:bg-blue-50">
                              Mark as {st}
                            </button>
                          ))}
                          <button type="button" onClick={() => deleteStudent(s)} className="block w-full px-3 py-1.5 text-left text-xs text-red-500 hover:bg-red-50">
                            Delete student
                          </button>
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
          <span>
            Showing {filtered.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1} - {Math.min(currentPage * PAGE_SIZE, filtered.length)} of {filtered.length.toLocaleString()} students
            {selected.length > 0 && <> · {selected.length} selected</>}
          </span>
          <div className="flex items-center gap-1">
            <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} className="rounded-lg border border-slate-300 px-2.5 py-1 disabled:opacity-40">‹</button>
            {pageList(totalPages, currentPage).map((p, i) =>
              p === "..." ? (
                <span key={"d" + i} className="px-1">...</span>
              ) : (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPage(p as number)}
                  className={"rounded-lg border px-2.5 py-1 " + (p === currentPage ? "border-brand bg-brand text-white" : "border-slate-300 text-navy")}
                >
                  {p}
                </button>
              )
            )}
            <button type="button" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)} className="rounded-lg border border-slate-300 px-2.5 py-1 disabled:opacity-40">›</button>
          </div>
        </div>
      </section>

      {/* View modal */}
      {modal === "view" && active && (
        <Modal title="Student Details" onClose={() => setModal(null)}>
          <div className="flex flex-col text-xs">
            {Object.entries(active.raw)
              .filter(([k]) => k !== "id")
              .map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 border-b border-slate-100 py-2 last:border-0">
                  <span className="capitalize text-muted">{k.replace(/_/g, " ")}</span>
                  <b className="text-right text-navy">{v === null || v === "" ? "-" : String(v)}</b>
                </div>
              ))}
          </div>
          <div className="mt-4 flex justify-end gap-2">
            {ownsCampus(active.campus) ? (
              <button type="button" onClick={() => openEdit(active)} className="rounded-lg bg-brand px-4 py-1.5 text-xs text-white">Edit</button>
            ) : (
              <span className="flex items-center gap-1 text-xs text-muted"><Lock className="size-3.5" /> View only</span>
            )}
          </div>
        </Modal>
      )}

      {/* Edit modal */}
      {modal === "edit" && active && (
        <Modal title="Edit Student" onClose={() => setModal(null)}>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="mb-1 block font-medium text-navy">Student Name</label>
              <input className={field + " w-full"} value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Father Name</label>
              <input className={field + " w-full"} value={editForm.father} onChange={(e) => setEditForm({ ...editForm, father: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Class</label>
              <select className={field + " w-full"} value={editForm.grade} onChange={(e) => setEditForm({ ...editForm, grade: e.target.value })}>
                <option value="">Select class</option>
                {GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Section</label>
              <input className={field + " w-full"} list="student-sections" value={editForm.section} onChange={(e) => setEditForm({ ...editForm, section: e.target.value })} />
              <datalist id="student-sections">
                {Array.from(new Set(["A", "B", "C", "D", ...sectionOptions])).map((s) => <option key={s} value={s} />)}
              </datalist>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Gender</label>
              <select className={field + " w-full"} value={editForm.gender} onChange={(e) => setEditForm({ ...editForm, gender: e.target.value })}>
                <option value="Boy">Boy</option>
                <option value="Girl">Girl</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Status</label>
              <select className={field + " w-full"} value={editForm.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}>
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div className="col-span-2">
              <label className="mb-1 block font-medium text-navy">Campus</label>
              <select className={field + " w-full"} value={isAdmin ? editForm.campus : myCampus} disabled={!isAdmin} onChange={(e) => setEditForm({ ...editForm, campus: e.target.value })}>
                {isAdmin && <option value="">No campus</option>}
                {editCampuses.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
              </select>
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setModal(null)} className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs text-navy">Cancel</button>
            <button type="button" onClick={saveEdit} disabled={busy} className="rounded-lg bg-brand px-4 py-1.5 text-xs text-white disabled:opacity-60">
              {busy ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </Modal>
      )}
    </main>
  );
}