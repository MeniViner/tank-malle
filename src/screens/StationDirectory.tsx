import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useData } from '../context/DataContext';
import { useVehicleData } from '../context/VehicleDataContext';
import { dayMonthShort, int, num, price, shekel } from '../lib/format';
import { trackUsage } from '../lib/monitoring/usage';
import { stationDirections, formatDistance, loadStationCatalog, locateStations, normaliseStationText, searchStationOptions,
  stationKey, stationOptionsByDistance, validPosition, type GeoResult, type StationDistanceOption } from '../lib/stations';
import type { Station } from '../lib/types';
import { NumericText } from '../components/Fmt';
import { ChevronStart, PinIcon, SearchIcon } from '../components/icons';
import { StationBrandMark } from '../components/StationBrand';
import { AppHeader } from '../components/AppHeader';

type Catalog = Awaited<ReturnType<typeof loadStationCatalog>>;

export function StationDirectory() {
  const data = useData(), vehicle = useVehicleData(), navigate = useNavigate();
  const [params] = useSearchParams();
  const [catalog, setCatalog] = useState<Catalog>();
  const [query, setQuery] = useState('');
  const [selectedKey, setKey] = useState(params.get('id') ? 'id:' + params.get('id') : null);
  const [location, setLocation] = useState<GeoResult | null>(null);
  const [locating, setLocating] = useState(false);
  const [quantity, setQuantity] = useState(40);
  const [compare, setCompare] = useState<Station | null>(null);
  useEffect(() => {
    let active = true;
    void loadStationCatalog().then(c => { if (active) setCatalog(c); });
    return () => { active = false; };
  }, []);
  const visits = useMemo(() => data.fillups.filter(f => f.station?.name && f.energyUnit !== 'kWh' && f.date <= vehicle.now)
    .sort((a,b) => b.date - a.date), [data.fillups, vehicle.now]);
  const history = useMemo(() => {
    const stations = new Map<string, Station>();
    for (const f of visits) {
      const s = f.station!;
      if (!stations.has(stationKey(s))) stations.set(stationKey(s), s);
    }
    return Array.from(stations.values());
  }, [visits]);
  const term = normaliseStationText(query);
  const position = location?.position;
  const rows = useMemo<StationDistanceOption[]>(() => {
    if (term.length === 1) return [];
    if (position) return stationOptionsByDistance(catalog ?? null, history, term, position).slice(0, 40);
    if (term) return searchStationOptions(catalog ?? null, history, term, 40).map(item => ({ ...item, distance: null }));
    return history.map(station => ({ station, source: 'history', distance: null }));
  }, [catalog, history, term, position]);
  const selected = rows.find(row => stationKey(row.station) === selectedKey) ?? rows[0];
  const station = selected?.station;
  const registered = station?.stationId ? catalog?.stations.find(item => item.i === station.stationId) : null;
  const point = station && validPosition(station) ? station : registered;
  const address = selected?.address || registered?.a;
  const atStation = (s: Station) => visits.filter(f => stationKey(f.station!) === stationKey(s));
  const paid = (s: Station) => atStation(s).find(f => (f.fuelType ?? data.activeVehicle?.fuelType) === data.activeVehicle?.fuelType &&
    (f.pricePerLiter > 0 || (f.pricePerLiter === 0 && data.fillupPriceKnown.get(f.id))));
  const receipt = station && paid(station);
  const other = compare && paid(compare);
  const comparison = receipt && other && stationKey(compare!) !== stationKey(station);
  const here = station ? atStation(station) : [];
  async function locate() {
    setLocating(true);
    try {
      const result = await locateStations(50_000, { maximumAge: 0 });
      setLocation(result); setKey(null);
    } finally { setLocating(false); }
  }
  const status = location?.status === 'denied' ? 'אין הרשאת מיקום. אפשר לחפש לפי שם או כתובת.'
    : location && !position ? 'אין כרגע מיקום עדכני. אפשר לחפש לפי שם או כתובת.' : '';
  return <main className="station-directory pt-safe" data-testid="station-directory">
    <div className="home-heading"><h1 className="tablet-home-title">תחנות דלק</h1><AppHeader /></div>
    <div className="station-columns">
      <section className="car-panel station-results">
        <div className="station-controls">
          <label><SearchIcon size={19}/><input type="search" placeholder="שם תחנה, רשת או כתובת" aria-label="חיפוש תחנה"
            value={query} onChange={event => { setQuery(event.target.value); setKey(null); }} /></label>
          <button className="car-action" type="button" disabled={locating} onClick={locate}><PinIcon size={17}/>{locating ? 'מאתר…' : 'לפי המיקום שלי'}</button>
        </div>
        {status && <p role="status">{status}</p>}
        <h2>{position ? 'לפי מרחק בקו אווירי' : term ? 'תוצאות חיפוש' : 'תחנות מהיומן'}</h2>
        {!rows.length && <p role="status">{term.length === 1 ? 'הקלידו לפחות שני תווים' :
          !term && !position ? 'חפשו תחנה בשם או בחרו לפי המיקום שלכם.' : catalog === undefined ? 'טוען את הקטלוג…' :
          catalog === null ? 'הקטלוג אינו זמין ואין התאמה ביומן.' : 'אין התאמה. נסו יישוב או שם אחר.'}</p>}
        {rows.map(row => {
          const key = stationKey(row.station);
          return <button className="station-option" type="button" key={key} aria-pressed={key === stationKey(station)}
            onClick={() => { setKey(key); if (!data.demo) trackUsage('tablet_station_open'); }}>
            <StationBrandMark name={row.station.name} brand={row.station.brand} size={34}/>
            <span><b>{row.station.name}</b><small>{row.address || (row.source === 'history' ? 'מהיומן שלי' : row.station.brand)}</small></span>
            {row.distance !== null && <small><NumericText>{formatDistance(row.distance)}</NumericText></small>}<ChevronStart size={17}/>
          </button>;
        })}
      </section>
      <section className="car-panel station-detail" aria-live="polite">
        {station ? <>
          <header><StationBrandMark name={station.name} brand={station.brand} size={48}/>
            <div><h2>{station.name}</h2>{address && <p>{address}</p>}</div></header>
          {selected.distance !== null && <p><NumericText>{formatDistance(selected.distance) + ' בקו אווירי'}</NumericText></p>}
          {point ? <a className="car-action primary" href={stationDirections(point)} target="_blank" rel="noreferrer"
            onClick={() => { if (!data.demo) trackUsage('tablet_station_directions'); }}><PinIcon size={18}/>ניווט ב־Waze</a>
            : <p>אין קואורדינטות מאומתות לניווט.</p>}
          {receipt ? <>
            <div className="station-payment"><span>מחיר אחרון ששילמת · {dayMonthShort(receipt.date)}</span>
              <strong><NumericText>{price(receipt.pricePerLiter) + ' לליטר'}</NumericText></strong></div>
            <div className="station-volumes">{[20, 30, 40, 50].map(n => <button type="button" key={n} aria-pressed={n === quantity}
              onClick={() => setQuantity(n)}>{int(n)} ל׳</button>)}</div>
            <p><NumericText>{'לפי המחיר המתועד, ' + int(quantity) + ' ליטר יעלו ' + shekel(quantity * receipt.pricePerLiter)}</NumericText></p>
            {comparison && other && <p className="station-comparison"><NumericText>{compare!.name + ' · ' + dayMonthShort(other.date) +
              ' · ' + price(other.pricePerLiter) + ' לליטר · ' + shekel(quantity * other.pricePerLiter) + ' לכמות שבחרת'}</NumericText></p>}
            <button type="button" className="car-action" onClick={() => setCompare(compare ? null : station)}>
              {compare ? 'סיום ההשוואה' : 'השוואה לתחנה אחרת'}</button>
          </> : <p>אין ביומן מחיר מתועד לסוג הדלק של הרכב בתחנה הזאת.</p>}
          {compare && !comparison && <p role="status">בחרו תחנה נוספת עם מחיר ביומן להשוואה מול {compare.name}.</p>}
          {here.length > 0 && <h3>תדלוקים בתחנה</h3>}
          {here.slice(0, 4).map(item => <button type="button" key={item.id} className="station-receipt" onClick={() =>
            navigate('/history?' + new URLSearchParams({ entry: 'fillups/' + item.id, owner: vehicle.uid, vehicle: vehicle.vehicleId }))}>
            <NumericText>{dayMonthShort(item.date) + ' · ' + num(item.liters, 1) + ' ליטר'}</NumericText>
            <b><NumericText>{item.totalCostUnknown ? 'סכום לא ידוע' : shekel(item.totalCost)}</NumericText></b><ChevronStart size={17}/></button>)}
        </> : <><h2>פרטי התחנה</h2><p>בחרו תחנה כדי לראות כתובת, אפשרויות ניווט ומחירים ששילמתם בעבר.</p></>}
        {compare && !receipt && <button type="button" className="car-action" onClick={() => setCompare(null)}>סיום ההשוואה</button>}
        <Link className="brief-more" to="/">חזרה לבית הרכב<ChevronStart size={17}/></Link>
      </section>
    </div>
  </main>;
}
