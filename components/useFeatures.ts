"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/components/supabaseClient";

export interface Features {
  fee_change_approval: boolean; // a staff member who changes fees needs the owner's approval
  special_discount: boolean; // the special category discount is applied
  challan_copies: number; // how many copies a challan starts with (1, 2 or 3)
  staff_view_other_campuses: boolean; // campus staff can look at other campuses on the dashboard
}

// the way the system worked before these switches existed
export const DEFAULT_FEATURES: Features = {
  fee_change_approval: true,
  special_discount: true,
  challan_copies: 3,
  staff_view_other_campuses: true,
};

// Use this in any page or component:  const { features, loaded } = useFeatures();
// then check features.fee_change_approval, features.special_discount, ...
// "loaded" becomes true once the saved values have arrived.
export function useFeatures() {
  const [features, setFeatures] = useState<Features>(DEFAULT_FEATURES);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    supabase
      .from("feature_settings")
      .select("fee_change_approval,special_discount,challan_copies,staff_view_other_campuses")
      .eq("id", 1)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setFeatures({
            fee_change_approval: data.fee_change_approval !== false,
            special_discount: data.special_discount !== false,
            challan_copies: [1, 2, 3].includes(Number(data.challan_copies)) ? Number(data.challan_copies) : 3,
            staff_view_other_campuses: data.staff_view_other_campuses !== false,
          });
        }
        setLoaded(true);
      });
  }, []);

  return { features, loaded };
}
