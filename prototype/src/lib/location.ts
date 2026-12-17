"use client";
// Where the person is (only on this phone, never saved or sent), distances, and looking up a typed meeting spot.
import { useSyncExternalStore } from "react";
import { BARCELONA, knownPosition, type LatLng } from "./places";

type State = { status: "off" | "asking" | "on" | "denied" | "unavailable"; pos?: LatLng };
let state: State = { status: "off" };
const listeners = new Set<() => void>();
const set = (s: State) => { state = s; listeners.forEach((l) => l()); };

export function useMyPosition(): State {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state, () => state);
}

// Asks the browser once; the answer stays in memory for this visit only.
export function askForPosition() {
  if (!("geolocation" in navigator)) { set({ status: "unavailable" }); return; }
  set({ status: "asking" });
  navigator.geolocation.getCurrentPosition(
    (p) => set({ status: "on", pos: [p.coords.latitude, p.coords.longitude] }),
    (e) => set({ status: e.code === e.PERMISSION_DENIED ? "denied" : "unavailable" }),
    { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
  );
}

// Straight-line distance in km (haversine).
export function distanceKm(a: LatLng, b: LatLng) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad, dLng = (b[1] - a[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const formatDistance = (km: number) => (km < 1 ? `${Math.round(km * 10) * 100} m away` : `${km.toFixed(1)} km away`);

// A typed meeting spot is looked up on OpenStreetMap (Nominatim), limited to Barcelona.
// Falls back to the neighbourhood's centre if nothing is found.
// exact: false means the place wasn't found and the position is the neighbourhood's centre.
export async function findPlace(place: string, area: string): Promise<{ pos: LatLng; exact: boolean }> {
  const known = knownPosition(place, "");
  if (known) return { pos: known, exact: true };
  try {
    const q = encodeURIComponent(`${place}, ${area}, Barcelona`);
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&viewbox=2.05,41.47,2.25,41.32&bounded=1&q=${q}`, { headers: { Accept: "application/json" } });
    const [hit] = (await res.json()) as { lat: string; lon: string }[];
    if (hit) return { pos: [Number(hit.lat), Number(hit.lon)], exact: true };
  } catch { /* offline or rate-limited: use the neighbourhood */ }
  return { pos: knownPosition("", area) ?? BARCELONA, exact: false };
}
export const locate = async (place: string, area: string): Promise<LatLng> => (await findPlace(place, area)).pos;

// Opens walking directions in Google Maps (or the phone's maps app).
export const directionsUrl = (lat: number, lng: number) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=walking`;
// Apple Maps: opens the Maps app on iPhone and Mac, Apple Maps on the web elsewhere.
export const appleDirectionsUrl = (lat: number, lng: number) => `https://maps.apple.com/?daddr=${lat},${lng}&dirflg=w`;
