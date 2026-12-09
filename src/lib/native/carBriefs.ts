import { dayMonthShort, fullDate, heMonthName, int, num, price, shekel } from '../format';
import { buildSegments, sortFillups, type Fillup, type FuelType } from '../stats';
import { chargingConsumption, chargingPrice } from '../vehicle/charging';
import type { TcoResult } from '../tco';

export type BriefRow = { title: string; body: string };
export type CarBrief = { title: string; value: string; rows: BriefRow[] };
const row = (title: string, body: string) => ({ title, body });
const brief = (title: string, value: string, ...rows: BriefRow[]): CarBrief => ({ title, value, rows });

export function unitPrice(fill: Fillup, known: ReadonlyMap<string, boolean>) {
  if (fill.energyUnit === 'kWh') {
    const rate = chargingPrice([fill]).perKwh;
    return rate === null ? null : price(rate) + ' לקוט״ש';
  }
  return Number.isFinite(fill.pricePerLiter) && (fill.pricePerLiter > 0 || (fill.pricePerLiter === 0 && known.get(fill.id)))
    ? price(fill.pricePerLiter) + ' לליטר' : null;
}

/** Shared by the projected templates and the wide app. No identifiers, notes or documents. */
export function carBriefs(records: readonly Fillup[], known: ReadonlyMap<string, boolean>, now: number,
  today: string, electric: boolean, fuel: FuelType, tco: TcoResult) {
  const past = records.filter(fill => fill.date <= now);
  const fills = past.filter(fill => (fill.energyUnit === 'kWh') === electric).sort((a,b) => b.date - a.date);
  const segments = electric ? chargingConsumption(past).segments : buildSegments(sortFillups([...past]));
  const km = segments.reduce((sum, item) => sum + item.km, 0);
  const volume = segments.reduce((sum, item) => sum + item.liters, 0);
  const last = segments.at(-1);
  const unit = electric ? ' קוט״ש' : ' ליטר';
  const rate = (distance: number, quantity: number) => electric
    ? num(100 * quantity / distance, 1) + ' קוט״ש ל־100 ק״מ' : num(distance / quantity, 1) + ' ק״מ לליטר';
  const average = km > 0 && volume > 0 ? rate(km, volume) : null;
  const previous = last && km > last.km && volume > last.liters ? rate(km - last.km, volume - last.liters) : null;
  const lastRate = last ? rate(last.km, last.liters) : null;
  const measured = last ? dayMonthShort(last.startDate) + ' – ' + dayMonthShort(last.endDate) : '';
  const sample = electric ? 'נדרשות שתי טעינות מלאות עם כמות החשמל ומד המרחק' : 'נדרשים שני תדלוקים מלאים עם מד המרחק';
  const priced = fills.filter(fill => (electric || (fill.fuelType ?? fuel) === fuel) && unitPrice(fill, known) !== null);
  const latest = priced[0];
  const usage = electric ? 'חשמל' : 'דלק';
  const month = heMonthName(Number(today.slice(5, 7)));
  const monthly = (n: number | null) => n == null ? 'אין מספיק נתונים' : shekel(n);
  const cost = (n: number | null) => (!tco.complete && tco.lowerBound && n !== null ? 'לפחות ' : '') + monthly(n);
  const reading = fills.find(f => Number.isFinite(f.odometer));
  return {
    consumption: brief('צריכה ממוצעת', average ?? 'טרם נמדדה',
      row('לפי מדידות מלאות', average ? int(segments.length) + ' מדידות · ' + int(km) + ' ק״מ' : sample),
      ...(lastRate ? [row('מדידה אחרונה', lastRate)] : [])),
    segment: brief('מדידה אחרונה', lastRate ?? 'טרם נמדדה',
      ...(last ? [row(measured, int(last.km) + ' ק״מ · ' + num(last.liters, 1) + unit),
        row('מד המרחק בסיום', int(last.endOdometer) + ' ק״מ')] : [row('איך מודדים?', sample)])),
    prices: brief(electric ? 'מחירי טעינה' : 'מחיר ששילמתי', latest ? unitPrice(latest, known)! : 'אין מחיר מתועד',
      ...priced.slice(0, 3).map(f => row(f.station?.name || (electric ? 'טעינה' : 'תדלוק'), dayMonthShort(f.date) + ' · ' + unitPrice(f, known))),
      ...(!latest ? [row('המחיר האישי', 'כאן יופיעו מחירים שנרשמו ביומן הרכב')] : [])),
    spend: brief(usage + ' ב' + month, monthly(tco.fuelThisMonth),
      row('ממוצע חודשי ל' + usage, monthly(tco.parts.find(p => p.id === 'fuel')?.value ?? null)),
      row('תקופת החישוב', int(tco.window) + ' חודשים · עד ' + fullDate(now))),
    compare: brief('השוואת צריכה', lastRate ?? 'טרם נמדדה',
      row('מדידה אחרונה', lastRate ?? sample), row('ממוצע המדידות הקודמות', previous ?? 'נדרשת מדידה נוספת')),
    distance: brief('מרחק שנמדד', average ? int(km) + ' ק״מ' : 'טרם נמדד',
      row('בין מדידות מלאות', average ? int(segments.length) + ' מדידות ללא פערים בתיעוד' : sample),
      ...(reading ? [row(electric ? 'מד המרחק בטעינה האחרונה' : 'מד המרחק בתדלוק האחרון', int(reading.odometer) + ' ק״מ')] : [])),
    ownership: brief('עלות חודשית', cost(tco.month), row('אומדן שנתי', cost(tco.year)),
      row('ממוצע חודשי ל' + usage, monthly(tco.parts.find(p => p.id === 'fuel')?.value ?? null)),
      row('תקופת החישוב', int(tco.window) + ' חודשים · עד ' + fullDate(now))),
  };
}
