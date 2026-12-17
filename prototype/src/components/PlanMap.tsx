"use client";
// Map of plans (OpenStreetMap tiles via Leaflet). Loaded only in the browser.
import { useEffect, useRef } from "react";
import type { Map as LeafletMap, LayerGroup } from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Plan } from "@/lib/types";
import type { LatLng } from "@/lib/places";
import { BARCELONA } from "@/lib/places";

type Pin = { plan: Plan; label: string };
const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function PlanMap({ pins, me, height = 360, interactive = true, onOpen }: {
  pins: Pin[]; me?: LatLng; height?: number; interactive?: boolean; onOpen?: (planId: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const layer = useRef<LayerGroup | null>(null);
  const openRef = useRef(onOpen);
  useEffect(() => { openRef.current = onOpen; }, [onOpen]);

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    void import("leaflet").then((L) => {
      if (cancelled || !box.current || map.current) return;
      map.current = L.map(box.current, {
        center: BARCELONA, zoom: 13, zoomControl: interactive, dragging: interactive, scrollWheelZoom: false,
        touchZoom: interactive, doubleClickZoom: interactive, attributionControl: true,
      });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map.current);
      layer.current = L.layerGroup().addTo(map.current);
      box.current.dispatchEvent(new Event("map-ready"));
    });
    // stop any zoom still running before removing the map (Leaflet throws "_leaflet_pos" otherwise)
    return () => { cancelled = true; map.current?.stop(); map.current?.remove(); map.current = null; };
  }, [interactive]);

  // Draw the pins whenever they change.
  useEffect(() => {
    const draw = () => void import("leaflet").then((L) => {
      if (!map.current || !layer.current || !box.current?.isConnected) return;
      layer.current.clearLayers();
      const points: LatLng[] = [];
      for (const { plan, label } of pins) {
        if (plan.lat === undefined || plan.lng === undefined) continue;
        const icon = L.divIcon({ className: "map-pin", html: `<span>${escapeHtml(label)}</span>`, iconSize: [0, 0] });
        const m = L.marker([plan.lat, plan.lng], { icon, keyboard: interactive, title: plan.title }).addTo(layer.current);
        if (interactive) m.on("click", () => openRef.current?.(plan.id));
        points.push([plan.lat, plan.lng]);
      }
      if (me) { L.circleMarker(me, { radius: 8, color: "#fff", weight: 3, fillColor: "#2563eb", fillOpacity: 1 }).addTo(layer.current); points.push(me); }
      if (points.length === 1) map.current.setView(points[0], 15, { animate: false });
      else if (points.length > 1) map.current.fitBounds(points, { padding: [36, 36], maxZoom: 15, animate: false });
    });
    if (map.current) draw();
    const el = box.current;
    el?.addEventListener("map-ready", draw);
    return () => el?.removeEventListener("map-ready", draw);
  }, [pins, me, interactive]);

  return <div ref={box} className="plan-map" style={{ height }} data-testid="plan-map" />;
}
