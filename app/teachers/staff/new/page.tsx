"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect, ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell,
  Search,
  User,
  Users,
  Phone,
  PhoneCall,
  Briefcase,
  Calendar,
  FileText,
  Home,
  Upload,
  RotateCcw,
  Save,
  Paperclip,
  Brush,
  ArrowLeft,
  CreditCard,
  Building2,
} from "lucide-react";
import { campuses } from "@/components/campusData";
import { supabase } from "@/components/supabaseClient";
import { useProfile } from "@/components/profileContext";

const BUCKET = "staff-files";
const card = "rounded-xl bg-white shadow-sm";
const inputCls = "w-full bg-transparent px-3 py-2.5 text-xs outline-none placeholder:text-slate-400";
const DESIGNATIONS = ["Clerk", "Peon", "Guard", "Driver", "Cleaner", "Gardener", "Lab Attendant", "Other"];
const EMPLOYMENT = ["Full Time", "Part Time", "Contract", "Daily Wages"];

const emptyForm = {
  name: "",
  father: "",
  gender: "",
  cnic: "",
  phone: "",
  designation: "",
  joined: "",
  employment: "",
  salary: "",
  campus: "",
  address: "",
  emergency: "",
};

const DOCS = [
  { key: "cnic", title: "CNIC Copy", note: "Front & back • PDF, JPG", required: false, exts: ["pdf", "jpg", "jpeg"] },
  { key: "police", title: "Police Verification", note: "Character certificate • PDF, JPG", required: false, exts: ["pdf", "jpg", "jpeg"] },
  { key: "appointment", title: "Appointment Letter", note: "Signed joining letter • PDF", required: false, exts: ["pdf"] },
] as const;

type DocKey = (typeof DOCS)[number]["key"];

function formatCnic(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 13);
  if (d.length <= 5) return d;
  if (d.length <= 12) return d.slice(0, 5) + "-" + d.slice(5);
  return d.slice(0, 5) + "-" + d.slice(5, 12) + "-" + d.slice(12);
}

// Phone: 0306-4430079 (4-7)
function formatPhone(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 11);
  return d.length <= 4 ? d : d.slice(0, 4) + "-" + d.slice(4);
}
function extOf(name: string) {
  return (name.split(".").pop() || "").toLowerCase();
}

function SectionHead({ icon, title }: { icon: ReactNode; title: string }) {
  return (
    <div className="flex items-center gap-2 rounded-t-xl bg-blue-50 px-4 py-3 text-base font-semibold text-navy">
      {icon}
      {title}
    </div>
  );
}

function Label({ text, required }: { text: string; required?: boolean }) {
  return (
    <label className="mb-1 block text-xs font-semibold text-navy">
      {text} {required && <span className="text-red-500">*</span>}
    </label>
  );
}

function Prefixed({ icon, error, children }: { icon: ReactNode; error?: string; children: ReactNode }) {
  return (
    <div>
      <div className={"flex items-center overflow-hidden rounded-lg border bg-white " + (error ? "border-red-400" : "border-slate-300")}>
        <span className="grid w-10 shrink-0 place-items-center self-stretch border-r border-slate-200 bg-slate-50 text-brand">{icon}</span>
        {children}
      </div>
      {error && <p className="mt-1 text-[0.65rem] text-red-500">{error}</p>}
    </div>
  );
}

