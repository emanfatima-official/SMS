"use client";

// ============================================================
// SCHOOL INFORMATION (naam, tagline, address, phone, email)
// Ye school_settings table se ek baar load hota hai aur har page use kar sakta hai.
// Kisi bhi component mein:   const { school } = useSchool();   phir  {school.school_name}
// Settings > School Information mein Save dabane par setSchool() chalta hai,
// is liye naya naam foran sidebar waghera mein badal jata hai.
// ============================================================
import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { supabase } from "@/components/supabaseClient";

export interface School {
  school_name: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
}

// Jab tak database se na aaye ya masla ho, ye dikhega
export const defaultSchool: School = {
  school_name: "Muslim Model High School Pattoki",
  tagline: "",
  address: "",
  phone: "",
  email: "",
};

const SchoolContext = createContext<{ school: School; setSchool: (s: School) => void }>({
  school: defaultSchool,
  setSchool: () => {},
});

export function SchoolProvider({ children }: { children: ReactNode }) {
  const [school, setSchool] = useState<School>(defaultSchool);

  useEffect(() => {
    async function load() {
      const { data, error } = await supabase
        .from("school_settings")
        .select("school_name,tagline,address,phone,email")
        .eq("id", 1)
        .maybeSingle();
      if (error || !data) return;
      setSchool({
        school_name: data.school_name || defaultSchool.school_name,
        tagline: data.tagline || "",
        address: data.address || "",
        phone: data.phone || "",
        email: data.email || "",
      });
    }
    load();
    // Login ke baad dobara load (login se pehle database shayad na de)
    const { data: sub } = supabase.auth.onAuthStateChange(() => {
      setTimeout(load, 0);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // Browser tab ka title bhi school ka naam ho
  useEffect(() => {
    document.title = school.school_name;
  }, [school.school_name]);

  return <SchoolContext.Provider value={{ school, setSchool }}>{children}</SchoolContext.Provider>;
}

export const useSchool = () => useContext(SchoolContext);