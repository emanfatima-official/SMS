"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect, ReactNode } from "react";
import { Search, Users, Eye, Pencil, MoreHorizontal, Lock, X } from "lucide-react";
import { campuses as allCampuses } from "@/components/campusData";
import { supabase } from "@/components/supabaseClient";
import { GRADES } from "@/components/gradeData";
import { useProfile } from "@/components/profileContext";

// Student List for the dashboard (view / edit / status / delete), same rules as the Students page.
// `campus` = the campus chosen on the dashboard ("" = all campuses).

type Row = Record<string, any>;

const campuses = allCampuses.filter((c) => !/^\s*all\b/i.test(c.name));
const PAGE_SIZE = 10;
const STATUSES = ["Active", "Inactive", "New Admission", "Dropped"];
const field = "rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none";
const avatarColors = ["#1a6dff", "#12c47a", "#f5a623", "#ef4444", "#9b4dff", "#0ea5e9", "#14b8a6", "#ec4899"];

const sameText = (a: unknown, b: unknown) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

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
          <button type="button" onClick={onClose} aria-label="Close"><X className="size-5 text-slate-700" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export default function DashboardStudentList({ campus = "" }: { campus?: string }) {
  const { profile, isAdmin, campus: myCampus, ownsCampus } = useProfile();
  const seeAll = isAdmin || (!!profile && (!myCampus || /^all\b/i.test(myCampus)));

  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [fClass, setFClass] = useState("");
  const [fSection, setFSection] = useState("");
  const [fGender, setFGender] = useState("");
  const [fStatus, setFStatus] = useState("");
  const [page, setPage] = useState(1);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [modal, setModal] = useState<null | "view" | "edit">(null);
  const [active, setActive] = useState<Row | null>(null);
  const [form, setForm] = useState({ name: "", father: "", grade: "", section: "", gender: "Boy", status: "Active", campus: "" });
  const [busy, setBusy] = useState(false);

  async function loadData() {
    setLoading(true);
    const all: Row[] = [];
    for (let p = 0; p < 40; p++) {
      const { data, error } = await supabase.from("students").select("*").order("id").range(p * 1000, p * 1000 + 999);
      if (error) { console.log(error); break; }
      all.push(...((data || []) as Row[]));
      if (!data || data.length < 1000) break;
    }
    setRows(all);
    setLoading(false);
  }

  useEffect(() => {
    if (!profile) return;
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  useEffect(() => { setPage(1); }, [campus, search, fClass, fSection, fGender, fStatus]);

  const students = rows.map((r) => ({
    id: String(r.id),
    code: String(r.registration_number ?? ""),
    name: String(r.name ?? r.full_name ?? r.student_name ?? "Unnamed student"),
    father: String(r.father_name || r.father || ""),
    grade: normGrade(r.grade ?? r.class ?? r.class_name),
    section: String(r.section ?? ""),
    gender: normGender(r.gender),
    status: String(r.status || "Active"),
    campus: String(r.campus ?? ""),
    raw: r,
  }));
  type S = (typeof students)[number];

  const inCampus = students.filter((s) => !campus || sameText(s.campus, campus));
  const classOptions = GRADES.filter((g) => inCampus.some((s) => s.grade === g));
  const sectionOptions = Array.from(new Set(inCampus.filter((s) => !fClass || s.grade === fClass).map((s) => s.section.trim()).filter(Boolean))).sort();

  const q = search.trim().toLowerCase();
  const filtered = inCampus.filter(
    (s) =>
      (!q || [s.name, s.father, s.code, s.section, s.grade].some((v) => v.toLowerCase().includes(q))) &&
      (!fClass || s.grade === fClass) &&
      (!fSection || s.section === fSection) &&
      (!fGender || s.gender === fGender) &&
      (!fStatus || s.status.toLowerCase() === fStatus.toLowerCase())
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  function openEdit(s: S) {
    if (!ownsCampus(s.campus)) return alert("You can only edit students of your own campus.");
    setMenuId(null);
    setActive(s.raw);
    setForm({ name: s.name, father: s.father, grade: s.grade, section: s.section, gender: s.gender === "Female" ? "Girl" : "Boy", status: s.status, campus: s.campus });
    setModal("edit");
  }

  async function saveEdit() {
    if (!active) return;
    if (!ownsCampus(String(active.campus ?? ""))) return alert("You can only edit students of your own campus.");
    if (!form.name.trim()) return alert("Student name is required.");
    const has = (k: string) => k in active;
    const nameKey = has("name") ? "name" : has("full_name") ? "full_name" : "student_name";
    const fatherKey = has("father_name") ? "father_name" : "father";
    const gradeKey = has("grade") ? "grade" : has("class") ? "class" : "class_name";
    const payload: Row = {
      [nameKey]: form.name.trim(),
      [fatherKey]: form.father.trim(),
      section: form.section.trim(),
      gender: form.gender,
      status: form.status,
      campus: seeAll ? form.campus : myCampus,
    };
    if (form.grade) payload[gradeKey] = form.grade;
    setBusy(true);
    const { data, error } = await supabase.from("students").update(payload).eq("id", active.id).select("id");
    setBusy(false);
    if (error) return alert("Could not update: " + error.message);
    if (!data || data.length === 0) return alert("Not saved: the database did not allow this change (permission / RLS).");
    setModal(null);
    loadData();
  }

  async function setStatus(s: S, status: string) {
    setMenuId(null);
    if (!ownsCampus(s.campus)) return alert("You can only change students of your own campus.");
    const { data, error } = await supabase.from("students").update({ status }).eq("id", s.raw.id).select("id");
    if (error) return alert("Could not change status: " + error.message);
    if (!data || data.length === 0) return alert("Not saved: the database did not allow this change (permission / RLS).");
    loadData();
  }

  async function deleteStudent(s: S) {
    setMenuId(null);
    if (!ownsCampus(s.campus)) return alert("You can only delete students of your own campus.");
    if (!confirm(`Delete student "${s.name}"? This cannot be undone.`)) return;
    const { data, error } = await supabase.from("students").delete().eq("id", s.raw.id).select("id");
    if (error) return alert("Could not delete: " + error.message);
    if (!data || data.length === 0) return alert("Not deleted: the database did not allow this change (permission / RLS).");
    loadData();
  }

  const editCampuses = seeAll ? campuses : campuses.filter((c) => sameText(c.name, myCampus));

  return (
    <section className="rounded-xl bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h3 className="mr-auto flex items-center gap-2 text-base font-semibold text-navy">
          <Users className="size-5 text-brand" /> Student List
          <span className="text-xs font-normal text-slate-700">({campus || "All Campuses"})</span>
        </h3>
        <div className={field + " flex w-56 items-center gap-2"}>
          <Search className="size-3.5 text-slate-700" />
          <input className="w-full bg-transparent outline-none" placeholder="Search by name, registration no..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className={field} value={fClass} onChange={(e) => { setFClass(e.target.value); setFSection(""); }}>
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
        <button type="button" onClick={() => { setSearch(""); setFClass(""); setFSection(""); setFGender(""); setFStatus(""); }} className="text-xs font-medium text-brand">Reset</button>
      </div>

      <table className="w-full text-left text-xs">
        <thead className="bg-blue-50">
          <tr>
            {["#", "Registration No", "Student Name", "Father Name", "Class", "Section", "Gender", "Status", "Action"].map((h) => (
              <th key={h} className="p-2 font-semibold text-navy">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading && <tr><td colSpan={9} className="p-4 text-center text-slate-700">Loading...</td></tr>}
          {!loading && pageRows.length === 0 && <tr><td colSpan={9} className="p-4 text-center text-slate-700">No students found.</td></tr>}
          {pageRows.map((s, i) => {
            const mine = ownsCampus(s.campus);
            return (
              <tr key={s.id} className="border-b border-slate-100">
                <td className="p-2">{(currentPage - 1) * PAGE_SIZE + i + 1}</td>
                <td className="p-2 font-medium text-navy">{s.code || "-"}</td>
                <td className="p-2">
                  <div className="flex items-center gap-2">
                    <span className="grid size-7 place-items-center rounded-full text-[0.65rem] font-bold text-white" style={{ background: avatarColors[(s.name.charCodeAt(0) || 0) % avatarColors.length] }}>
                      {s.name.trim()[0]?.toUpperCase() || "S"}
                    </span>
                    {s.name}
                  </div>
                </td>
                <td className="p-2">{s.father || "-"}</td>
                <td className="p-2">{s.grade || "-"}</td>
                <td className="p-2">{s.section || "-"}</td>
                <td className="p-2">{s.gender ? (s.gender === "Female" ? "Girl" : "Boy") : "-"}</td>
                <td className="p-2"><span className={"rounded-full px-2.5 py-0.5 " + statusClass(s.status)}>{s.status}</span></td>
                <td className="relative p-2">
                  <span className="flex items-center gap-3 text-brand">
                    <button type="button" onClick={() => { setActive(s.raw); setModal("view"); }} aria-label="View student"><Eye className="size-4" /></button>
                    {mine ? (
                      <>
                        <button type="button" onClick={() => openEdit(s)} aria-label="Edit student"><Pencil className="size-4" /></button>
                        <button type="button" onClick={() => setMenuId(menuId === s.id ? null : s.id)} aria-label="More actions"><MoreHorizontal className="size-4 text-slate-600" /></button>
                      </>
                    ) : (
                      <span className="flex items-center gap-1 text-[0.65rem] text-slate-600"><Lock className="size-3" /> View only</span>
                    )}
                  </span>
                  {mine && menuId === s.id && (
                    <>
                      <div className="fixed inset-0 z-10" onClick={() => setMenuId(null)} />
                      <div className="absolute right-2 top-8 z-20 w-44 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                        {["Active", "Inactive", "Dropped"].map((st) => (
                          <button key={st} type="button" onClick={() => setStatus(s, st)} className="block w-full px-3 py-1.5 text-left text-xs text-navy hover:bg-blue-50">Mark as {st}</button>
                        ))}
                        <button type="button" onClick={() => deleteStudent(s)} className="block w-full px-3 py-1.5 text-left text-xs text-red-500 hover:bg-red-50">Delete student</button>
                      </div>
                    </>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="mt-3 flex items-center justify-between text-xs text-slate-700">
        <span>
          Showing {filtered.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1} - {Math.min(currentPage * PAGE_SIZE, filtered.length)} of {filtered.length.toLocaleString()} students
        </span>
        <div className="flex items-center gap-1">
          <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} className="rounded-lg border border-slate-300 px-2.5 py-1 disabled:opacity-40">‹</button>
          {pageList(totalPages, currentPage).map((p, i) =>
            p === "..." ? (
              <span key={"d" + i} className="px-1">...</span>
            ) : (
              <button key={p} type="button" onClick={() => setPage(p as number)} className={"rounded-lg border px-2.5 py-1 " + (p === currentPage ? "border-brand bg-brand text-white" : "border-slate-300 text-navy")}>{p}</button>
            )
          )}
          <button type="button" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)} className="rounded-lg border border-slate-300 px-2.5 py-1 disabled:opacity-40">›</button>
        </div>
      </div>

      {modal === "view" && active && (
        <Modal title="Student Details" onClose={() => setModal(null)}>
          <div className="flex flex-col text-xs">
            {Object.entries(active).filter(([k]) => k !== "id").map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 border-b border-slate-100 py-2 last:border-0">
                <span className="capitalize text-slate-700">{k.replace(/_/g, " ")}</span>
                <b className="text-right text-navy">{v === null || v === "" ? "-" : String(v)}</b>
              </div>
            ))}
          </div>
        </Modal>
      )}

      {modal === "edit" && active && (
        <Modal title="Edit Student" onClose={() => setModal(null)}>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="mb-1 block font-medium text-navy">Student Name</label>
              <input className={field + " w-full"} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Father Name</label>
              <input className={field + " w-full"} value={form.father} onChange={(e) => setForm({ ...form, father: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Class</label>
              <select className={field + " w-full"} value={form.grade} onChange={(e) => setForm({ ...form, grade: e.target.value })}>
                <option value="">Select class</option>
                {GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Section</label>
              <input className={field + " w-full"} list="dash-student-sections" value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} />
              <datalist id="dash-student-sections">
                {Array.from(new Set(["A", "B", "C", "D", ...sectionOptions])).map((s) => <option key={s} value={s} />)}
              </datalist>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Gender</label>
              <select className={field + " w-full"} value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                <option value="Boy">Boy</option>
                <option value="Girl">Girl</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Status</label>
              <select className={field + " w-full"} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div className="col-span-2">
              <label className="mb-1 block font-medium text-navy">Campus</label>
              <select className={field + " w-full"} value={seeAll ? form.campus : myCampus} disabled={!seeAll} onChange={(e) => setForm({ ...form, campus: e.target.value })}>
                {seeAll && <option value="">No campus</option>}
                {editCampuses.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
              </select>
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setModal(null)} className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs text-navy">Cancel</button>
            <button type="button" onClick={saveEdit} disabled={busy} className="rounded-lg bg-brand px-4 py-1.5 text-xs text-white disabled:opacity-60">{busy ? "Saving..." : "Save Changes"}</button>
          </div>
        </Modal>
      )}
    </section>
  );
}