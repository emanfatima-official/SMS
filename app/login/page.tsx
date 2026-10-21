"use client";

import { useState, useEffect, FormEvent, CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { User, Lock, Eye, EyeOff, ArrowRight } from "lucide-react";
import { supabase } from "@/components/supabaseClient";

// A username like "mega" is turned into "mega@mmhs.school" for the login.
// Use the same ending when you create the users in Supabase. A full email also works.
const LOGIN_DOMAIN = "mmhs.school";
const REMEMBER_KEY = "mmhs_remember_username";
const LOGO = "/images/logo.png";

// The design is drawn on a 1536 x 1024 board and the whole board is scaled to fit the screen.
const W = 1536;
const H = 1024;
const NAVY = "#0a2a7a";
const BLUE = "#1a6dff";
const GREY = "#6b7a99";

const abs = (left: number, top: number, extra?: CSSProperties): CSSProperties => ({ position: "absolute", left, top, ...extra });

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [size, setSize] = useState({ w: 0, h: 0 });

  // keep the board fitted to the screen
  useEffect(() => {
    const fit = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  // fill in the username that was remembered last time (the password is never saved)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(REMEMBER_KEY);
      if (saved) setUsername(saved);
    } catch {
      /* ignore */
    }
  }, []);

  const s = size.w ? Math.min(size.w / W, size.h / H) : 1;

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError("");
    const name = username.trim();
    if (!name || !password) {
      setError("Please enter your username and password.");
      return;
    }
    const email = name.includes("@") ? name : `${name.toLowerCase()}@${LOGIN_DOMAIN}`;
    setBusy(true);
    const { error: err } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (err) {
      setError("Wrong username or password.");
      return;
    }
    try {
      if (remember) localStorage.setItem(REMEMBER_KEY, name);
      else localStorage.removeItem(REMEMBER_KEY);
    } catch {
      /* ignore */
    }
    router.replace("/");
  }

  const inputBox: CSSProperties = {
    position: "absolute",
    left: 832,
    width: 468,
    height: 69,
    borderRadius: 35,
    border: "1.5px solid #c7dcff",
    background: "#f1f7ff",
  };
  const inputText: CSSProperties = {
    position: "absolute",
    left: 74,
    right: 20,
    top: 0,
    height: "100%",
    border: "none",
    outline: "none",
    background: "transparent",
    fontSize: 20,
    color: NAVY,
    fontFamily: "inherit",
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 100,
        overflow: "hidden",
        background: "linear-gradient(135deg, #f4f8ff 0%, #ffffff 55%, #eef5ff 100%)",
        fontFamily: "Inter, 'Segoe UI', system-ui, sans-serif",
        visibility: size.w ? "visible" : "hidden",
      }}
    >
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');
        .lg-input::placeholder{color:#7b8aa6;opacity:1}`}</style>

      {/* blue waves in the corners of the screen */}
      <svg style={{ position: "absolute", top: 0, right: 0, width: 440 * s, height: 260 * s }} viewBox="1096 0 440 260" preserveAspectRatio="xMaxYMin meet">
        <defs>
          <linearGradient id="gTop" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#3b9bff" />
            <stop offset="1" stopColor="#0b4fd6" />
          </linearGradient>
        </defs>
        <path d="M1130 0 C1180 80 1330 125 1536 150 L1536 0 Z" fill="#dbeafe" />
        <path d="M1190 0 C1250 90 1420 100 1536 235 L1536 0 Z" fill="url(#gTop)" />
        <path d="M1320 0 C1400 60 1470 90 1536 120 L1536 0 Z" fill="#0b4fd6" />
      </svg>
      <svg style={{ position: "absolute", bottom: 0, left: 0, width: 800 * s, height: 400 * s }} viewBox="0 624 800 400" preserveAspectRatio="xMinYMax meet">
        <defs>
          <linearGradient id="gBottom" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor="#0b4fd6" />
            <stop offset="1" stopColor="#2f86ff" />
          </linearGradient>
        </defs>
        <path d="M0 640 C170 690 330 790 450 880 C550 950 660 1000 790 1024 L0 1024 Z" fill="#dbeafe" />
        <path d="M0 745 C150 780 300 860 420 940 C490 985 570 1010 640 1024 L0 1024 Z" fill="url(#gBottom)" />
      </svg>

      {/* the design board */}
      <div
        style={{
          position: "absolute",
          width: W,
          height: H,
          left: (size.w - W * s) / 2,
          top: (size.h - H * s) / 2,
          transform: `scale(${s})`,
          transformOrigin: "top left",
        }}
      >
        {/* dots and rings */}
        <div style={{ ...abs(45, 42), display: "grid", gridTemplateColumns: "repeat(5, 6px)", columnGap: 18, rowGap: 17 }}>
          {Array.from({ length: 20 }).map((_, i) => <i key={i} style={{ width: 6, height: 6, borderRadius: 3, background: BLUE }} />)}
        </div>
        <div style={{ ...abs(1402, 838), display: "grid", gridTemplateColumns: "repeat(4, 6px)", columnGap: 19, rowGap: 17 }}>
          {Array.from({ length: 16 }).map((_, i) => <i key={i} style={{ width: 6, height: 6, borderRadius: 3, background: BLUE }} />)}
        </div>
        <i style={abs(1105, 36, { width: 16, height: 16, borderRadius: 8, background: BLUE })} />
        <i style={abs(1469, 308, { width: 30, height: 30, borderRadius: 15, border: `4px solid ${BLUE}`, boxSizing: "border-box" })} />
        <i style={abs(80, 859, { width: 30, height: 30, borderRadius: 15, border: "4px solid #ffffff", boxSizing: "border-box" })} />

        {/* left side: logo, name, welcome text */}
        <img src={LOGO} alt="Muslim Model High School Pattoki" style={abs(162, 139, { width: 126, height: 126, objectFit: "contain" })} />
        <div style={abs(311, 155, { fontSize: 31, fontWeight: 700, lineHeight: "35px", color: NAVY, whiteSpace: "nowrap" })}>
          Muslim Model High School
          <br />
          Pattoki
        </div>
        <div style={abs(311, 231, { fontSize: 20, lineHeight: "24px", letterSpacing: 1.2, color: BLUE, whiteSpace: "nowrap" })}>
          Knowledge &nbsp;•&nbsp; Character &nbsp;•&nbsp; Success
        </div>
        <div style={abs(162, 319, { fontSize: 60, fontWeight: 800, lineHeight: "72px", letterSpacing: "-0.03em", color: NAVY, whiteSpace: "nowrap" })}>
          Welcome Back!
        </div>
        <div style={abs(162, 398, { fontSize: 22, lineHeight: "33px", color: GREY, whiteSpace: "nowrap" })}>
          Sign in to your account to access
          <br />
          your learning module.
        </div>

        {/* graduation cap and books */}
        <svg viewBox="0 0 380 260" style={abs(90, 595, { width: 370, height: 253 })}>
          <defs>
            <linearGradient id="book" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#3b8cff" />
              <stop offset="1" stopColor="#0b4fd6" />
            </linearGradient>
          </defs>
          <ellipse cx="170" cy="235" rx="150" ry="14" fill="#0b4fd6" opacity="0.15" />
          <rect x="20" y="170" width="290" height="40" rx="8" fill="url(#book)" />
          <rect x="34" y="176" width="268" height="28" rx="4" fill="#ffffff" />
          <rect x="40" y="130" width="270" height="40" rx="8" fill="url(#book)" />
          <rect x="54" y="136" width="250" height="28" rx="4" fill="#ffffff" />
          <rect x="30" y="92" width="270" height="38" rx="8" fill="url(#book)" />
          <polygon points="165,6 20,58 165,108 310,58" fill="#0b3fa8" />
          <path d="M85 80 L85 118 C85 138 245 138 245 118 L245 80 L165 108 Z" fill="#1a6dff" />
          <line x1="285" y1="62" x2="285" y2="125" stroke="#f5b400" strokeWidth="4" />
          <rect x="277" y="122" width="16" height="30" rx="4" fill="#f5b400" />
          <rect x="318" y="150" width="50" height="62" rx="10" fill="#1a6dff" />
          <rect x="326" y="104" width="7" height="52" rx="2" fill="#1a6dff" transform="rotate(-8 330 130)" />
          <rect x="341" y="98" width="7" height="58" rx="2" fill="#3b8cff" />
          <rect x="355" y="106" width="7" height="50" rx="2" fill="#0b4fd6" transform="rotate(8 358 130)" />
        </svg>

        {/* login card */}
        <div style={abs(790, 133, { width: 551, height: 753, borderRadius: 28, background: "#ffffff", boxShadow: "0 20px 60px rgba(26,109,255,0.15)" })} />
        <img src={LOGO} alt="Logo" style={abs(1005, 175, { width: 120, height: 120, objectFit: "contain" })} />
        <div style={abs(790, 311, { width: 551, textAlign: "center", fontSize: 40, fontWeight: 700, lineHeight: "48px", color: NAVY })}>Login</div>
        <div style={abs(790, 366, { width: 551, textAlign: "center", fontSize: 18, lineHeight: "24px", color: GREY })}>Enter your credentials to continue</div>

        <form onSubmit={handleLogin}>
          {/* username */}
          <div style={{ ...inputBox, top: 421 }}>
            <User size={26} color={NAVY} fill={NAVY} style={abs(26, 21)} />
            <input
              className="lg-input"
              style={inputText}
              placeholder="Username"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>

          {/* password */}
          <div style={{ ...inputBox, top: 512 }}>
            <Lock size={26} color={NAVY} fill={NAVY} style={abs(26, 21)} />
            <input
              className="lg-input"
              style={{ ...inputText, right: 70 }}
              placeholder="Password"
              type={show ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              onClick={() => setShow(!show)}
              aria-label={show ? "Hide password" : "Show password"}
              style={abs(416, 20, { background: "transparent", border: "none", cursor: "pointer", padding: 0 })}
            >
              {show ? <EyeOff size={28} color={NAVY} /> : <Eye size={28} color={NAVY} />}
            </button>
          </div>

          {/* remember me / forgot password */}
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
            style={abs(832, 606, { width: 30, height: 30, accentColor: BLUE, cursor: "pointer" })}
          />
          <div style={abs(878, 609, { fontSize: 18, lineHeight: "24px", color: NAVY })}>Remember me</div>
          <button
            type="button"
            onClick={() => alert("Please contact your administrator to reset your password.")}
            style={abs(1050, 609, { width: 250, textAlign: "right", fontSize: 18, lineHeight: "24px", fontWeight: 500, color: BLUE, background: "transparent", border: "none", cursor: "pointer", padding: 0 })}
          >
            Forgot Password?
          </button>

          {/* login button */}
          <button
            type="submit"
            disabled={busy}
            style={abs(832, 678, {
              width: 468,
              height: 65,
              borderRadius: 33,
              border: "none",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 12,
              fontSize: 22,
              fontWeight: 500,
              color: "#ffffff",
              fontFamily: "inherit",
              background: "linear-gradient(90deg, #2f86ff 0%, #0b4fd6 100%)",
              boxShadow: "0 10px 25px rgba(26,109,255,0.35)",
              opacity: busy ? 0.7 : 1,
            })}
          >
            <ArrowRight size={26} /> {busy ? "Signing in..." : "Login"}
          </button>
        </form>

        {/* OR line and note */}
        <i style={abs(832, 791, { width: 195, height: 1.5, background: "#cfe2ff" })} />
        <i style={abs(1105, 791, { width: 195, height: 1.5, background: "#cfe2ff" })} />
        <div style={abs(790, 780, { width: 551, textAlign: "center", fontSize: 16, lineHeight: "24px", color: GREY })}>OR</div>
        <div style={abs(790, 821, { width: 551, textAlign: "center", fontSize: 14, lineHeight: "24px", color: GREY })}>
          Contact your administrator if you are facing any issues.
        </div>

        {/* error message */}
        {error && (
          <div style={abs(832, 850, { width: 468, textAlign: "center", fontSize: 14, lineHeight: "20px", color: "#dc2626" })}>{error}</div>
        )}
      </div>
    </div>
  );
}