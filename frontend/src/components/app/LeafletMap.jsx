import { useEffect, useMemo } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

function makeIcon(variant = '') {
  const cls = variant === 'origin' ? 'is-origin' : variant === 'best' ? 'is-best' : '';
  return L.divIcon({
    className: 'sf-pin',
    html: `<div class="sf-pin-inner ${cls}"><span></span></div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 28],
  });
}

function ClickPicker({ onPick }) {
  useMapEvents({
    click(e) {
      onPick?.([Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6))]);
    },
  });
  return null;
}

function Recenter({ center, zoom }) {
  const map = useMap();
  const lat = center?.[0];
  const lon = center?.[1];
  useEffect(() => {
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      map.setView([lat, lon], zoom ?? map.getZoom(), { animate: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lat, lon, zoom]);
  return null;
}

function InvalidateOnMount() {
  const map = useMap();
  useEffect(() => {
    const t = setTimeout(() => map.invalidateSize(), 120);
    return () => clearTimeout(t);
  }, [map]);
  return null;
}

/**
 * Leaflet + OpenStreetMap wrapper.
 * - `markers`: [{ id, position: [lat, lon], variant: 'origin' | 'best' | '', onClick }]
 * - `onPick([lat, lon])` enables click-to-place-a-pin.
 * Tiles load from OpenStreetMap; if the machine is offline the map area stays a plain beige panel.
 */
export default function LeafletMap({
  center = [22.9734, 78.6569],
  zoom = 11,
  markers = [],
  onPick,
  height = 320,
  className = '',
  scrollWheelZoom = false,
}) {
  const validCenter = useMemo(() => {
    const c = Array.isArray(center) && Number.isFinite(center[0]) && Number.isFinite(center[1]) ? center : [22.9734, 78.6569];
    return c;
  }, [center]);
  const validMarkers = (markers || []).filter(
    (m) => Array.isArray(m.position) && Number.isFinite(m.position[0]) && Number.isFinite(m.position[1]),
  );

  return (
    <div className={`relative overflow-hidden rounded-2xl border border-coffee-200 bg-cream-100 ${className}`} style={{ height }}>
      <MapContainer center={validCenter} zoom={zoom} scrollWheelZoom={scrollWheelZoom} className="h-full w-full" attributionControl>
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
          maxZoom={18}
        />
        <Recenter center={validCenter} zoom={zoom} />
        <InvalidateOnMount />
        {onPick && <ClickPicker onPick={onPick} />}
        {validMarkers.map((m, i) => (
          <Marker
            key={m.id ?? `${m.position[0]}-${m.position[1]}-${i}`}
            position={m.position}
            icon={makeIcon(m.variant)}
            eventHandlers={m.onClick ? { click: m.onClick } : undefined}
          />
        ))}
      </MapContainer>
      {onPick && (
        <div className="pointer-events-none absolute left-1/2 top-3 z-[400] -translate-x-1/2 rounded-full border border-coffee-200 bg-white/95 px-3 py-1 text-[11px] font-medium text-coffee shadow-soft">
          Click on the map to place a pin
        </div>
      )}
    </div>
  );
}
