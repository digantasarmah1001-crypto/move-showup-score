"use client";
// The meeting spot on a small map, before a plan is published: drag the pin, or tap the map, to move it.
import { useEffect, useRef } from "react";
import type { Map as LeafletMap, Marker } from "leaflet";
import "leaflet/dist/leaflet.css";
import type { LatLng } from "@/lib/places";

export function PinPicker({ pos, onMove, height = 200 }: { pos: LatLng; onMove: (pos: LatLng) => void; height?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const pin = useRef<Marker | null>(null);
  const moveRef = useRef(onMove);
  useEffect(() => { moveRef.current = onMove; }, [onMove]);
  const startPos = useRef(pos);

  useEffect(() => {
    let gone = false;
    void import("leaflet").then((L) => {
      if (gone || !box.current || map.current) return;
      const m = L.map(box.current, { center: startPos.current, zoom: 16, scrollWheelZoom: false, attributionControl: true });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(m);
      const icon = L.divIcon({ className: "map-pin", html: "<span>Meet here</span>", iconSize: [0, 0] });
      const marker = L.marker(startPos.current, { icon, draggable: true, keyboard: true, title: "Meeting spot: drag to move" }).addTo(m);
      marker.on("dragend", () => { const p = marker.getLatLng(); moveRef.current([p.lat, p.lng]); });
      m.on("click", (e) => { marker.setLatLng(e.latlng); moveRef.current([e.latlng.lat, e.latlng.lng]); });
      map.current = m; pin.current = marker;
    });
    return () => { gone = true; map.current?.stop(); map.current?.remove(); map.current = null; pin.current = null; };
  }, []);

  // A new lookup (another spot typed or picked) moves the pin there.
  useEffect(() => {
    if (!map.current || !pin.current) { startPos.current = pos; return; }
    const cur = pin.current.getLatLng();
    if (cur.lat === pos[0] && cur.lng === pos[1]) return;
    pin.current.setLatLng(pos);
    map.current.setView(pos, 16, { animate: false });
  }, [pos]);

  return <div ref={box} className="plan-map" style={{ height }} data-testid="pin-picker" />;
}
