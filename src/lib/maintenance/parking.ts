import { parseCivilDay } from '../civilDate';
import { parseNumberInput } from '../numeric';
import type { VehicleExpense } from './model';
import { isExcludedRecord } from '../vehicle/ownership';

const normalize = (s: string) => s.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('he');
/** Parking city/place are stored as readable marker lines inside the existing `notes`
 *  field, which every released build and the deployed Firestore rules already accept:
 *  older builds keep reading and counting parking expenses unchanged, and no rules
 *  deploy is required before writes. */
const PARKING_HEADER = '🅿 פרטי חניה (TM/1)', TIMED_HEADER = '🅿 פרטי חניה (TM/2)';
const PLACE_PREFIX = '🅿 חניון:', CITY_PREFIX = '🅿 עיר:', TIME_PREFIX = '🅿 שעה:';
export const validParkingTime = (value: string) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
function unpackParkingNotes(notes: string) {
  const lines = notes.split('\n');
  const [header, placeLine, cityLine] = lines;
  const timed = header === TIMED_HEADER;
  const sep = timed ? 4 : 3;
  const defaultValue = { city:'', place:'', time:'', body:notes };
  if ((!timed && header !== PARKING_HEADER) || !placeLine?.startsWith(PLACE_PREFIX) || !cityLine?.startsWith(CITY_PREFIX) || (lines[sep] !== '' && lines[sep] !== undefined)) return defaultValue;
  if (timed && !lines[3]?.startsWith(TIME_PREFIX)) return defaultValue;
  const place = placeLine.slice(PLACE_PREFIX.length).trim(), city = cityLine.slice(CITY_PREFIX.length).trim();
  const time = timed ? lines[3].slice(TIME_PREFIX.length).trim() : '';
  if (city.length > 120 || place.length > 120 || (timed && !validParkingTime(time))) return defaultValue;
  return { city, place, time, body:lines.slice(sep+1).join('\n') };
}
export function parkingMetaOf(record: { notes: string }): { city: string; place: string } {
  const {city, place} = unpackParkingNotes(record.notes);
  return {city, place};
}
export function parkingTimeOf(record: {notes:string}): string { return unpackParkingNotes(record.notes).time; }
export function parkingNotesBody(notes: string): string { return unpackParkingNotes(notes).body; }
export function composeParkingNotes(notes: string, city: string, place: string, time = ''): string {
  const singleLine = (value: string) => value.replace(/[\r\n]+/g, ' ').trim();
  const locality = singleLine(city), lot = singleLine(place), timed = validParkingTime(time);
  if (!locality && !lot && !timed && ![PARKING_HEADER,TIMED_HEADER].some(header=>notes.startsWith(header+'\n'))) return notes;
  return [timed ? TIMED_HEADER : PARKING_HEADER, lot ? `${PLACE_PREFIX} ${lot}` : PLACE_PREFIX,
    locality ? `${CITY_PREFIX} ${locality}` : CITY_PREFIX, ...(timed ? [`${TIME_PREFIX} ${time}`] : []), ...(notes ? ['', notes] : [])].join('\n');
}
export interface ParkingPlace { city: string; place: string; count: number; lastDay: string }
export function parkingPlaces(history: readonly VehicleExpense[], city = '', query = ''): ParkingPlace[] {
  const result = new Map<string, ParkingPlace>();
  for (const row of history) {
    const meta = parkingMetaOf(row);
    const place = meta.place, locality = meta.city;
    if (row.category !== 'parking' || !place || (city && normalize(city) !== normalize(locality))) continue;
    if (query && !normalize(place).includes(normalize(query))) continue;
    const key = JSON.stringify([normalize(locality), normalize(place)]);
    const existing = result.get(key);
    if (existing) { existing.count++; if (row.day > existing.lastDay) existing.lastDay = row.day; }
    else result.set(key, { city: locality, place, count: 1, lastDay: row.day });
  }
  return [...result.values()].sort((a,b) => b.count-a.count || b.lastDay.localeCompare(a.lastDay) || a.place.localeCompare(b.place,'he')).slice(0,6);
}
export function parkingCities(history: readonly VehicleExpense[]): string[] {
  const names = new Map<string,string>();
  for (const row of history) { const city = parkingMetaOf(row).city; if (row.category === 'parking' && city) names.set(normalize(city),city); }
  return [...names.values()].sort((a,b)=>a.localeCompare(b,'he'));
}
export interface ParkingGroup { key: string; label: string; count: number; knownCount: number; amount: number; unknown: number }
function grouped(rows: VehicleExpense[], keyFor: (row: VehicleExpense) => [string,string]): ParkingGroup[] {
  const groups = new Map<string,ParkingGroup>();
  for (const row of rows) {
    const [key,label] = keyFor(row);
    const group = groups.get(key) ?? {key,label,count:0,knownCount:0,amount:0,unknown:0};
    group.count++;
    if (row.costAgorot === null) group.unknown++;
    else { group.knownCount++; group.amount += row.costAgorot; }
    groups.set(key,group);
  }
  return [...groups.values()];
}
export function parkingSummary(history: readonly VehicleExpense[], from: string, to: string) {
  const rows = history.filter(row => row.category === 'parking' && !isExcludedRecord(row) && row.day >= from && row.day <= to);
  const rank = (a:ParkingGroup,b:ParkingGroup)=>b.amount-a.amount || b.count-a.count || a.label.localeCompare(b.label,'he');
  return {
    count: rows.length, amount: rows.reduce((sum,row)=>sum+(row.costAgorot??0),0),
    unknown: rows.filter(row=>row.costAgorot===null).length,
    cities: grouped(rows,row=>{const city=parkingMetaOf(row).city;return [normalize(city),city||'עיר לא צוינה'];}).sort(rank),
    places: grouped(rows,row=>{const meta=parkingMetaOf(row);return [JSON.stringify([normalize(meta.city),normalize(meta.place)]),
      [meta.place||'חניון לא צוין',meta.city].filter(Boolean).join(' · ')];}).sort(rank),
    months: grouped(rows,row=>[row.day.slice(0,7),row.day.slice(0,7)]).sort((a,b)=>b.key.localeCompare(a.key)),
  };
}

