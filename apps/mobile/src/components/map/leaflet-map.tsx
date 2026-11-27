'use dom';

import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';

export type MarkerKind = 'origin' | 'destination' | 'driver' | 'pick' | 'me';

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  kind: MarkerKind;
  label?: string;
}

interface Props {
  center: { lat: number; lng: number };
  zoom?: number;
  markers?: MapMarker[];
  /** Tracé [lat, lng] de l'itinéraire. */
  route?: [number, number][];
  /** Recentrer la carte pour montrer tous les points à chaque changement. */
  fit?: boolean;
  /** La carte réagit aux appuis (choix d'un lieu). */
  pickable?: boolean;
  onPick?: (lat: number, lng: number) => Promise<void>;
  /** Zone hors de laquelle on ne peut pas faire glisser la carte (ex. région Souss-Massa). */
  maxBounds?: { south: number; north: number; west: number; east: number };
  dom?: import('expo/dom').DOMProps;
}

const INK = '#14213D';
const SAFFRON = '#F2A900';

/** Repères dessinés en CSS : pas d'images à charger, net à toutes les tailles. */
function icon(kind: MarkerKind) {
  const dot = (bg: string, border: string, size: number) =>
    `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${bg};border:3px solid ${border};box-shadow:0 1px 4px rgba(20,33,61,.4)"></div>`;
  const html = {
    origin: dot('#fff', INK, 18),
    destination: dot(INK, INK, 18),
    me: dot('#3B82F6', '#fff', 18),
    driver: `<div style="width:34px;height:34px;border-radius:50%;background:${SAFFRON};border:3px solid #fff;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(20,33,61,.45);font:700 16px sans-serif;color:${INK}">🚗</div>`,
    pick: `<div style="transform:translateY(-14px);display:flex;flex-direction:column;align-items:center">
             <div style="width:26px;height:26px;border-radius:50%;background:${SAFFRON};border:4px solid ${INK}"></div>
             <div style="width:3px;height:14px;background:${INK}"></div>
           </div>`,
  }[kind];
  const size = kind === 'driver' ? 34 : kind === 'pick' ? 26 : 18;
  return L.divIcon({ html, className: '', iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
}

/**
 * Carte OpenStreetMap (Leaflet). Composant DOM : sur téléphone il tourne dans une WebView intégrée,
 * sur le web directement dans la page. Aucune clé API nécessaire.
 */
export default function LeafletMap({ center, zoom = 13, markers = [], route = [], fit, pickable, onPick, maxBounds }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  /** Dernier cadrage demandé, réappliqué quand la carte change de taille. */
  const bounds = useRef<L.LatLngBounds | null>(null);
  const pickRef = useRef(onPick);
  useEffect(() => {
    pickRef.current = onPick;
  }, [onPick]);

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { zoomControl: false, attributionControl: true }).setView([center.lat, center.lng], zoom);
    if (maxBounds) {
      // La carte « rebondit » si on tente de la sortir de la zone, et on ne peut pas dézoomer au-delà.
      const area = L.latLngBounds([maxBounds.south, maxBounds.west], [maxBounds.north, maxBounds.east]).pad(0.05);
      m.setMaxBounds(area);
      m.options.maxBoundsViscosity = 1;
      m.setMinZoom(7);
    }
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap',
    }).addTo(m);
    L.control.zoom({ position: 'bottomright' }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    m.on('click', (e: L.LeafletMouseEvent) => {
      if (pickRef.current) void pickRef.current(e.latlng.lat, e.latlng.lng);
    });
    // Le conteneur n'a souvent pas encore sa taille finale à la création (WebView, mise en page) :
    // on recalcule la carte et on recadre à chaque changement de taille.
    const ro = new ResizeObserver(() => {
      m.invalidateSize();
      if (bounds.current) m.fitBounds(bounds.current, { padding: [36, 36], maxZoom: 15 });
    });
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      m.remove();
      map.current = null;
    };
    // La carte n'est créée qu'une fois ; les changements suivants passent par les effets ci-dessous.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recentrer quand le centre demandé change (ex. « Ma position »).
  useEffect(() => {
    if (!fit) map.current?.setView([center.lat, center.lng], map.current.getZoom() < 12 ? zoom : map.current.getZoom());
  }, [center.lat, center.lng, fit, zoom]);

  useEffect(() => {
    const m = map.current;
    const g = layer.current;
    if (!m || !g) return;
    g.clearLayers();
    if (route.length > 1) {
      L.polyline(route, { color: INK, weight: 5, opacity: 0.85 }).addTo(g);
    }
    for (const mk of markers) {
      const marker = L.marker([mk.lat, mk.lng], { icon: icon(mk.kind), keyboard: false });
      if (mk.label) marker.bindTooltip(mk.label, { direction: 'top', offset: [0, -12] });
      marker.addTo(g);
    }
    if (fit) {
      const pts: [number, number][] = [...markers.map((mk) => [mk.lat, mk.lng] as [number, number]), ...route];
      if (pts.length > 1) {
        bounds.current = L.latLngBounds(pts);
        m.invalidateSize();
        m.fitBounds(bounds.current, { padding: [36, 36], maxZoom: 15 });
      } else if (pts.length === 1) m.setView(pts[0]!, 15);
    }
  }, [markers, route, fit]);

  return (
    <div
      ref={el}
      style={{
        width: '100%',
        height: '100%',
        position: 'absolute',
        inset: 0,
        cursor: pickable ? 'crosshair' : 'grab',
        background: '#E8ECEF',
      }}
    />
  );
}

