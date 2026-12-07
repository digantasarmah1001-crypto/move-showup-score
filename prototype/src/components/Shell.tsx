"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useDB } from "@/lib/useDB";
import { me, resetClock, scoreOf } from "@/lib/store";
import { ScoreBadge } from "./ui";

const OPEN_ROUTES = ["/join", "/tester"];

export default function Shell({ children }: { children: React.ReactNode }) {
  const db = useDB();
  const path = usePathname() || "/";
  const router = useRouter();
  const user = db ? me(db) : undefined;
  const open = OPEN_ROUTES.some((r) => path.startsWith(r));

  useEffect(() => {
    if (db && !user && !open) router.replace("/join");
  }, [db, user, open, router]);

  if (!db) return <div className="app"><div className="loading">Loading…</div></div>;
  if (!user && !open) return <div className="app"><div className="loading">…</div></div>;

  const s = user ? scoreOf(db, user.id) : null;
  return (
    <div className="app">
      <header className="top">
        <Link href="/" className="brand">
          {/* eslint-disable-next-line @next/next/no-img-element -- static export, tiny SVG */}
          <img src={`${process.env.NEXT_PUBLIC_BASE_PATH}/logo.svg`} alt="" width={26} height={26} /> MOVE!
        </Link>
        {user && s && (
          <Link href="/me" className="top-score" aria-label="My show-up score">
            <span className="muted small">{user.name}</span> <ScoreBadge score={s.score} size="sm" />
          </Link>
        )}
      </header>
      {db.clockOffset !== 0 && (
        <div className="demo-bar">
          <span className="tag">demo</span> App clock moved forward {Math.round(db.clockOffset / 60000)} min
          <button onClick={resetClock}>back to real time</button>
        </div>
      )}
      <main className="content">{children}</main>
      {user && (
        <nav className="bottom-nav">
          <Link href="/" className={path === "/" ? "on" : ""}>Tonight</Link>
          <Link href="/new" className={path.startsWith("/new") ? "on" : ""}>＋ Post</Link>
          <Link href="/me" className={path.startsWith("/me") ? "on" : ""}>My score</Link>
        </nav>
      )}
    </div>
  );
}
