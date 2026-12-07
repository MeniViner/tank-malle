import { buildSegments, type Segment, type Fillup } from "../stats";
import { inRange, type DateRange } from "../periods";

/** An unmetered record or an odometer reset interrupts measurement, just like a declared gap. */
export function chargingConsumption(records: Fillup[], range?: DateRange) {
  const closed: Segment[] = [];
  let run: Fillup[] = [];
  for (const entry of [...records].sort((a, b) => a.date - b.date || a.odometer - b.odometer)) {
    const previous = run.at(-1);
    const metered = entry.energyUnit === "kWh" && Number.isFinite(entry.liters) && entry.liters > 0;
    if (!metered || entry.continuityBreakBefore || (previous && previous.odometer > entry.odometer)) {
      closed.push(...buildSegments(run));
      run = [];
    }
    if (metered) run.push(entry);
  }
  closed.push(...buildSegments(run));
  const segments = closed.filter(segment => !range || inRange(segment.endDate, range));
  const km = segments.reduce((sum, segment) => sum + segment.km, 0);
  const kwh = segments.reduce((sum, segment) => sum + segment.liters, 0);
  return { segments, km, kwh, per100: km > 0 ? 100 * kwh / km : null };
}

export function chargingPrice(recordsInPeriod: Fillup[]) {
  const priced = recordsInPeriod.filter(entry => entry.energyUnit === "kWh" && entry.liters > 0
    && !entry.totalCostUnknown && Number.isFinite(entry.totalCost) && entry.totalCost >= 0);
  const kwh = priced.reduce((sum, entry) => sum + entry.liters, 0);
  const paid = priced.reduce((sum, entry) => sum + entry.totalCost, 0);
  return { priced, kwh, paid, perKwh: kwh > 0 ? paid / kwh : null };
}