export default function AddSupportingStaff() {
  const router = useRouter();
    const { profile, isAdmin, campus: myCampus } = useProfile();
  // the owner and the All-Campuses account (empty campus) can choose any campus
  const seeAll = isAdmin || (!!profile && (!myCampus || /^all\b/i.test(myCampus)));
  const [form, setForm] = useState(emptyForm);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoUrl, setPhotoUrl] = useState("");
  const [docs, setDocs] = useState<Record<DocKey, File | null>>({ cnic: null, police: null, appointment: null });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

    // campus user ke liye campus khud set ho jaye
  useEffect(() => {
    if (!seeAll && myCampus) setForm((f) => ({ ...f, campus: myCampus }));
  }, [seeAll, myCampus]);
  function set(key: keyof typeof emptyForm, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: "" }));
  }

  function pickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!["jpg", "jpeg", "png"].includes(extOf(file.name))) return setErrors((x) => ({ ...x, photo: "Photo must be JPG or PNG." }));
    if (file.size > 2 * 1024 * 1024) return setErrors((x) => ({ ...x, photo: "Photo must be 2MB or smaller." }));
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    setPhoto(file);
    setPhotoUrl(URL.createObjectURL(file));
    setErrors((x) => ({ ...x, photo: "" }));
  }

  function pickDoc(key: DocKey, exts: readonly string[], e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!exts.includes(extOf(file.name))) return setErrors((x) => ({ ...x, [key]: "Allowed: " + exts.join(", ").toUpperCase() }));
    if (file.size > 5 * 1024 * 1024) return setErrors((x) => ({ ...x, [key]: "File must be 5MB or smaller." }));
    setDocs((d) => ({ ...d, [key]: file }));
    setErrors((x) => ({ ...x, [key]: "" }));
  }

  function resetAll() {
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    setForm({ ...emptyForm, campus: !seeAll && myCampus ? myCampus : "" });
    setPhoto(null);
    setPhotoUrl("");
    setDocs({ cnic: null, police: null, appointment: null });
    setErrors({});
  }

   function validate() {
    const e: Record<string, string> = {};
    // sirf zaroori cheezein
    if (!form.name.trim()) e.name = "Full name is required.";
    if (!form.gender) e.gender = "Select gender.";
    if (!/^\d{4}-\d{7}$/.test(form.phone)) e.phone = "Enter phone as 0000-0000000.";
    if (!form.designation) e.designation = "Select a role.";
    if (!form.salary || Number(form.salary) <= 0) e.salary = "Enter a valid monthly salary.";
    if (!form.campus) e.campus = "Select a campus.";
    // optional, lekin likha ho to format theek hona chahiye
    if (form.cnic && !/^\d{5}-\d{7}-\d$/.test(form.cnic)) e.cnic = "Enter CNIC as 00000-0000000-0.";
    if (form.emergency && !/^\d{4}-\d{7}$/.test(form.emergency)) e.emergency = "Enter emergency number as 0000-0000000.";
    setErrors((old) => ({ ...old, cnic_doc: "", police_doc: "", ...e }));
    return Object.keys(e).length === 0;
  }

  async function uploadFile(file: File, folder: string) {
    const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extOf(file.name) || "bin"}`;
    const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type });
    if (error) throw error;
    return path;
  }

  async function save() {
    if (!validate()) return;
    setBusy(true);
    try {
      const photoPath = photo ? await uploadFile(photo, "photos") : null;
      const cnicPath = docs.cnic ? await uploadFile(docs.cnic, "cnic") : null;
      const policePath = docs.police ? await uploadFile(docs.police, "police") : null;
      const appointmentPath = docs.appointment ? await uploadFile(docs.appointment, "appointment") : null;

      const { data: savedRows, error } = await supabase.from("staff").insert({
        name: form.name.trim(),
        father_name: form.father.trim(),
        gender: form.gender,
               cnic: form.cnic || null,
        phone: form.phone.trim(),
        designation: form.designation,
               joining_date: form.joined || null,
        employment_type: form.employment,
        salary: Number(form.salary),
        address: form.address.trim(),
        emergency_contact: form.emergency.trim(),
                campus: seeAll ? form.campus : myCampus,
        status: "Active",
        photo_path: photoPath,
        cnic_copy_path: cnicPath,
        police_verification_path: policePath,
        appointment_letter_path: appointmentPath,
      }).select("id");
      if (error) throw error;
      if (!savedRows || savedRows.length === 0) throw new Error("Not saved: the database did not allow this change (permission / RLS)");
      alert("Supporting staff member saved successfully.");
      router.push("/teachers");
    } catch (err: any) {
      alert("Could not save: " + (err?.message || "Unknown error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex flex-col gap-3 p-4">
      {/* Top bar */}
      <header className="flex h-12 items-center gap-4">
        <div className="flex max-w-xl flex-1 items-center gap-2 rounded-full bg-sky-50 px-3 py-2.5 text-xs">
          <Search className="size-4 text-muted" />
          <input className="w-full bg-transparent outline-none" placeholder="Search here..." />
        </div>
        <div className="ml-auto flex items-center gap-4">
          <Bell className="size-5 text-navy" />
          <div className="flex items-center gap-2">
            <div className="grid size-10 place-items-center rounded-full bg-navy text-white">A</div>
            <div className="leading-tight">
              <b className="text-sm text-navy">Admin</b>
              <small className="block text-xs text-muted">Administrator</small>
            </div>
          </div>
        </div>
      </header>

      {/* Title */}
      <section className={card + " flex items-center gap-4 p-4"}>
        <span className="grid size-14 place-items-center rounded-full bg-blue-50 text-brand">
          <Brush className="size-6" />
        </span>
        <div className="mr-auto">
          <h1 className="text-2xl font-bold text-navy">Add Supporting Staff</h1>
          <p className="text-xs text-muted">Fill in the staff details below to register a new supporting staff member in the system.</p>
        </div>
        <Link href="/teachers" className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-navy hover:bg-slate-50">
          <ArrowLeft className="size-4" /> Back to Staff
        </Link>
      </section>

      <section className="grid grid-cols-[2.2fr_1fr] gap-3">
        {/* Left column */}
        <div className="flex flex-col gap-3">
          {/* Personal */}
          <div className={card}>
            <SectionHead icon={<User className="size-5 text-brand" />} title="Personal Information" />
            <div className="grid grid-cols-3 gap-4 p-4">
              <div>
                <Label text="Full Name" required />
                <Prefixed icon={<User className="size-4" />} error={errors.name}>
                  <input className={inputCls} placeholder="Enter staff full name" value={form.name} onChange={(e) => set("name", e.target.value)} />
                </Prefixed>
              </div>
              <div>
                <Label text="Father / Husband Name" required />
                <Prefixed icon={<User className="size-4" />} error={errors.father}>
                  <input className={inputCls} placeholder="Father or husband name" value={form.father} onChange={(e) => set("father", e.target.value)} />
                </Prefixed>
              </div>
              <div>
                <Label text="Gender" required />
                <Prefixed icon={<Users className="size-4" />} error={errors.gender}>
                  <select className={inputCls} value={form.gender} onChange={(e) => set("gender", e.target.value)}>
                    <option value="">Select gender</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                  </select>
                </Prefixed>
              </div>
              <div>
                <Label text="CNIC No." required />
                <Prefixed icon={<CreditCard className="size-4" />} error={errors.cnic}>
                  <input className={inputCls} placeholder="00000-0000000-0" value={form.cnic} onChange={(e) => set("cnic", formatCnic(e.target.value))} />
                </Prefixed>
              </div>
              <div>
                <Label text="Phone Number" required />
                <Prefixed icon={<Phone className="size-4" />} error={errors.phone}>
                  <input className={inputCls} inputMode="numeric" maxLength={12} placeholder="0000-0000000" value={form.phone} onChange={(e) => set("phone", formatPhone(e.target.value))} />
                </Prefixed>
              </div>
            </div>
          </div>

          {/* Job */}
          <div className={card}>
            <SectionHead icon={<Briefcase className="size-5 text-amber-700" />} title="Job Information" />
            <div className="grid grid-cols-3 gap-4 p-4">
              <div>
                <Label text="Role / Designation" required />
                <Prefixed icon={<Briefcase className="size-4" />} error={errors.designation}>
                  <select className={inputCls} value={form.designation} onChange={(e) => set("designation", e.target.value)}>
                    <option value="">Clerk, Peon, Guard, Driver...</option>
                    {DESIGNATIONS.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </Prefixed>
              </div>
              <div>
                <Label text="Joining Date" required />
                <Prefixed icon={<Calendar className="size-4" />} error={errors.joined}>
                  <input type="date" className={inputCls} value={form.joined} onChange={(e) => set("joined", e.target.value)} />
                </Prefixed>
              </div>
              <div>
                <Label text="Employment Type" required />
                <Prefixed icon={<FileText className="size-4" />} error={errors.employment}>
                  <select className={inputCls} value={form.employment} onChange={(e) => set("employment", e.target.value)}>
                    <option value="">Select employment type</option>
                    {EMPLOYMENT.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </Prefixed>
              </div>
              <div>
                <Label text="Monthly Salary (PKR)" required />
                <Prefixed icon={<span className="text-xs font-semibold">Rs</span>} error={errors.salary}>
                  <input type="number" min="0" className={inputCls} placeholder="Enter monthly salary" value={form.salary} onChange={(e) => set("salary", e.target.value)} />
                </Prefixed>
              </div>
              <div>
                <Label text="Campus" required />
                <Prefixed icon={<Building2 className="size-4" />} error={errors.campus}>
                                    {seeAll ? (
                    <select className={inputCls} value={form.campus} onChange={(e) => set("campus", e.target.value)}>
                      <option value="">Select campus</option>
                      {campuses.filter((c) => !/^\s*all\b/i.test(c.name)).map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
                    </select>
                  ) : (
                    <select className={inputCls + " cursor-not-allowed bg-slate-100"} value={myCampus} disabled>
                      <option value={myCampus}>{myCampus}</option>
                    </select>
                  )}
                </Prefixed>
              </div>
            </div>
          </div>

          {/* Additional */}
          <div className={card}>
            <SectionHead icon={<FileText className="size-5 text-slate-500" />} title="Additional Information" />
            <div className="grid grid-cols-3 gap-4 p-4">
              <div className="col-span-1">
                <Label text="Residential Address" required />
                <Prefixed icon={<Home className="size-4" />} error={errors.address}>
                  <input className={inputCls} placeholder="Enter residential address" value={form.address} onChange={(e) => set("address", e.target.value)} />
                </Prefixed>
              </div>
              <div className="col-span-1">
                <Label text="Emergency Contact" required />
                <Prefixed icon={<PhoneCall className="size-4" />} error={errors.emergency}>
                  <input className={inputCls} inputMode="numeric" maxLength={12} placeholder="0306-4430079" value={form.emergency} onChange={(e) => set("emergency", formatPhone(e.target.value))} />
                </Prefixed>
              </div>
            </div>
          </div>
        </div>

        {/* Right column */}
        <div className="flex flex-col gap-3">
          <div className={card}>
            <div className="rounded-t-xl bg-blue-50 px-4 py-3 text-base font-semibold text-navy">Staff Photo</div>
            <div className="flex flex-col items-center gap-3 p-5">
              <div className="grid size-44 place-items-center overflow-hidden rounded-full border-2 border-dashed border-sky-300 bg-sky-50">
                {photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photoUrl} alt="Staff preview" className="size-full object-cover" />
                ) : (
                  <User className="size-20 text-brand" />
                )}
              </div>
              <label className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-brand py-3 text-sm font-semibold text-white hover:opacity-90">
                <Upload className="size-4" /> {photo ? "Change Photo" : "Upload Photo"}
                <input type="file" accept=".jpg,.jpeg,.png" className="hidden" onChange={pickPhoto} />
              </label>
              <p className="text-xs text-muted">JPG, PNG (Max 2MB)</p>
              {errors.photo && <p className="text-[0.65rem] text-red-500">{errors.photo}</p>}
            </div>
          </div>

          <div className={card}>
            <div className="flex items-center gap-2 rounded-t-xl bg-blue-50 px-4 py-3 text-base font-semibold text-navy">
              <Paperclip className="size-5 text-brand" /> Upload Documents
            </div>
            <div className="flex flex-col gap-3 p-4">
              {DOCS.map((d) => {
                const file = docs[d.key];
                const err = errors[d.key] || errors[d.key + "_doc"];
                return (
                  <div key={d.key}>
                    <div className={"flex items-center gap-3 rounded-lg border border-dashed bg-white p-3 " + (err ? "border-red-400" : "border-sky-300")}>
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sky-50 text-brand">
                        <Upload className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <b className="block text-xs text-navy">
                          {d.title} {d.required && <span className="text-red-500">*</span>}
                        </b>
                        <span className={"block truncate text-[0.65rem] " + (file ? "text-emerald-600" : "text-muted")}>{file ? file.name : d.note}</span>
                      </div>
                      <label className="cursor-pointer rounded-md bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:opacity-90">
                        {file ? "Change" : "Upload"}
                        <input type="file" accept={d.exts.map((x) => "." + x).join(",")} className="hidden" onChange={(e) => pickDoc(d.key, d.exts, e)} />
                      </label>
                    </div>
                    {err && <p className="mt-1 text-[0.65rem] text-red-500">{err}</p>}
                  </div>
                );
              })}
              <p className="text-[0.7rem] text-muted">Max file size 5MB each. * Required</p>
            </div>
          </div>
        </div>
      </section>

      {/* Footer buttons */}
      <section className="flex items-center justify-between">
        <button type="button" onClick={resetAll} className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-xs font-semibold text-navy hover:bg-slate-50">
          <RotateCcw className="size-4" /> Reset
        </button>
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => router.push("/teachers")} className="rounded-lg border border-slate-300 bg-white px-6 py-2.5 text-xs font-semibold text-navy hover:bg-slate-50">
            Cancel
          </button>
          <button type="button" onClick={save} disabled={busy} className="flex items-center gap-2 rounded-lg bg-brand px-6 py-2.5 text-xs font-semibold text-white disabled:opacity-60">
            <Save className="size-4" /> {busy ? "Saving..." : "Save Staff"}
          </button>
        </div>
      </section>
    </main>
  );
}