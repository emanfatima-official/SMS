"use client";

import { useEffect, useState, ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/components/supabaseClient";
import { ProfileContext, Profile } from "@/components/profileContext";

export default function AuthGuard({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileReady, setProfileReady] = useState(false);
  const [profileError, setProfileError] = useState("");

  // who is logged in
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setUserId(data.session?.user.id ?? null);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? null);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // the role and campus of the logged-in user
  useEffect(() => {
    if (!userId) {
      setProfile(null);
      setProfileReady(false);
      return;
    }
    let cancelled = false;
    setProfileReady(false);
    supabase
      .from("profiles")
      .select("id,full_name,role,campus")
      .eq("id", userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          setProfile(null);
          setProfileError("Could not load your profile: " + error.message);
        } else if (!data) {
          setProfile(null);
          setProfileError("This account has no profile yet.");
        } else if (data.role === "campus" && !data.campus) {
          setProfile(null);
          setProfileError("This account has no campus assigned.");
        } else {
          setProfile({
            id: data.id,
            fullName: data.full_name || "",
            role: data.role === "admin" ? "admin" : "campus",
            campus: data.campus || "",
          });
          setProfileError("");
        }
        setProfileReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    if (ready && !userId && pathname !== "/login") router.replace("/login");
  }, [ready, userId, pathname, router]);

  // the login page is always allowed
  if (pathname === "/login") return <>{children}</>;

  // wait for the checks, and show nothing to people who are not logged in
  if (!ready || !userId || !profileReady) return null;

  // logged in, but the account has no role / campus
  if (!profile) {
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", fontFamily: "system-ui, sans-serif", padding: 24 }}>
        <div style={{ maxWidth: 420, textAlign: "center" }}>
          <h2 style={{ color: "#0a2a7a", marginBottom: 8 }}>Access not ready</h2>
          <p style={{ color: "#6b7a99", fontSize: 14, marginBottom: 16 }}>{profileError} Please contact your administrator.</p>
          <button
            type="button"
            onClick={async () => {
              await supabase.auth.signOut();
              router.replace("/login");
            }}
            style={{ background: "#1a6dff", color: "#fff", border: "none", borderRadius: 8, padding: "10px 24px", cursor: "pointer" }}
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  return <ProfileContext.Provider value={profile}>{children}</ProfileContext.Provider>;
}