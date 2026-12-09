import { useState } from "react";
import { Link } from "react-router-dom";
import { useData } from "../../context/DataContext";
import { useVehicleData } from "../../context/VehicleDataContext";
import { dayMonthShort } from "../../lib/format";
import { trackUsage } from "../../lib/monitoring/usage";
import { stationDirections, formatDistance, locateStations, validPosition, type GeoResult, type NearbyStation } from "../../lib/stations";
import type { Fillup } from "../../lib/stats";
import { PricePerLiter } from "../Fmt";
import { PinIcon } from "../icons";
import { StationBrandMark } from "../StationBrand";

type Point = { lat: number; lng: number };

// North-up, locally projected positions. No tile provider needs the location.
function StationPositions({ origin, stations }: { origin: Point; stations: NearbyStation[] }) {
  const points = stations.map(station => ({
    x: (station.lng - origin.lng) * Math.cos(origin.lat * Math.PI / 180),
    y: origin.lat - station.lat,
  }));
  const radius = Math.max(0.001, ...points.map(point => Math.hypot(point.x, point.y)));
  // Keep the exact projected dots. Move only their number labels when pumps
  // share a forecourt or sit too close to the driver's marker.
  const labels: PointLabel[] = [];
  type PointLabel = { x: number; y: number; dx: number; dy: number };
  for (const point of points) {
    const x = point.x * 38 / radius, y = point.y * 38 / radius;
    const offsets = [0, 18, -18, 36, -36].flatMap(dx => [0, 18, -18].map(dy => ({dx, dy})));
    const offset = offsets.find(({dx, dy}) => Math.abs(x + dx) <= 60 && Math.abs(y + dy) <= 42 &&
      Math.hypot(x + dx, y + dy) >= 12 && labels.every(p => Math.hypot(x + dx - p.x - p.dx, y + dy - p.y - p.dy) >= 17));
    labels.push({x, y, dx: offset?.dx ?? 0, dy: offset?.dy ?? 0});
  }
  return <svg className="tablet-station-positions" viewBox="-70 -52 140 104" role="img" aria-label="מיקום התחנות ביחס אליך, צפון למעלה">
    <g className="tablet-distance-rings" fill="none"><circle r="40" /><circle r="20" /><path d="M0 -44V44M-60 0H60" /></g>
    {labels.map(({x,y,dx,dy}, i) => <g key={i}>
      <line x1={x} y1={y} x2={x+dx} y2={y+dy} stroke="currentColor" />
      <circle cx={x} cy={y} r="2" fill="currentColor" />
      <circle cx={x+dx} cy={y+dy} r="8" className="tablet-map-pin" />
      <text x={x+dx} y={y+dy+3.3} textAnchor="middle">{i+1}</text>
    </g>)}
    <circle r="3.4" className="tablet-map-origin" />
  </svg>;
}

export function TabletStations({ electric }: { electric: boolean }) {
  const data = useData();
  const { now } = useVehicleData();
  const [location, setLocation] = useState<GeoResult | null>(null);
  const [locating, setLocating] = useState(false);
  const last = data.fillups.reduce<Fillup | null>((latest, row) =>
    row.station?.name && (row.energyUnit === "kWh") === electric && row.date <= now && (!latest || row.date > latest.date)
      ? row : latest, null);
  const station = last?.station;
  const nearby = location?.nearby.slice(0, 3) ?? [];

  async function locate() {
    setLocating(true);
    try { setLocation(await locateStations(50_000, { maximumAge: 0 })); }
    finally { setLocating(false); }
  }
  function navigating() { if (!data.demo) trackUsage("tablet_station_directions"); }

  return <section className="tablet-stations" data-testid="tablet-stations">
    <header><h2>{electric ? "הטעינה האחרונה" : "תחנות דלק"}</h2>
      {!electric && <button type="button" onClick={locate} disabled={locating}>
        <PinIcon size={18} />{locating ? "מאתר מיקום…" : "לפי המיקום שלי"}</button>}
    </header>
    {location?.position && nearby.length > 0 ? <>
      <div className="tablet-nearby">
        <StationPositions origin={location.position} stations={nearby} />
        <ol>{nearby.map((s, i) => <li key={s.i || s.n + s.lat + s.lng}>
          <a href={stationDirections(s)} target="_blank" rel="noreferrer" onClick={navigating} aria-label={`ניווט ב־Waze אל ${s.n}`}>
            <span aria-hidden="true">{i + 1}</span><strong>{s.n}</strong><small>{formatDistance(s.distance)}</small>
          </a></li>)}</ol>
      </div>
      <footer><Link to="/stations">כל התחנות</Link>
        <span className="tablet-station-note">מרחק בקו אווירי · ניווט ב־Waze</span></footer>
    </> : <>
      {location && <p role="status" className="tablet-station-note">{location.status === "denied" ? "הרשאת המיקום כבויה."
        : location.status === "none" ? "לא נמצאה תחנה זמינה בקטלוג בטווח 50 ק״מ." : "אין כרגע מיקום עדכני."}</p>}
      {station && last ? <div className="tablet-last-station">
        <StationBrandMark brand={station.brand} name={station.name} size={44} />
        <div><span>{electric ? "מהיומן" : "התדלוק האחרון"} · {dayMonthShort(last.date)}</span><h3>{station.name}</h3>
          {!electric && (last.pricePerLiter > 0 || (last.pricePerLiter === 0 && data.fillupPriceKnown.get(last.id)))
            && <p>שילמת <PricePerLiter value={last.pricePerLiter} /></p>}</div>
      </div> : <p className="tablet-station-note">{electric ? "אין עדיין עמדת טעינה מתועדת ביומן." : "אין עדיין תחנת דלק מתועדת ביומן."}</p>}
      <footer>{station && validPosition(station) && <a href={stationDirections(station)} target="_blank" rel="noreferrer" onClick={navigating}>ניווט ב־Waze</a>}
        {electric ? <Link to="/history">ליומן הרכב</Link> : <Link to="/stations">כל התחנות</Link>}</footer>
    </>}
  </section>;
}
