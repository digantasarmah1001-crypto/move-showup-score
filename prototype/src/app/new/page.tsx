"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { createPlan, demoPeople, joinPlan } from "@/lib/store";
import { useDB } from "@/lib/useDB";
import { setLeaveGuard } from "@/lib/guard";
import { clearDraft, useDraft } from "@/lib/draft";
import { showToast } from "@/lib/toast";
import type { Category } from "@/lib/types";

const CATEGORIES: Category[] = ["Sport", "Drinks", "Walk", "Food", "Culture"];
const STARTS = [30, 60, 120, 180];
const AREAS = ["Poblenou", "Barceloneta", "Gràcia", "El Born", "Eixample", "Sants"];
// Suggested public meeting spots per neighbourhood (safer, and faster to fill in).
const SPOTS: Record<string, string[]> = {
  Poblenou: ["Bogatell beach, lifeguard tower", "Rambla del Poblenou tables", "Parc del Centre del Poblenou"],
  Barceloneta: ["Barceloneta beach, Hotel W end", "Plaça de la Barceloneta", "Port Vell boardwalk"],
  "Gràcia": ["Plaça del Sol", "Bunkers del Carmel", "Plaça de la Virreina"],
  "El Born": ["Passeig del Born", "Parc de la Ciutadella gate", "Santa Maria del Mar steps"],
  Eixample: ["Passeig de Sant Joan", "Jardins de la Torre de les Aigües", "Mercat de Sant Antoni"],
  Sants: ["Parc de l'Espanya Industrial", "Plaça de Sants", "Montjuïc cable car stop"],
};

export default function NewPlan() {
  const router = useRouter();
  const db = useDB();
  const [d, setD] = useDraft("new-plan", { title: "", category: "Walk" as Category, inMin: 60, place: "", area: "Poblenou", spots: 4 });
  const { title, category, inMin, place, area, spots } = d;
  const set = (patch: Partial<typeof d>) => setD((prev) => ({ ...prev, ...patch }));
  const setTitle = (v: string) => set({ title: v });
  const setCategory = (v: Category) => set({ category: v });
  const setInMin = (v: number) => set({ inMin: v });
  const setPlace = (v: string) => set({ place: v });
  const setSpots = (v: number) => set({ spots: v });
  const ok = title.trim().length >= 3 && place.trim().length >= 3;
  const dirty = title.trim().length > 0 || place.trim().length > 0;

  // "Discard draft?" before the back button throws the plan away.
  useEffect(() => {
    setLeaveGuard(dirty ? () => (confirm("Discard this plan? What you typed will be lost.") && (clearDraft("new-plan"), true)) : null);
    return () => setLeaveGuard(null);
  }, [dirty]);

  function publish() {
    setLeaveGuard(null);
    clearDraft("new-plan");
    const id = createPlan({ title, category, place, area, inMin, spots });
    // Demo mode: a couple of demo people join within seconds, so a tester sees a plan fill up.
    const others = (db ? demoPeople(db) : []).slice(0, Math.min(2, spots - 1));
    others.forEach((u, i) => setTimeout(() => joinPlan(id, u), 2500 + i * 3500));
    showToast("Plan posted. People nearby can join now.");
    router.replace(`/plan?id=${id}`);
  }

  return (
    <div className="stack">
      <div><h1>Post a plan</h1><p className="muted">Something for the next few hours. People nearby can join straight away.</p></div>
      <label className="field"><span>What</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Sunset walk on the beach" data-testid="title" />
      </label>
      <div className="field"><span>Type</span>
        <div className="chips wrap">{CATEGORIES.map((c) => (
          <button key={c} type="button" className={`pill ${category === c ? "on" : ""}`} onClick={() => setCategory(c)}>{c}</button>
        ))}</div>
      </div>
      <div className="field"><span>Starts</span>
        <div className="chips wrap">{STARTS.map((m) => (
          <button key={m} type="button" className={`pill ${inMin === m ? "on" : ""}`} onClick={() => setInMin(m)} data-testid={`starts-${m}`}>
            in {m < 60 ? `${m} min` : `${m / 60} h`}
          </button>
        ))}</div>
      </div>
      <label className="field"><span>Neighbourhood</span>
        <select value={area} onChange={(e) => set({ area: e.target.value, place: "" })}>{AREAS.map((a) => <option key={a}>{a}</option>)}</select>
      </label>
      <div className="field"><span>Meeting spot (public places are safest)</span>
        <div className="chips wrap">{SPOTS[area].map((s) => (
          <button key={s} type="button" className={`pill ${place === s ? "on" : ""}`} onClick={() => setPlace(s)} data-testid="spot-suggestion">{s}</button>
        ))}</div>
        <input value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Or type another spot" data-testid="place" />
      </div>
      <label className="field"><span>How many people, including you: <b style={{ color: "var(--text)" }}>{spots}</b></span>
        <input type="range" min={2} max={10} value={spots} onChange={(e) => setSpots(+e.target.value)} />
      </label>
      <div className="sticky-bar"><button className="btn" disabled={!ok} onClick={publish} data-testid="publish">Publish plan</button></div>
    </div>
  );
}
