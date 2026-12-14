"use client";
import { useEffect, useState } from "react";
import { auth, signInMethods } from "@/lib/remote";

// HW3 sign-in: Google, or email and password. Supabase keeps the session on this device.
export function SignIn() {
  const [mode, setMode] = useState<"signup" | "signin">("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const valid = /\S+@\S+\.\S+/.test(email) && password.length >= 8;
  const [google, setGoogle] = useState(false);
  useEffect(() => { void signInMethods().then((m) => setGoogle(m.google)); }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMessage(null);
    const res = mode === "signup" ? await auth.signUp(email.trim(), password) : await auth.signIn(email.trim(), password);
    setBusy(false);
    if (res.error) { setMessage({ kind: "error", text: friendly(res.error.message) }); return; }
    if (mode === "signup" && !res.data.session) setMessage({ kind: "info", text: "Check your inbox and tap the link to confirm your email. Then come back and sign in." });
  }

  async function signInWithGoogle() {
    setBusy(true);
    const { error } = await auth.google();
    if (error) { setBusy(false); setMessage({ kind: "error", text: friendly(error.message) }); }
  }

  return (
    <div className="stack">
      <div>
        <h1>{mode === "signup" ? "Join MOVE!" : "Welcome back"}</h1>
        <p className="muted">{mode === "signup" ? "Create your account. Your plans and score are saved to it." : "Sign in to see your plans and score."}</p>
      </div>
      {google && <>
      <button className="btn ghost" onClick={signInWithGoogle} disabled={busy} data-testid="google">
        <svg className="ic" viewBox="0 0 24 24" aria-hidden><path fill="#4285F4" d="M22.6 12.3c0-.8-.1-1.5-.2-2.3H12v4.3h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8z"/><path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23z"/><path fill="#FBBC05" d="M5.8 14.2a6.6 6.6 0 0 1 0-4.3V7.1H2.1a11 11 0 0 0 0 9.9z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4z"/></svg>
        Continue with Google
      </button>
      <p className="muted small center-text">or with your email</p>
      </>}
      <form className="stack-sm" onSubmit={submit}>
        <label className="field"><span>Email</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" data-testid="email" />
        </label>
        <label className="field"><span>Password (at least 8 characters)</span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "signup" ? "new-password" : "current-password"} data-testid="password" />
        </label>
        {message && <p className={`small ${message.kind === "error" ? "error-text" : "muted"}`} role="alert">{message.text}</p>}
        <button className="btn" type="submit" disabled={!valid || busy} data-testid="email-submit">
          {busy ? "One moment…" : mode === "signup" ? "Create account" : "Sign in"}
        </button>
      </form>
      <button className="linkbtn" onClick={() => { setMode(mode === "signup" ? "signin" : "signup"); setMessage(null); }}>
        {mode === "signup" ? "Already have an account? Sign in" : "New here? Create an account"}
      </button>
    </div>
  );
}

// Supabase's messages, in plain words.
function friendly(msg: string) {
  if (/invalid login/i.test(msg)) return "That email and password don't match. Try again, or create an account.";
  if (/already registered/i.test(msg)) return "There's already an account with this email. Sign in instead.";
  if (/rate limit/i.test(msg)) return "Too many tries in a short time. Wait a minute and try again.";
  if (/provider is not enabled/i.test(msg)) return "Google sign-in isn't switched on yet. Use your email for now.";
  if (/fetch|network/i.test(msg)) return "Can't reach MOVE! right now. Check your connection.";
  return msg;
}
