"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { auth, recovery, signInMethods } from "@/lib/remote";
import { showToast } from "@/lib/toast";

const validEmail = (e: string) => /^\S+@\S+\.\S+$/.test(e.trim());

// HW3 sign-in: Google, or email and password. Supabase keeps the session on this device.
export function SignIn() {
  const [mode, setMode] = useState<"signup" | "signin" | "reset">("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [tried, setTried] = useState(false); // show field errors only after the first try
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  // Shown straight away; hidden only if Supabase says Google sign-in is switched off.
  const [google, setGoogle] = useState(true);
  useEffect(() => { void signInMethods().then((m) => setGoogle(m.google)); }, []);
  const blocked = useSyncExternalStore(noSubscribe, googleBlocked, () => null); // read on the phone only
  const [copied, setCopied] = useState(false);

  const emailError = !validEmail(email) ? "Enter an email like name@example.com" : null;
  const passwordError = mode !== "reset" && password.length < 8 ? `Use at least 8 characters${password.length ? ` (${password.length} so far)` : ""}` : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (emailError || passwordError) return;
    setBusy(true); setMessage(null);
    if (mode === "reset") {
      const { error } = await auth.resetPassword(email.trim());
      setBusy(false);
      setMessage(error ? { kind: "error", text: friendly(error.message) } : { kind: "info", text: `If there's an account for ${email.trim()}, a link to choose a new password is on its way. Check your inbox.` });
      return;
    }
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

  const switchTo = (m: typeof mode) => { setMode(m); setMessage(null); setTried(false); };
  const title = mode === "signup" ? "Create your account" : mode === "signin" ? "Welcome back" : "Reset your password";
  const lead = mode === "signup" ? "Step 1 of 2. Your plans and show-up score are saved to your account."
    : mode === "signin" ? "Sign in to see your plans and score." : "We'll email you a link to choose a new password.";

  return (
    <div className="stack">
      <div><h1>{title}</h1><p className="muted">{lead}</p></div>
      {google && mode !== "reset" && blocked && <>
        <div className="card soft small" data-testid="google-blocked">
          {blocked === "inapp"
            ? <>Google sign-in doesn&apos;t work inside this app&apos;s browser. Open MOVE! in Chrome or Safari (the ⋯ menu, then Open in browser), or use your email below.</>
            : <>Google sign-in opens in Safari and can&apos;t come back to the home-screen app. Use your email below, or open MOVE! in Safari to use Google.</>}
          {blocked === "inapp" && (
            <button className="btn ghost sm" style={{ marginTop: 10 }} onClick={() => { void navigator.clipboard?.writeText(window.location.origin + window.location.pathname.replace(/join\/?$/, "")); setCopied(true); }}>
              {copied ? "Link copied" : "Copy the link"}
            </button>
          )}
        </div>
        <p className="muted small center-text">or with your email</p>
      </>}
      {google && mode !== "reset" && !blocked && <>
        <button className="btn ghost" onClick={signInWithGoogle} disabled={busy} data-testid="google">
          <svg className="ic" viewBox="0 0 24 24" aria-hidden><path fill="#4285F4" d="M22.6 12.3c0-.8-.1-1.5-.2-2.3H12v4.3h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8z"/><path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23z"/><path fill="#FBBC05" d="M5.8 14.2a6.6 6.6 0 0 1 0-4.3V7.1H2.1a11 11 0 0 0 0 9.9z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4z"/></svg>
          Continue with Google
        </button>
        <p className="muted small center-text">or with your email</p>
      </>}
      <form className="stack-sm" onSubmit={submit} noValidate>
        <label className="field"><span>Email</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" aria-invalid={tried && !!emailError} data-testid="email" />
          {tried && emailError && <span className="field-error" role="alert">{emailError}</span>}
        </label>
        {mode !== "reset" && (
          <label className="field"><span>Password</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "signup" ? "new-password" : "current-password"} aria-invalid={tried && !!passwordError} data-testid="password" />
            {tried && passwordError ? <span className="field-error" role="alert">{passwordError}</span> : mode === "signup" && <span className="note">At least 8 characters</span>}
          </label>
        )}
        {message && <p className={`small ${message.kind === "error" ? "error-text" : "muted"}`} role="alert">{message.text}</p>}
        <button className="btn" type="submit" disabled={busy} data-testid="email-submit">
          {busy ? "One moment…" : mode === "signup" ? "Create account" : mode === "signin" ? "Sign in" : "Email me a link"}
        </button>
      </form>
      {mode === "signin" && <button className="linkbtn" onClick={() => switchTo("reset")} data-testid="forgot">Forgot your password?</button>}
      <button className="linkbtn" onClick={() => switchTo(mode === "signup" ? "signin" : "signup")} data-testid="switch-mode">
        {mode === "signup" ? "Already have an account? Sign in" : "New here? Create an account"}
      </button>
    </div>
  );
}

// Shown after opening a password-reset link.
export function NewPassword() {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) { setError("Use at least 8 characters"); return; }
    setBusy(true);
    const { error: err } = await auth.newPassword(password);
    setBusy(false);
    if (err) { setError(friendly(err.message)); return; }
    recovery.set(false);
    showToast("Password changed. You're signed in.");
  }
  return (
    <form className="stack" onSubmit={save} noValidate>
      <div><h1>Choose a new password</h1><p className="muted">Then you&apos;re back in.</p></div>
      <label className="field"><span>New password</span>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" data-testid="new-password" />
        {error ? <span className="field-error" role="alert">{error}</span> : <span className="note">At least 8 characters</span>}
      </label>
      <button className="btn" type="submit" disabled={busy}>{busy ? "Saving…" : "Save password"}</button>
    </form>
  );
}

// Supabase's messages, in plain words.
function friendly(msg: string) {
  if (/invalid login/i.test(msg)) return "That email and password don't match. Try again, reset your password, or create an account.";
  if (/already registered/i.test(msg)) return "There's already an account with this email. Sign in instead.";
  if (/rate limit|security purposes/i.test(msg)) return "Too many emails or tries in a short time. Wait a few minutes and try again.";
  if (/provider is not enabled/i.test(msg)) return "Google sign-in isn't switched on yet. Use your email for now.";
  if (/same.*password|different from the old/i.test(msg)) return "Choose a password you haven't used here before.";
  if (/fetch|network/i.test(msg)) return "Can't reach MOVE! right now. Check your connection.";
  return msg;
}

const noSubscribe = () => () => {};

// Where Google sign-in can't finish: other apps' built-in browsers (Google refuses them: "disallowed_useragent")
// and the home-screen app on iPhone (Google opens in Safari, and the sign-in never comes back to the app).
function googleBlocked(): "inapp" | "ios-app" | null {
  const ua = navigator.userAgent;
  if (/Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|BytedanceWebview|Snapchat|LinkedInApp|Line\//i.test(ua)) return "inapp";
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (standalone && /iPhone|iPad|iPod/.test(ua)) return "ios-app";
  return null;
}
