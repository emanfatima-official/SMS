"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/components/supabaseClient";

export interface SchoolInfo {
  school_name: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
}

// shown until the saved information is loaded, or if it cannot be loaded
const DEFAULT_INFO: SchoolInfo = {
  school_name: "Muslim Model High School Pattoki",
  tagline: "Knowledge | Discipline | Success",
  address: "",
  phone: "",
  email: "",
};

// Use this in any page or component:  const school = useSchoolInfo();
// then show school.school_name, school.tagline, school.address, school.phone, school.email
export function useSchoolInfo(): SchoolInfo {
  const [info, setInfo] = useState<SchoolInfo>(DEFAULT_INFO);

  useEffect(() => {
    supabase
      .from("school_settings")
      .select("school_name,tagline,address,phone,email")
      .eq("id", 1)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) return;
        setInfo({
          school_name: data.school_name || DEFAULT_INFO.school_name,
          tagline: data.tagline || "",
          address: data.address || "",
          phone: data.phone || "",
          email: data.email || "",
        });
      });
  }, []);

  return info;
}