import { useEffect, useRef, useState } from 'react';
import { money } from '../labels.js';
import { groupByLocation, kmBetween, pinText } from '../mapPins.js';

const KEY = import.meta.env.VITE_GOOGLE_MAPS_KEY;
const PALESTINE = { lat: 31.9, lng: 35.2 };
const AREA_ZOOM = 11; // about the 20 km search radius on a laptop screen
const MOVE_KM = 1; // moving the map further than this searches around the new centre

// Loads the Maps script once; a failed load is forgotten so "try again" really retries.
let loader;
function loadGoogle() {
  if (window.google?.maps) return Promise.resolve(window.google);
  if (!loader) {
    loader = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = `https://maps.googleapis.com/maps/api/js?key=${KEY}&language=ar&region=PS`;
      s.async = true;
      s.onload = () => (window.google?.maps ? resolve(window.google) : reject(new Error('maps')));
      s.onerror = () => { s.remove(); reject(new Error('maps')); };
      document.head.appendChild(s);
    }).catch((err) => { loader = undefined; throw err; });
  }
  return loader;
}

// A rounded "price tag" pin, dark when selected.
function pinIcon(google, text, on) {
  const w = Math.round(text.length * 7.4 + 24);
  const esc = text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="32"><rect x="1" y="1" width="${w - 2}" height="28" rx="14" fill="${on ? '#0B1F4B' : '#fff'}" stroke="#0B1F4B" stroke-opacity="${on ? 1 : 0.3}"/><text x="${w / 2}" y="20" text-anchor="middle" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-size="13" font-weight="700" fill="${on ? '#fff' : '#0B1F4B'}">${esc}</text></svg>`;
  return { url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`, anchor: new google.maps.Point(w / 2, 30) };
}

// Interactive map of the cars around `center` (SR-09): one pin per pick-up location, the user's own
// location, and the search radius. Moving the map calls onMove with the new centre, so the page searches
// there; `recenterKey` changes when the page itself moves the area (city picked, location found).
export default function MapView({ cars, center, user, radiusKm = 20, recenterKey, selectedKey, onSelect, onMove, label = 'خريطة السيارات', fallback, children }) {
  const box = useRef(null);
  const mapRef = useRef(null);
  const markers = useRef(new Map());
  const meMarker = useRef(null);
  const circle = useRef(null);
  const latest = useRef({});
  useEffect(() => { latest.current = { center, onMove, onSelect }; });
  const [google, setGoogle] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const groups = groupByLocation(cars);
  const hidden = cars.length - groups.reduce((n, g) => n + g.count, 0);

  // Load the script and create the map once (again after "try again").
  useEffect(() => {
    if (!KEY) return undefined;
    let alive = true;
    loadGoogle().then((g) => {
      if (!alive || !box.current) return;
      const map = new g.maps.Map(box.current, {
        center: latest.current.center || PALESTINE, zoom: latest.current.center ? AREA_ZOOM : 9,
        mapTypeControl: false, streetViewControl: false, fullscreenControl: false, clickableIcons: false,
      });
      // After the user pans or zooms (SR-09.4): search around the new centre when it moved far enough.
      map.addListener('idle', () => {
        const c = map.getCenter(); const cur = latest.current.center;
        if (!c || !cur) return;
        const next = { lat: c.lat(), lng: c.lng() };
        if (kmBetween(next, cur) > MOVE_KM) latest.current.onMove?.(next);
      });
      map.addListener('click', () => latest.current.onSelect?.(null));
      mapRef.current = map;
      setFailed(false);
      setGoogle(g);
    }).catch(() => alive && setFailed(true));
    return () => { alive = false; };
  }, [attempt]);

  // The page moved the area: centre the map there.
  useEffect(() => {
    if (google && mapRef.current && center) { mapRef.current.setCenter(center); mapRef.current.setZoom(AREA_ZOOM); }
  }, [google, recenterKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pins follow the results (search, filters, map moves) without moving the map.
  const pinsKey = JSON.stringify(groups.map((g) => [g.key, g.count, g.minPrice]));
  useEffect(() => {
    const map = mapRef.current;
    if (!google || !map) return;
    const next = new Map();
    groups.forEach((g) => {
      let m = markers.current.get(g.key);
      if (!m) {
        m = new google.maps.Marker({ map, position: g.pos });
        m.addListener('click', () => latest.current.onSelect?.(m.groupKey));
      }
      m.groupKey = g.key;
      m.setTitle(g.count === 1 ? `${g.cars[0].brand} ${g.cars[0].model} · ${money(g.minPrice)}/يوم` : `${g.count} سيارات بنفس الموقع`);
      m.setIcon(pinIcon(google, pinText(g, money), g.key === selectedKey));
      m.setZIndex(g.key === selectedKey ? 1000 : g.count);
      next.set(g.key, m);
    });
    markers.current.forEach((m, k) => { if (!next.has(k)) m.setMap(null); });
    markers.current = next;
    // Without a search area (one car's page), fit the map to the pins.
    if (!latest.current.center && groups.length === 1) { map.setCenter(groups[0].pos); map.setZoom(14); }
    else if (!latest.current.center && groups.length > 1) {
      const bounds = new google.maps.LatLngBounds();
      groups.forEach((g) => bounds.extend(g.pos));
      map.fitBounds(bounds, 48);
    }
  }, [google, pinsKey, selectedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // The user's own location (SR-09.1) and the search radius around the area.
  useEffect(() => {
    if (!google || !mapRef.current) return;
    meMarker.current?.setMap(null);
    meMarker.current = user ? new google.maps.Marker({
      map: mapRef.current, position: user, title: 'موقعك', zIndex: 2000,
      icon: { path: google.maps.SymbolPath.CIRCLE, scale: 8, fillColor: '#2F6BFF', fillOpacity: 1, strokeColor: '#fff', strokeWeight: 3 },
    }) : null;
  }, [google, user?.lat, user?.lng]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!google || !mapRef.current) return;
    circle.current?.setMap(null);
    circle.current = center ? new google.maps.Circle({
      map: mapRef.current, center, radius: radiusKm * 1000, clickable: false,
      strokeColor: '#2F6BFF', strokeOpacity: 0.35, strokeWeight: 1, fillColor: '#2F6BFF', fillOpacity: 0.04,
    }) : null;
  }, [google, center?.lat, center?.lng, radiusKm]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!KEY || failed) {
    return (
      <div className="map-box" style={{ display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center' }}>
        <div className="col" style={{ alignItems: 'center' }}>
          <b>{KEY ? 'ما قدرنا نحمّل الخريطة' : 'الخريطة بتحتاج مفتاح Google Maps'}</b>
          <span className="muted small">{fallback || (KEY ? 'تأكد من الإنترنت وجرّب مرة ثانية. السيارات معروضة تحت.' : 'حط VITE_GOOGLE_MAPS_KEY بملف client/.env. لهلأ السيارات اللي ضمن المسافة معروضة تحت.')}</span>
          {KEY && <button type="button" className="btn secondary sm" onClick={() => { setFailed(false); setAttempt((a) => a + 1); }}>جرّب مرة ثانية</button>}
        </div>
      </div>
    );
  }
  return (
    <div className="col" style={{ gap: 6 }}>
      <div className="map-wrap">
        <div className="map-box" ref={box} role="region" aria-label={label} />
        {children}
      </div>
      {hidden > 0 && !fallback && <span className="muted small">{hidden === 1 ? 'في سيارة وحدة' : `في ${hidden} سيارات`} بدون موقع على الخريطة، بتلاقيهم بالقائمة.</span>}
    </div>
  );
}

