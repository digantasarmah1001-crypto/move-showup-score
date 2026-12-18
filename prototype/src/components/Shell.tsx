"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useDemoTools } from "@/lib/demo";
import { recovery } from "@/lib/remote";
import { NewPassword } from "./SignIn";
import { useDB, useSaving } from "@/lib/useDB";
import { me, now, resetAll, resetClock } from "@/lib/store";
import { clearPendingSplash, Splash, splashSeen } from "./Splash";
import { canLeave } from "@/lib/guard";
import { hideToast, useToast } from "@/lib/toast";

const OPEN_ROUTES = ["/welcome", "/join", "/tester", "/admin"];
const TAB_ROUTES = ["/", "/plans", "/me", "/done"];

// Where the on-screen back button goes when there is no in-app history (e.g. a shared link).
function parentOf(path: string) {
  if (path.startsWith("/join")) return "/welcome";
  return "/";
}

const Icon = {
  tonight: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>,
  plans: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M8 3v4M16 3v4M4 10h16M9 15l2 2 4-4"/></svg>,
  back: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>,
  profile: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8.5" r="4"/><path d="M4.5 20c1.4-3.6 4.2-5.4 7.5-5.4s6.1 1.8 7.5 5.4"/></svg>,
};

function ToastHost() {
  const t = useToast();
  if (!t) return null;
  return (
    <div className="toast" role="status" data-testid="toast">
      <span>✓ {t.text}</span>
      {t.action && <button onClick={() => { t.action!.run(); hideToast(); }} data-testid="toast-action">{t.action.label}</button>}
    </div>
  );
}

export default function Shell({ children }: { children: React.ReactNode }) {
  const db = useDB();
  const saving = useSaving();
  const raw = usePathname() || "/";
  const path = raw.length > 1 ? raw.replace(/\/$/, "") : raw; // static export adds a trailing slash
  const router = useRouter();
  const user = db ? me(db) : undefined;
  const open = OPEN_ROUTES.some((r) => path.startsWith(r));

  useEffect(() => {
    // Signed in but no profile yet (HW3): finish sign-up first. Otherwise start at the welcome screen.
    if (db && !user && !open) router.replace(db.account ? "/join" : "/welcome");
  }, [db, user, open, router]);

  // Each new screen starts at the top (the browser otherwise keeps the old scroll position).
  useEffect(() => { window.scrollTo(0, 0); }, [path]);

  const demoTools = useDemoTools();
  const recovering = useSyncExternalStore(recovery.subscribe, recovery.active, () => false);
  // Testing tools off: the clock goes back to real time.
  useEffect(() => { if (!demoTools && db && db.clockOffset !== 0) resetClock(); }, [demoTools, db]);

  // Welcome back screen: decided once, the first time a member reaches an app screen in this tab.
  // Not for signed-out people, unfinished sign-ups, the open pages or a password reset.
  const [splash, setSplash] = useState<"wait" | "show" | "done">("wait");
  if (splash === "wait" && user && !open && !(recovering && db?.account)) setSplash(splashSeen() ? "done" : "show");
  // No welcome screen after all (signed out, an open page, already seen): drop the early picture.
  useEffect(() => { if (splash === "done" || (db && !user) || open) clearPendingSplash(); }, [splash, db, user, open]);

  // Skeleton screen while the local data loads (feels faster than a spinner).
  if (!db || (!user && !open)) return <div className="app"><div className="loading"><div className="skel" /><div className="skel" /></div></div>;

  // Came back from a password-reset link: choose the new password before anything else.
  if (recovering && db.account) return <div className="app"><main className="content"><NewPassword /></main><ToastHost /></div>;

  // Suspended by the team: nothing else in the app until it's lifted.
  if (user?.suspended && !path.startsWith("/welcome")) return (
    <div className="app"><main className="content"><div className="stack" data-testid="suspended">
      <h1>Your account is suspended</h1>
      <p className="muted">The MOVE! team suspended your account, so you can&apos;t post, join, chat or rate for now. Your plans that hadn&apos;t started were cancelled without any effect on your score.</p>
      <button className="btn ghost" onClick={() => void resetAll()}>Sign out</button>
    </div></main><ToastHost /></div>
  );

  // The welcome screen is the first thing the app shows: full screen, no header or tabs.
  if (path.startsWith("/welcome")) return <div className="app app-welcome">{children}</div>;

  const isTab = TAB_ROUTES.includes(path);
  const showBack = !isTab; // tab pages are top level: no back arrow
  const stickyPage = path.startsWith("/plan?") || path === "/plan" || path.startsWith("/rate") || path.startsWith("/chat") || path.startsWith("/new") || path.startsWith("/join");
  const goBack = () => {
    if (!canLeave()) return;
    if (window.history.length > 1) router.back();
    else router.push(parentOf(path));
  };
  return (
    <div className="app">
      <header className="top">
        {showBack && <button className="back" onClick={goBack} aria-label="Back" data-testid="back">{Icon.back}</button>}
        <Link href="/" className="brand">
          {/* eslint-disable-next-line @next/next/no-img-element -- static export, tiny SVG */}
          <img src={`${process.env.NEXT_PUBLIC_BASE_PATH}/logo.svg`} alt="" width={28} height={28} /> MOVE!
        </Link>
        {saving && <span className="saving small muted" data-saving role="status">Saving…</span>}
      </header>
      {demoTools && db.clockOffset !== 0 && (
        <div className="demo-bar">
          <span className="tag">demo</span> Clock moved {Math.round(db.clockOffset / 60000)} min ahead
          <button onClick={resetClock}>Back to real time</button>
        </div>
      )}
      <main className={`content ${stickyPage ? "has-sticky" : ""}`}><div key={path} className={`page ${isTab ? "" : "slide"}`}>{children}</div></main>
      {user && isTab && (
        <nav className="tabbar" aria-label="Main">
          <Link href="/" className={path === "/" ? "on" : ""}>{Icon.tonight}Today</Link>
          <Link href="/plans" className={path.startsWith("/plans") ? "on" : ""} data-testid="tab-plans">{Icon.plans}My plans</Link>
          <Link href="/me" className={path.startsWith("/me") ? "on" : ""} data-testid="tab-profile">{Icon.profile}Profile</Link>
        </nav>
      )}
      <ToastHost />
      {splash === "show" && <Splash t={now(db)} onDone={() => setSplash("done")} />}
    </div>
  );
}