export interface ParkingReceipt { total: string; day: string; city: string; place: string }
export function receiptFields(value: Partial<ParkingReceipt>): ParkingReceipt {
  const total = typeof value.total === 'string' ? parseNumberInput(value.total.replace(/₪|ILS|NIS/gi,'').trim(),'money').value : NaN;
  const dateText = typeof value.day === 'string' ? value.day.trim() : '';
  const dateParts = /^(\d{1,2})[./](\d{1,2})[./](\d{2}|\d{4})(?:\s+\d{1,2}:\d{2})?$/.exec(dateText);
  const date = parseCivilDay(dateParts ? `${dateParts[1].padStart(2,'0')}/${dateParts[2].padStart(2,'0')}/${dateParts[3]}` : dateText);
  const clean = (v:unknown) => typeof v === 'string' && v.trim().length <= 120 ? v.trim() : '';
  return {
    total: Number.isFinite(total) && total >= 0 && total <= 1000000 && Math.abs(total*100-Math.round(total*100))<1e-7 ? String(total) : '',
    day: date ?? '',
    city: clean(value.city), place: clean(value.place),
  };
}
/** Only explicit labelled totals/dates, not subtotals, VAT, licence numbers or parking durations. */
export function parseParkingReceipt(text: string): ParkingReceipt {
  if (text.length > 100000) throw new Error('הקבלה ארוכה מדי');
  const lines = text.normalize('NFKC').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').split(/\r?\n/).map(s=>s.trim());
  if (lines.some(line=>/חשבונית זיכוי|תעודת זיכוי|credit note/i.test(line))) throw new Error('זהו מסמך זיכוי, לא הוצאת חניה');
  const unique = (labels:string) => {
    const pattern = new RegExp(`^(?:${labels})(?:\\s*[:：]\\s*|\\s+)(.+)$`,'i');
    const values = [...new Set(lines.map(line=>pattern.exec(line)?.[1]?.trim()).filter((v): v is string=>!!v))];
    return values.length === 1 ? values[0] : '';
  };
  return receiptFields({
    total: unique('סה[״"’\']?כ לתשלום|סך הכל לתשלום|סכום לתשלום|סכום ששולם|total paid|amount paid|grand total|total due'),
    day: unique('תאריך|תאריך תשלום|date|payment date'),
    city: unique('עיר|יישוב|city'),
    place: unique('חניון|שם חניון|מגרש חניה|parking lot|car park'),
  });
}
export function possibleParkingDuplicates(history: readonly VehicleExpense[], next: VehicleExpense) {
  if (next.costAgorot === null) return [];
  const target = parkingMetaOf(next);
  return history.filter(row => { const meta = parkingMetaOf(row);
    return row.category==='parking' && row.id!==next.id && row.day===next.day && row.costAgorot===next.costAgorot &&
      (!target.city || !meta.city || normalize(target.city)===normalize(meta.city)) &&
      (!target.place || !meta.place || normalize(target.place)===normalize(meta.place)); });
}
