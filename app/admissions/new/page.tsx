"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, RotateCcw, FileBadge, Clock, User, Building2, UsersRound, Wallet, StickyNote, Zap, Send, Printer, CheckCircle2, Plus } from "lucide-react";
import { supabase } from "@/components/supabaseClient";
import { GRADES } from "@/components/gradeData";
import { campuses as allCampuses } from "@/components/campusData";
import { SPECIAL_CATEGORIES, SPECIAL_DISCOUNT, isSpecial, concessionFor } from "@/components/feeRules";
import { currentPeriods } from "@/components/feeGenerator";
import ChallanSheet, { challanNo, ChallanData } from "@/components/ChallanSheet";
import { useProfile } from "@/components/profileContext";

// remove any "All Campuses" entry from campusData
const campuses = allCampuses.filter((c) => !/^\s*all\b/i.test(c.name));

const field = "flex w-full items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs";
const label = "mb-1 block text-xs font-medium text-navy";
const input = "w-full text-xs outline-none placeholder:text-slate-400 bg-transparent";
const card = "rounded-xl bg-white p-4 shadow-sm";

function sameText(a: unknown, b: unknown) {
  return String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
}

// Every new application starts with this status. It is shown on the page and saved to the database.
const NEW_STATUS = "Pending";
const statusColor: Record<string, string> = {
  Pending: "text-orange-500",
  Approved: "text-emerald-600",
  Rejected: "text-red-500",
};

