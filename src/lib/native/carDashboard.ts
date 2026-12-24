import { unitPrice } from './carBriefs';
import { int, price, dayMonthShort, fullDate, num, shekel } from '../format';
import { buildSegments, sortFillups, type Fillup, type FuelType } from '../stats';
import type { TankEstimate } from '../tank';
import { addLocalDays, localWeekday, startOfLocalDay } from '../tank/calendar';
import { DEFAULT_TIME_ZONE } from '../tank/config';
import { expectedKmOnWeekday } from '../tank/mobility';
import { distanceForDay, prepareTripEvidence, type TripDistance } from '../tank/tripEvidence';

export function carStations(fillups: readonly Fillup[], fuel: FuelType, known: ReadonlyMap<string,boolean>, now: number) {
  const stations = new Map<string,{id:string;name:string;lat?:number;lng?:number;paid:string;estimate?:string;lastPricePerLiter?:number;lastPriceDate?:string}>();
  for (const fill of [...fillups].sort((a,b)=>b.date-a.date)) {
    const s = fill.station;
    if (fill.energyUnit === "kWh" || !s?.name || fill.date > now) continue;
    const id = s.stationId || '';
    const located = Number.isFinite(s.lat) && Number.isFinite(s.lng) && Math.abs(s.lat!) <= 90 && Math.abs(s.lng!) <= 180;
    if (!id && !located) continue;
    const key = id || [s.name,s.lat,s.lng].join('|');
    const entry = stations.get(key) ?? {id, name:s.name, ...(located ? {lat:s.lat,lng:s.lng} : {}), paid:''};
    if (!entry.paid && (fill.fuelType ?? fuel) === fuel && Number.isFinite(fill.pricePerLiter) &&
        (fill.pricePerLiter > 0 || (fill.pricePerLiter === 0 && known.get(fill.id)))) {
      entry.lastPricePerLiter = fill.pricePerLiter;
      entry.lastPriceDate = dayMonthShort(fill.date);
      entry.estimate = '40 ליטר · ' + shekel(40 * fill.pricePerLiter);
      entry.paid = 'שילמת ' + price(fill.pricePerLiter) + ' לליטר · ' + dayMonthShort(fill.date);
    }
    stations.set(key, entry);
  }
  return [...stations.values()].slice(0,100);
}

/** Short, read-only receipts for the parked car screen. Keep unknown amounts distinct from zero. */
export function carReceipts(fillups: readonly Fillup[], now: number, known: ReadonlyMap<string, boolean> = new Map()) {
  return fillups.filter(fill => Number.isFinite(fill.date) && fill.date <= now)
    .sort((a, b) => b.date - a.date).slice(0, 12).map(fill => {
      const parts = [fullDate(fill.date)];
      if (Number.isFinite(fill.liters) && fill.liters > 0) parts.push(num(fill.liters, 1) + (fill.energyUnit === 'kWh' ? ' קוט״ש' : ' ליטר'));
      if (!fill.totalCostUnknown && Number.isFinite(fill.totalCost)) parts.push(shekel(fill.totalCost));
      const paid = unitPrice(fill, known);
      const rows = [{ title: fullDate(fill.date), body: parts.slice(1).join(' · ') || 'הסכום לא תועד' }];
      if (paid) rows.push({title: 'מחיר ששילמתי', body: paid});
      if (Number.isFinite(fill.odometer)) rows.push({title: 'מד המרחק', body: int(fill.odometer) + ' ק״מ'});
      return {id: fill.id, stationKey: fill.energyUnit !== 'kWh' ? fill.station?.stationId : undefined, rows,
        title: fill.station?.name || (fill.energyUnit === 'kWh' ? 'טעינה' : 'תדלוק'), body: parts.join(' · ')};
    });
}


/** Only fuel-related evidence for the POI projection, never general receipts, expenses or reminders. */
export function carFuelSummary(fillups: readonly Fillup[], now: number, known: ReadonlyMap<string, boolean>) {
  const past = fillups.filter(fill => fill.energyUnit !== 'kWh' && Number.isFinite(fill.date) && fill.date <= now);
  const segments = buildSegments(sortFillups([...past]));
  const last = segments.at(-1);
  const km = segments.reduce((sum, segment) => sum + segment.km, 0);
  const liters = segments.reduce((sum, segment) => sum + segment.liters, 0);
  const consumption = km > 0 && liters > 0 ? num(km / liters, 1) + ' ק״מ לליטר' : null;
  const lastConsumption = last && last.km > 0 && last.liters > 0
    ? num(last.km / last.liters, 1) + ' ק״מ לליטר · ' + dayMonthShort(last.endDate) : null;
  // Keep just the presentation fields on the vehicle-bound local snapshot.
  const history = carReceipts(past, now, known).map(({title,body,rows}) => ({
    title, body, paid: rows.find(row => row.title === 'מחיר ששילמתי')?.body ?? '',
  }));
  return { consumption, lastConsumption, history };
}

/** Enough to update today's estimate on the host even while the phone WebView is suspended. */
export function carRange(estimate: TankEstimate, trips: readonly TripDistance[]) {
  const {current, lastOdometer, consumption} = estimate;
  if (!estimate.available || current.stale || current.liters === null || !consumption.litersPerKm ||
      !estimate.capacityLiters || estimate.activeNotes.length || current.gpsWindowStart === undefined) return null;
  const asOf = current.asOf, zone = DEFAULT_TIME_ZONE;
  const dayStart = startOfLocalDay(asOf, zone), dayEnd = addLocalDays(dayStart,1,zone);
  const anchor = current.gpsWindowStart;
  const from = Math.max(dayStart, anchor);
  const gpsFrom = lastOdometer?.precision === 'day' && lastOdometer.day
    ? Math.max(anchor, addLocalDays(Date.parse(lastOdometer.day + 'T12:00:00Z'),1,zone)) : anchor;
  const coverage = current.tripCoverage ?? null;
  const evidence = prepareTripEvidence(trips, [], gpsFrom, asOf, zone);
  const todayGps = evidence.byDay.get(dayStart) ?? 0;
  const dailyKm = expectedKmOnWeekday(estimate.mobility,localWeekday(asOf,zone)) ?? 0;
  const dayKm = distanceForDay(dailyKm*Math.max(0,asOf-from)/(dayEnd-dayStart),todayGps,coverage,evidence.incompleteDays.has(dayStart));
  return {asOf, liters:current.liters, rate:consumption.litersPerKm, reserve:estimate.capacityLiters*estimate.reserveLevel,
    from, gpsFrom, dayStart, dayEnd, dailyKm, dayKm, coverage, todayGps,
    hasGps:evidence.observedKm > 0, partialGps:evidence.incompleteDays.size > 0, capacity:estimate.capacityLiters,
    rawLiters: (current.rawLevel ?? current.liters / estimate.capacityLiters) * estimate.capacityLiters};
}
