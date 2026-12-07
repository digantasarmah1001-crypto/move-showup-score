"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createPlan, joinPlan, SEEDED_PEOPLE } from "@/lib/store";
import type { Category } from "@/lib/types";

const CATEGORIES: Category[] = ["Sport", "Drinks", "Walk", "Food", "Culture"];
const STARTS = [30, 60, 120, 180];
const AREAS = ["Poblenou", "Barceloneta", "Gràcia", "El Born", "Eixample", "Sants"];

export default function NewPlan() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<Category>("Walk");
  const [inMin, setInMin] = useState(60);
  const [place, setPlace] = useState("");
  const [area, setArea] = useState("Poblenou");
  const [spots, setSpots] = useState(4);
  const ok = title.trim().length >= 3 && place.trim().length >= 3;

  function publish() {
    const id = createPlan({ title, category, place, area, inMin, spots });
    // Simulated: a couple of people nearby join within seconds (real users do this in HW3).
    const others = SEEDED_PEOPLE.filter((p) => p !== "leo").slice(0, Math.min(2, spots - 1));
    others.forEach((u, i) => setTimeout(() => joinPlan(id, u), 2500 + i * 3500));
    router.push(`/plan?id=${id}`);
  }

  return (
    <div className="stack">
      <h1>Post a plan</h1>
      <p className="muted">Something for the next few hours. People nearby can join straight away.</p>
      <label className="field"><span>What</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Sunset walk on the beach" data-testid="title" />
      </label>
      <div className="field"><span>Type</span>
        <div className="chips">{CATEGORIES.map((c) => (
          <button key={c} type="button" className={`chip ${category === c ? "on" : ""}`} onClick={() => setCategory(c)}>{c}</button>
        ))}</div>
      </div>
      <div className="field"><span>Starts</span>
        <div className="chips">{STARTS.map((m) => (
          <button key={m} type="button" className={`chip ${inMin === m ? "on" : ""}`} onClick={() => setInMin(m)} data-testid={`starts-${m}`}>
            in {m < 60 ? `${m} min` : `${m / 60} h`}
          </button>
        ))}</div>
      </div>
      <label className="field"><span>Where exactly</span>
        <input value={place} onChange={(e) => setPlace(e.target.value)} placeholder="e.g. Bogatell beach, lifeguard tower" data-testid="place" />
      </label>
      <label className="field"><span>Neighbourhood</span>
        <select value={area} onChange={(e) => setArea(e.target.value)}>{AREAS.map((a) => <option key={a}>{a}</option>)}</select>
      </label>
      <label className="field"><span>How many people, including you: <b>{spots}</b></span>
        <input type="range" min={2} max={10} value={spots} onChange={(e) => setSpots(+e.target.value)} />
      </label>
      <button className="btn" disabled={!ok} onClick={publish} data-testid="publish">Publish plan</button>
    </div>
  );
}
