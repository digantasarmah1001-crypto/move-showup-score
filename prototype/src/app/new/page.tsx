"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { createPlan, demoPeople, joinPlan } from "@/lib/store";
import { useDB } from "@/lib/useDB";
import { setLeaveGuard } from "@/lib/guard";
import { clearDraft, useDraft } from "@/lib/draft";
import { useDemoTools } from "@/lib/demo";
import { showToast } from "@/lib/toast";
import { AREAS, SPOTS } from "@/lib/places";
import type { Category } from "@/lib/types";
import { REMOTE } from "@/lib/remote";
import { presetSrc } from "@/lib/photos";
import { shrinkImage } from "@/lib/image";
import dynamic from "next/dynamic";
import { findPlace } from "@/lib/location";
import type { LatLng } from "@/lib/places";

const PinPicker = dynamic(() => import("@/components/PinPicker").then((m) => m.PinPicker), { ssr: false, loading: () => <div className="skel" style={{ height: 200 }} /> });

const CATEGORIES: Category[] = ["Sport", "Drinks", "Walk", "Food", "Culture"];
const STARTS = [30, 60, 120, 180];
const MIN_PEOPLE = 2, MAX_PEOPLE = 10;

export default function NewPlan() {
  const router = useRouter();
  const db = useDB();
  const demoTools = useDemoTools();
  const [d, setD] = useDraft("new-plan", { title: "", category: "" as Category | "", inMin: 60, place: "", area: "Poblenou", spots: 4 });
  const { title, category, inMin, place, area, spots } = d;
  const set = (patch: Partial<typeof d>) => setD((prev) => ({ ...prev, ...patch }));
  // Optional own photo (live version). Shrunk on the phone as soon as it's picked; none means the preset photo.
  const [photo, setPhoto] = useState<Blob | null>(null);
  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  // Where the pin lands for the typed or picked spot. The host can drag it; a new spot looks it up again.
  const [pin, setPin] = useState<{ for: string; pos: LatLng; exact: boolean; moved: boolean } | null>(null);
  const spotKey = `${place.trim()}|${area}`;
  useEffect(() => {
    if (place.trim().length < 3) return;
    let gone = false;
    const timer = window.setTimeout(() => {
      void findPlace(place.trim(), area).then((r) => { if (!gone) setPin((cur) => (cur?.for === spotKey ? cur : { for: spotKey, ...r, moved: false })); });
    }, 600);
    return () => { gone = true; window.clearTimeout(timer); };
  }, [place, area, spotKey]);
  const pinNow = pin?.for === spotKey ? pin : null;

  async function pickPhoto(file: File | undefined) {
    if (!file) return;
    try { setPhoto(await shrinkImage(file)); } catch (e) { showToast(e instanceof Error ? e.message : "Couldn't read that photo."); }
  }

  // What still stops "Publish", in words (a grey button alone doesn't say why).
  const missing = [
    title.trim().length < 3 && "what you're doing",
    !category && "a type",
    place.trim().length < 3 && "where you meet",
  ].filter(Boolean) as string[];
  const ok = missing.length === 0;
  const dirty = title.trim().length > 0 || place.trim().length > 0;

  // "Discard draft?" before the back button throws the plan away.
  useEffect(() => {
    setLeaveGuard(dirty ? () => (confirm("Discard this plan? What you typed will be lost.") && (clearDraft("new-plan"), true)) : null);
    return () => setLeaveGuard(null);
  }, [dirty]);

  function publish() {
    if (!ok || !category) return;
    setLeaveGuard(null);
    clearDraft("new-plan");
    const id = createPlan({ title, category, place, area, inMin, spots, photo: photo ?? undefined, pos: pinNow?.pos });
    // Testing tools on: a couple of demo people join within seconds, so a tester sees the plan fill up.
    if (demoTools) {
      const others = (db ? demoPeople(db) : []).slice(0, Math.min(2, spots - 1));
      others.forEach((u, i) => setTimeout(() => joinPlan(id, u), 2500 + i * 3500));
    }
    showToast("Plan posted. People nearby can join now.");
    router.replace(`/plan?id=${id}`);
  }

  return (
    <div className="stack">
      <div><h1>Post a plan</h1><p className="muted">Something starting in the next few hours. People nearby can join straight away.</p></div>
      <label className="field"><span>What are you doing?</span>
        <input value={title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Sunset walk on the beach" maxLength={80} data-testid="title" />
      </label>
      <div className="field"><span>Type</span>
        <div className="chips wrap" role="radiogroup" aria-label="Type">{CATEGORIES.map((c) => (
          <button key={c} type="button" role="radio" aria-checked={category === c} className={`pill ${category === c ? "on" : ""}`} onClick={() => set({ category: c })} data-testid={`cat-${c}`}>{c}</button>
        ))}</div>
      </div>
      {REMOTE && (
        <div className="field"><span>Photo (optional)</span>
          <div className="photo-pick">
            {/* eslint-disable-next-line @next/next/no-img-element -- static export, local preview */}
            {preview || category ? <img src={preview ?? presetSrc(category as Category)} alt="" className="photo-pick-img" /> : <span className="photo-pick-img empty" />}
            <div className="photo-pick-actions">
              <label className="btn ghost sm">{photo ? "Change photo" : "Add your own"}
                <input type="file" accept="image/*" hidden onChange={(e) => void pickPhoto(e.target.files?.[0])} data-testid="plan-photo-input" />
              </label>
              {photo ? <button type="button" className="linkbtn" style={{ margin: 0, padding: "4px 0" }} onClick={() => setPhoto(null)}>Use the preset photo</button>
                : <span className="note">{category ? `No photo? Your plan uses this ${category.toLowerCase()} photo.` : "No photo? Your plan gets one for its type."}</span>}
            </div>
          </div>
        </div>
      )}
      <div className="field"><span>Starts</span>
        <div className="chips wrap" role="radiogroup" aria-label="Starts">{STARTS.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={inMin === m} className={`pill ${inMin === m ? "on" : ""}`} onClick={() => set({ inMin: m })} data-testid={`starts-${m}`}>
            in {m < 60 ? `${m} min` : `${m / 60} ${m === 60 ? "hour" : "hours"}`}
          </button>
        ))}</div>
      </div>
      <label className="field"><span>Neighbourhood</span>
        <select value={area} onChange={(e) => set({ area: e.target.value, place: "" })}>{AREAS.map((a) => <option key={a}>{a}</option>)}</select>
      </label>
      <div className="field"><span>Where you meet (public places are safest)</span>
        <div className="chips wrap">{SPOTS[area].map((s) => (
          <button key={s} type="button" className={`pill ${place === s ? "on" : ""}`} onClick={() => set({ place: s })} data-testid="spot-suggestion">{s}</button>
        ))}</div>
        <input value={place} onChange={(e) => set({ place: e.target.value })} placeholder="Or type another spot" maxLength={120} data-testid="place" />
        {place.trim().length >= 3 && (pinNow ? (
          <>
            <PinPicker pos={pinNow.pos} onMove={(pos) => setPin({ ...pinNow, pos, moved: true })} />
            <span className="note" data-testid="pin-note">
              {pinNow.moved ? "Pin moved. This is where people will meet you."
                : pinNow.exact ? "Check the pin. Drag it, or tap the map, if it's not quite right."
                : `We couldn't find that exact place, so the pin is in the middle of ${area}. Drag it, or tap the map, to where you'll meet.`}
            </span>
          </>
        ) : <span className="note">Finding it on the map…</span>)}
      </div>
      <div className="field"><span>How many people, you included</span>
        <div className="stepper">
          <button type="button" aria-label="One fewer" disabled={spots <= MIN_PEOPLE} onClick={() => set({ spots: spots - 1 })}>−</button>
          <b aria-live="polite" data-testid="spots">{spots}</b>
          <button type="button" aria-label="One more" disabled={spots >= MAX_PEOPLE} onClick={() => set({ spots: spots + 1 })}>+</button>
          <span className="note">between {MIN_PEOPLE} and {MAX_PEOPLE}</span>
        </div>
      </div>
      <div className="sticky-bar">
        {!ok && <div className="hint" data-testid="publish-hint">Add {missing.join(", ").replace(/, ([^,]*)$/, " and $1")} to publish</div>}
        <button className="btn" disabled={!ok} onClick={publish} data-testid="publish">Publish plan</button>
      </div>
    </div>
  );
}
