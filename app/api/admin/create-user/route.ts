import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

// Creates a new login account + its profile. Only an active administrator may call it.
// It runs on the server, so the secret key never reaches the browser.
export async function POST(req: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return NextResponse.json(
      { error: "The server is not set up yet. SUPABASE_SERVICE_ROLE_KEY is missing in .env.local." },
      { status: 500 }
    );
  }

  const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

  // 1) who is calling? they must be a logged-in, active administrator
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return NextResponse.json({ error: "You are not logged in." }, { status: 401 });

  const { data: caller, error: callerError } = await admin.auth.getUser(token);
   if (callerError || !caller?.user) {
    return NextResponse.json({ error: "You are not logged in. (" + (callerError?.message || "user not found") + ")" }, { status: 401 });
  }

  const { data: me } = await admin.from("profiles").select("role,active").eq("id", caller.user.id).maybeSingle();
  if (!me || me.role !== "admin" || me.active === false) {
    return NextResponse.json({ error: "Only the owner can add users." }, { status: 403 });
  }

  // 2) check what was sent
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const fullName = String(body.fullName ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const role = body.role === "admin" ? "admin" : "campus";
  const campus = String(body.campus ?? "").trim();

  if (!fullName) return NextResponse.json({ error: "Full name is required." }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "Please enter a valid email." }, { status: 400 });
  if (password.length < 8) return NextResponse.json({ error: "The password must be at least 8 characters." }, { status: 400 });
  if (role === "campus" && !campus) return NextResponse.json({ error: "Please select a campus for a Campus Staff user." }, { status: 400 });

  // 3) create the login account
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (createError || !created?.user) {
    return NextResponse.json({ error: createError?.message || "Could not create the account." }, { status: 400 });
  }

  // 4) create (or complete) the profile of this account
  const { error: profileError } = await admin.from("profiles").upsert({
    id: created.user.id,
    full_name: fullName,
    email,
    role,
    campus: role === "admin" ? null : campus,
    active: true,
  });
  if (profileError) {
    // do not leave a login account without a profile
    await admin.auth.admin.deleteUser(created.user.id);
    return NextResponse.json({ error: "Could not save the profile: " + profileError.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, id: created.user.id });
}