// Converts 24-12-2004, 24/12/2004, 24.12.2004 or 2004-12-24 to YYYY-MM-DD. Returns null for an invalid date.
function toISODate(value: string): string | null {
  const v = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const dt = new Date(v);
    return !isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === v ? v : null;
  }
  const m = v.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
  if (!m) return null;
  const [, d, mo, y] = m;
  const iso = `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const dt = new Date(iso);
  return !isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === iso ? iso : null;
}

// Reads the highest Application ID from the database and returns the next one, like APP-0005
async function fetchNextAppNumber(): Promise<string> {
  const { data } = await supabase.from("applications").select("application_number");
  const highest = (data || []).reduce(
    (max: number, r: { application_number: string | null }) =>
      Math.max(max, parseInt(String(r.application_number ?? "").replace(/\D/g, ""), 10) || 0),
    0
  );
  return "APP-" + String(highest + 1).padStart(4, "0");
}

const emptyForm = {
  name: "", date_of_birth: "", gender: "", cnic: "", mobile_number: "", email: "", previous_school: "",
  grade: "", section: "", campus: "", branch: "", admission_type: "", roll_no: "", session_year: "",
  registration_number: "", father_name: "", mother_name: "", guardian_phone: "", relation: "",
  registration_fee: "", monthly_fee: "", annual_charges: "", special_category: "",
  remarks: "", notes: "",
};

export default function NewApplication() {
  const router = useRouter();

  // the admin can choose any campus, a campus user can only admit students into their own campus
  const { isAdmin, campus: myCampus } = useProfile();

  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [classesList, setClassesList] = useState<{ grade: string; section: string }[]>([]);
  const [usedNumbers, setUsedNumbers] = useState<string[]>([]);
  const [appId, setAppId] = useState("");
  const [structure, setStructure] = useState<Record<string, any>>({});
  const [challan, setChallan] = useState<ChallanData | null>(null);
  const [copies, setCopies] = useState(3);

  // the campus that is really used for this application
  const campusValue = isAdmin ? form.campus : myCampus;
  const campusChoices = isAdmin ? campuses : campuses.filter((c) => sameText(c.name, myCampus));

  function update(key: keyof typeof form, value: string) {
    setForm({ ...form, [key]: value });
  }

  useEffect(() => {
    supabase.from("classes").select("grade, section").then(({ data, error }) => {
      if (!error && data) setClassesList(data as { grade: string; section: string }[]);
    });
  }, []);

  // the fee of every class, from the Fee Structure page
  useEffect(() => {
    supabase.from("fee_structure").select("*").then(({ data, error }) => {
      if (error) {
        console.log(error);
        return;
      }
      const m: Record<string, any> = {};
      (data || []).forEach((r: any) => (m[r.grade] = r));
      setStructure(m);
    });
  }, []);

  // when the class is chosen, the fees are filled in from the Fee Structure
  useEffect(() => {
    const row = structure[form.grade];
    const val = (n: unknown) => (Number(n) > 0 ? String(Number(n)) : "");
    setForm((prev) => ({
      ...prev,
      registration_fee: row ? val(row.registration_fee) : "",
      monthly_fee: row ? val(row.monthly_fee) : "",
      annual_charges: row ? val(row.annual_charges) : "",
    }));
  }, [form.grade, structure]);

  // the next Application ID, read from the database
  useEffect(() => {
    fetchNextAppNumber().then(setAppId);
  }, []);

  // load the registration numbers that already exist, so a new number never repeats
  useEffect(() => {
    async function loadUsed() {
      const [a, s] = await Promise.all([
        supabase.from("applications").select("registration_number"),
        supabase.from("students").select("registration_number"),
      ]);
      const list = [...(a.data || []), ...(s.data || [])]
        .map((r: { registration_number: string | null }) => String(r.registration_number ?? ""))
        .filter(Boolean);
      setUsedNumbers(list);
    }
    loadUsed();
  }, []);

  useEffect(() => {
    if (!form.gender) return;
    const prefix = form.gender === "Girl" ? "F" : "B";
    const used = new Set(usedNumbers);
    let code = "";
    do {
      code = prefix + "-" + Math.floor(1000 + Math.random() * 9000);
    } while (used.has(code));
    setForm((prev) => ({ ...prev, registration_number: code }));
  }, [form.gender, usedNumbers]);

  const sectionsForGrade = Array.from(
    new Set(classesList.filter((c) => c.grade === form.grade).map((c) => c.section))
  );

  const grossFee =
    (Number(form.registration_fee) || 0) + (Number(form.monthly_fee) || 0) + (Number(form.annual_charges) || 0);
  const concession = concessionFor(form.special_category, grossFee);
  const totalFee = grossFee - concession;

  async function handleSave() {
    if (!form.name || !form.grade) {
      alert("Full Name and Class Applying For are required.");
      return;
    }
    if (grossFee <= 0) {
      alert("The fee of " + form.grade + " is not set yet. Please set it in Fee Management > Fee Structure first.");
      return;
    }
    if (!campusValue) {
      alert("Please select a Campus.");
      return;
    }
    if (!form.section) {
      alert("Please select a section. If the list is empty, create a section for this class in Classes first.");
      return;
    }
    if (!form.gender) {
      alert("Please select a Gender.");
      return;
    }
    const dob = form.date_of_birth ? toISODate(form.date_of_birth) : null;
    if (form.date_of_birth && !dob) {
      alert("Date of Birth is not valid. Please use dd-mm-yyyy, for example 24-12-2004.");
      return;
    }
    setSaving(true);

    // read the Application ID again, in case another application was saved in the meantime
    const applicationNumber = await fetchNextAppNumber();
    const category = isSpecial(form.special_category) ? form.special_category : "None";

    const { error: applicationError } = await supabase.from("applications").insert({
      application_number: applicationNumber,
      name: form.name,
      grade: form.grade,
      campus: campusValue,
      status: NEW_STATUS,
      date_of_birth: dob,
      gender: form.gender,
      cnic: form.cnic,
      mobile_number: form.mobile_number,
      email: form.email,
      previous_school: form.previous_school,
      section: form.section,
      branch: form.branch,
      admission_type: form.admission_type,
      roll_no: form.roll_no,
      session_year: form.session_year,
      registration_number: form.registration_number,
      father_name: form.father_name,
      mother_name: form.mother_name,
      guardian_phone: form.guardian_phone,
      relation: form.relation,
      registration_fee: Number(form.registration_fee) || 0,
      monthly_fee: Number(form.monthly_fee) || 0,
      annual_charges: Number(form.annual_charges) || 0,
      special_category: category,
      concession,
      remarks: form.remarks,
      notes: form.notes,
    });

    if (applicationError) {
      setSaving(false);
      alert("Could not save: " + applicationError.message);
      return;
    }

    const { data: newStudent, error: studentError } = await supabase
      .from("students")
      .insert({
        name: form.name,
        father: form.father_name,
        father_name: form.father_name,
        grade: form.grade,
        section: form.section,
        campus: campusValue,
        gender: form.gender,
        status: "New Admission",
        date_of_birth: dob,
        phone: form.mobile_number,
        cnic: form.cnic,
        roll_number: form.roll_no,
        admission_date: new Date().toISOString().slice(0, 10),
        previous_school: form.previous_school,
        registration_number: form.registration_number,
        special_category: category,
        concession,
      })
      .select("id")
      .single();

    if (studentError || !newStudent) {
      setSaving(false);
      alert("The application was saved, but there was a problem adding the student to the Students List: " + (studentError?.message || "unknown error"));
      router.push("/admissions");
      return;
    }

    // create the fee records of this student, so they show up in Collect Fee
    // Registration Fee and Annual Charges belong to the session, Monthly Fee belongs to the month
    const today = new Date().toISOString().slice(0, 10);
    const per = currentPeriods();
    const base = [
      { fee_type: "Registration Fee", amount: Number(form.registration_fee) || 0, period: per.session },
      { fee_type: "Monthly Fee", amount: Number(form.monthly_fee) || 0, period: per.month },
      { fee_type: "Annual Charges", amount: Number(form.annual_charges) || 0, period: per.session },
    ];

    // the concession is taken off the Monthly Fee first, then the next fees if that is not enough
    let left = concession;
    ["Monthly Fee", "Registration Fee", "Annual Charges"].forEach((type) => {
      const line = base.find((b) => b.fee_type === type);
      if (line && left > 0 && line.amount > 0) {
        const cut = Math.min(left, line.amount);
        line.amount -= cut;
        left -= cut;
      }
    });
    const feeLines = base.filter((f) => f.amount > 0);

    if (feeLines.length > 0) {
      const { error: feeError } = await supabase.from("student_fees").insert(
        feeLines.map((f) => ({
          student_id: newStudent.id,
          student_name: form.name,
          grade: form.grade,
          roll_no: form.roll_no,
          campus: campusValue,
          fee_type: f.fee_type,
          amount: f.amount,
          paid_amount: 0,
          status: "Pending",
          due_date: today,
          period: f.period,
        }))
      );
      if (feeError) alert("The application and student were saved, but the fee records could not be created: " + feeError.message + ". You can add them from Collect Fee.");
    }

    // show the fee challan of this student on this same screen
    const challanTotal = feeLines.reduce((s, f) => s + f.amount, 0);
    setChallan({
      no: challanNo(String(newStudent.id)),
      studentName: form.name,
      registrationNo: form.registration_number,
      rollNo: form.roll_no,
      className: form.grade,
      fatherName: form.father_name,
      campusLabel: /campus/i.test(campusValue) ? campusValue : campusValue + " Campus",
      dueDate: today,
      heads: feeLines.map((f) => ({ name: f.fee_type, amount: f.amount })),
      total: challanTotal,
      special: isSpecial(category) ? { category, concession } : null,
    });
    setUsedNumbers((prev) => [...prev, form.registration_number]);
    setSaving(false);
    window.scrollTo({ top: 0 });
  }

  function addAnother() {
    setChallan(null);
    setForm(emptyForm);
    fetchNextAppNumber().then(setAppId);
  }

  const text = (key: keyof typeof form, lbl: string, ph: string, extra?: string) => (
    <div>
      <label className={label}>{lbl}</label>
      <div className={field}><input className={input + (extra ? " " + extra : "")} placeholder={ph} value={form[key]} onChange={(e) => update(key, e.target.value)} /></div>
    </div>
  );
  // the fee boxes are filled from the Fee Structure, so they can only be read
  const money = (key: keyof typeof form, lbl: string) => (
    <div>
      <label className={label}>{lbl}</label>
      <div className={field + " bg-slate-50"}>
        <span className="text-muted">Rs</span>
        <input className={input + " font-medium text-navy"} placeholder="0" value={form[key]} readOnly />
      </div>
    </div>
  );

  // ---------- After submit: the fee challan of the new student ----------
  if (challan) {
    return (
      <main className="flex flex-col gap-4 p-4">
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 print:hidden">
          <div className="flex items-center gap-3 text-emerald-800">
            <CheckCircle2 className="size-8 shrink-0" />
            <div>
              <h1 className="text-lg font-bold">Application submitted</h1>
              <p className="text-xs">
                {challan.studentName} has been added to the Students List with the status &quot;New Admission&quot;. The fee challan is below. Print it and give it to the parent.
                The admission will be approved once the Registration Fee and Annual Charges are paid in full.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-navy outline-none" value={copies} onChange={(e) => setCopies(Number(e.target.value))}>
              <option value={1}>1 Copy</option>
              <option value={2}>2 Copies</option>
              <option value={3}>3 Copies</option>
            </select>
            <button type="button" onClick={() => window.print()} className="flex items-center gap-2 rounded-lg bg-brand px-5 py-2 text-xs font-medium text-white hover:opacity-90">
              <Printer className="size-4" /> Print Challan
            </button>
            <button type="button" onClick={addAnother} className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs text-navy">
              <Plus className="size-4" /> Add Another Application
            </button>
            <Link href="/admissions" className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs text-navy">
              <ArrowLeft className="size-4" /> Back to Applications
            </Link>
          </div>
        </section>

        <ChallanSheet data={challan} copies={copies} />
      </main>
    );
  }

  return (
    <main className="flex flex-col gap-3 p-4">
      <Link href="/admissions" className="flex w-fit items-center gap-1 text-xs text-muted hover:text-brand">
        <ArrowLeft className="size-4" /> Back to Applications
      </Link>

      <section className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="grid size-11 shrink-0 place-items-center rounded-full bg-brand text-white"><FileBadge className="size-5" /></div>
          <div>
            <h1 className="text-xl font-bold text-navy">Add New Admission Application</h1>
            <p className="text-xs text-muted">Fill in all the details below to submit a new admission request.</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setForm(emptyForm)} className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-navy">
            <RotateCcw className="size-4" /> Reset Form
          </button>
          <div className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs">
            <FileBadge className="size-4 text-brand" />
            <div><div className="text-[0.6rem] text-muted">Application ID</div><b>{appId || "..."}</b></div>
          </div>
          <div className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs">
            <Clock className={"size-4 " + (statusColor[NEW_STATUS] || "text-slate-500")} />
            <div><div className="text-[0.6rem] text-muted">Status</div><b className={statusColor[NEW_STATUS] || "text-slate-500"}>{NEW_STATUS}</b></div>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-[1.4fr_1fr] gap-3">
        <div className={card}>
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy"><User className="size-4" /> Student Information</h3>
          <div className="grid grid-cols-3 gap-3">
            {text("name", "Full Name *", "Enter student full name")}
            <div>
              <label className={label}>Date of Birth *</label>
              <div className={field}><input type="text" inputMode="numeric" className={input} placeholder="dd-mm-yyyy" value={form.date_of_birth} onChange={(e) => update("date_of_birth", e.target.value)} /></div>
            </div>
            <div>
              <label className={label}>Gender *</label>
              <div className={field}>
                <select className={input} value={form.gender} onChange={(e) => update("gender", e.target.value)}>
                  <option value="">Select gender</option>
                  <option value="Boy">Boy</option>
                  <option value="Girl">Girl</option>
                </select>
              </div>
            </div>
            {text("cnic", "CNIC / B-Form No.", "Enter CNIC or B-Form number")}
            {text("mobile_number", "Mobile Number *", "Enter mobile number")}
            {text("email", "Email Address", "Enter email address")}
            {text("previous_school", "Previous School (if any)", "Enter previous school name")}
            <div>
              <label className={label}>Class Applying For *</label>
              <div className={field}>
                <select className={input} value={form.grade} onChange={(e) => setForm({ ...form, grade: e.target.value, section: "" })}>
                  <option value="">Select class</option>
                  {GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className={label}>Section *</label>
              <div className={field}>
                <select className={input} value={form.section} onChange={(e) => update("section", e.target.value)} disabled={!form.grade}>
                  <option value="">
                    {!form.grade ? "Select class first" : sectionsForGrade.length === 0 ? "No section found" : "Select section"}
                  </option>
                  {sectionsForGrade.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>
          </div>
        </div>

        <div className={card}>
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy"><Building2 className="size-4" /> Campus Details</h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>Campus *</label>
              <div className={field}>
                <select className={input} value={campusValue} disabled={!isAdmin} onChange={(e) => update("campus", e.target.value)}>
                  {isAdmin && <option value="">Select campus</option>}
                  {campusChoices.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
                </select>
              </div>
            </div>
            {text("branch", "Branch / Location *", "Enter branch / location")}
            {text("admission_type", "Admission Type *", "e.g. New / Transfer")}
            {text("roll_no", "Roll No. (if any)", "Enter roll number")}
            {text("session_year", "Admission Session / Year *", "e.g. 2025-2026")}
            <div>
              <label className={label}>Registration Number</label>
              <div className={field}><input className={input + " font-semibold text-navy"} placeholder="Select gender first" value={form.registration_number} readOnly /></div>
            </div>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3">
        <div className={card}>
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy"><UsersRound className="size-4" /> Parent / Guardian Information</h3>
          <div className="grid grid-cols-2 gap-3">
            {text("father_name", "Father's Name *", "Enter father's name")}
            {text("mother_name", "Mother's Name", "Enter mother's name")}
            {text("guardian_phone", "Guardian Phone *", "Enter phone number")}
            {text("relation", "Relation *", "e.g. Father")}
          </div>
        </div>

        <div className={card}>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-navy"><Wallet className="size-4" /> Fee Details</h3>
            <span className="rounded-full bg-violet-100 px-2 py-1 text-[0.6rem] font-semibold text-violet-700">Total fee: Rs {totalFee.toFixed(2)}</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {money("registration_fee", "Registration Fee")}
            {money("monthly_fee", "Monthly Fee")}
            {money("annual_charges", "Annual Charges")}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <label className={label}>Special Category</label>
              <div className={field}>
                <select className={input} value={form.special_category} onChange={(e) => update("special_category", e.target.value)}>
                  <option value="">None</option>
                  {SPECIAL_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>
            {text("remarks", "Remarks", "Enter remarks (optional)")}
          </div>
          {!form.grade && (
            <p className="mt-2 rounded-lg bg-blue-50 px-3 py-2 text-[0.7rem] text-navy">Select a class and the fees are filled in from the Fee Structure.</p>
          )}
          {form.grade && grossFee <= 0 && (
            <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[0.7rem] text-amber-700">
              The fee of {form.grade} is not set yet. Please set it in Fee Management &gt; Fee Structure.
            </p>
          )}
          {isSpecial(form.special_category) && grossFee > 0 && (
            <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-[0.7rem] text-emerald-700">
              Special category student: concession of Rs {SPECIAL_DISCOUNT} is taken off the total fee (Rs {grossFee.toFixed(2)} - Rs {concession.toFixed(2)}).
            </p>
          )}
        </div>
      </section>

      <section className="grid grid-cols-[2fr_1fr] gap-3">
        <div className={card}>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-navy"><StickyNote className="size-4" /> Notes / Remarks</h3>
          <textarea className="h-24 w-full resize-none rounded-lg border border-slate-300 p-2 text-xs outline-none" placeholder="Enter any additional notes or remarks..." value={form.notes} onChange={(e) => update("notes", e.target.value)} />
        </div>
        <div className={card}>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-navy"><Zap className="size-4" /> Quick Actions</h3>
          <button onClick={handleSave} disabled={saving} className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand py-2 text-xs text-white disabled:opacity-60">
            <Send className="size-4" /> {saving ? "Saving..." : "Submit Application"}
          </button>
        </div>
      </section>
    </main>
  );
}