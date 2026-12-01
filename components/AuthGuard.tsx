"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useEffect, useState, ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/components/supabaseClient";
import { ProfileContext, Profile, Permission } from "@/components/profileContext";

// The permissions of a (non-admin) user: first the permissions of the role,
// then the permissions set only for this user, which win over the role.
// A user without a role works as "Campus Staff". If anything cannot be loaded,
// the user keeps the default access, so nobody is locked out by a loading problem.
async function loadPermissions(userId: string, roleId: string | null): Promise<Record<string, Permission>> {
  const out: Record<string, Permission> = {};
  const add = (rows: any[] | null) =>
    (rows || []).forEach((r) => {
      out[r.module] = {
        level: r.level === "none" || r.level === "view" ? r.level : "edit",
        scope: r.scope === "all" ? "all" : "own",
      };
    });

  let rid = roleId;
  if (!rid) {
    const { data } = await supabase.from("roles").select("id").eq("name", "Campus Staff").maybeSingle();
    rid = data?.id ?? null;
  }
  if (rid) {
    const { data } = await supabase.from("role_permissions").select("module,level,scope").eq("role_id", rid);
    add(data);
  }
  const { data: mine } = await supabase.from("user_permissions").select("module,level,scope").eq("user_id", userId);
  add(mine);
  return out;
}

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

  // the role, campus and permissions of the logged-in user
  useEffect(() => {
    if (!userId) {
      setProfile(null);
      setProfileReady(false);
      return;
    }
    const uid = userId;
    let cancelled = false;
    setProfileReady(false);

    async function load() {
      const { data, error } = await supabase
        .from("profiles")
        .select("id,full_name,role,campus,active,role_id")
        .eq("id", uid)
        .maybeSingle();
      if (cancelled) return;

      if (error) {
        setProfile(null);
        setProfileError("Could not load your profile: " + error.message);
      } else if (!data) {
        setProfile(null);
        setProfileError("This account has no profile yet.");
      } else if (data.active === false) {
        setProfile(null);
        setProfileError("This account has been deactivated.");
      } else if (data.role === "campus" && !data.campus) {
        setProfile(null);
        setProfileError("This account has no campus assigned.");
      } else {
        const isAdmin = data.role === "admin";
        // the administrator can do everything, so nothing is loaded for them
        const permissions = isAdmin ? {} : await loadPermissions(data.id, data.role_id ?? null);
        // modules the owner has switched off for everybody (if this cannot be loaded, nothing is switched off)
        const { data: mods } = await supabase.from("module_settings").select("module,enabled");
        const disabledModules = (mods || []).filter((m: any) => m.enabled === false).map((m: any) => String(m.module));
        if (cancelled) return;
        setProfile({
          id: data.id,
          fullName: data.full_name || "",
          role: isAdmin ? "admin" : "campus",
          campus: data.campus || "",
          permissions,
          disabledModules,
        });
        setProfileError("");
      }
      setProfileReady(true);
    }
    load();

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
