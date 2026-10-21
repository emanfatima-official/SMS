"use client";

import { createContext, useContext } from "react";

export interface Profile {
  id: string;
  fullName: string;
  role: "admin" | "campus";
  campus: string;
}

export const ProfileContext = createContext<Profile | null>(null);

function sameText(a: unknown, b: unknown) {
  return String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
}

// Use this in any page:
//   const { isAdmin, campus, ownsCampus } = useProfile();
// - isAdmin: true for the administrator
// - campus: "" for the administrator, otherwise the campus of the logged-in user
// - ownsCampus(x): true if the user may add / edit / delete records of campus x
export function useProfile() {
  const profile = useContext(ProfileContext);
  const isAdmin = profile?.role === "admin";
  return {
    profile,
    isAdmin,
    campus: isAdmin ? "" : profile?.campus ?? "",
    ownsCampus: (c: unknown) => isAdmin || (!!profile?.campus && sameText(c, profile.campus)),
  };
}