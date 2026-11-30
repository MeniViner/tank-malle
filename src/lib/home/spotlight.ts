import { consumption, int, monthYear, shekel } from "../format";
import type { MaintenancePlan } from "../maintenance/model";
import type { OutboxOperation } from "../outbox";
import { type RegulatedPriceConfig } from "../prices/regulated";
import { monthKey, type Stats, type Vehicle } from "../stats";
import { priceSpotlights } from "./priceSpotlight";
import type { LedgerRow, MileageEvidence } from "../vehicle/derived";
import type { Fillup } from "../stats";
import { groupedReminderSpotlights } from "./groupedReminders";
import { paidPriceSpotlight } from "./paidPriceInsight";
import { sustainedConsumptionSpotlight } from "./sustainedConsumption";
import { vehicleDay } from "../vehicle/format";
import { isEv } from "../vehicle/v3Fields";

export interface SpotlightItem {
  id: string;
  tone: "info" | "warn" | "danger" | "better";
  icon: "alert" | "wrench" | "chart" | "coin" | "doc" | "shield" | "road";
  title: string;
  body: string;
  sticky?: boolean;
  /** Dismissing a group also dismisses these individual calendar occurrences. */
  dismisses?: readonly string[];
  target: { kind: "route"; to: string } | { kind: "segment"; endId: string } | { kind: "price" } | { kind: "tank" };
}

export interface ReminderInput {
  plan: MaintenancePlan;
  due: { day?: string | null; odometer: number | null; completed: boolean; needsMileage?: boolean };
  occurrence: string;
}

export interface SpotlightInput {
  now: number;
  today: string;
  vehicle: Vehicle | null;
  units: "kmPerLiter" | "litersPer100";
  stats: Stats;
  ledger: readonly LedgerRow[];
  outbox: readonly Pick<OutboxOperation, "status">[];
  storageUnknown: boolean;
  reminders: readonly ReminderInput[];
  mileage: (MileageEvidence & { ambiguous: boolean }) | null;
  prices: RegulatedPriceConfig | null;
  /** Known unreadable records must not turn a partial history into a record claim. */
  historyComplete?: boolean;
  /** Stage 5 supplies typed document occurrences at their reserved priority. */
  documents?: readonly SpotlightItem[];
  ownerId?: string | null;
  fillups?: readonly Fillup[];
  dismissedIds?: readonly string[];
  /** The next planned trip when the tank forecast says it pulls the refuel earlier (`tripPullsForward`). */
  trip?: PlannedTripWarning | null;
}

export interface PlannedTripWarning {
  planId: string;
  /** Civil day of the trip, "YYYY-MM-DD". */
  day: string;
  distanceKm: number;
  rangeToReserveKm: number | null;
}

/** Design v3 §2.3: "כדאי לתדלק לפני הנסיעה", from the existing tank forecast only. */
export function plannedTripSpotlight(trip: PlannedTripWarning): SpotlightItem {
  const range = trip.rangeToReserveKm !== null && Number.isFinite(trip.rangeToReserveKm) && trip.rangeToReserveKm > 0
    ? ` · יש כ-${int(trip.rangeToReserveKm)} ק״מ עד לרזרבה` : "";
  return { id: `trip:${trip.planId}:${trip.day}`, tone: "warn", icon: "road",
    title: "כדאי לתדלק לפני הנסיעה",
    body: `${int(trip.distanceKm)} ק״מ ב-${vehicleDay(trip.day)}${range}`,
    target: { kind: "tank" },
  };
}

export function deriveSpotlight(input: SpotlightInput): SpotlightItem[] {
  const { now, today, vehicle, units, stats, ledger, outbox, storageUnknown, reminders, mileage, prices } = input;
  const items: SpotlightItem[] = [];
  const attention = outbox.filter(op => op.status !== "pending");
  if (storageUnknown || attention.length) items.push({
    id: "writes-attention", tone: "danger", icon: "alert", sticky: true,
    title: storageUnknown ? "שמירות דורשות בדיקה" : attention.length === 1 ? "שמירה אחת דורשת בדיקה" : `${int(attention.length)} שמירות דורשות בדיקה`,
    body: storageUnknown ? "לא ניתן לאמת את תור השמירות במכשיר." : "הפרטים נשמרו במכשיר. אפשר לבדוק ולנסות שוב.",
    target: { kind: "route", to: "/settings/unsynced" },
  });
  if (!vehicle) return items;
  const pricesForVehicle = isEv(vehicle) ? [] : priceSpotlights(prices, vehicle, now);
  const hasUpcomingPrice = pricesForVehicle.some(item => item.id.startsWith("price:95:upcoming:"));
  if (hasUpcomingPrice) items.push(...pricesForVehicle);
  const mileageCards: SpotlightItem[] = [];
  const mileageAge = mileage ? (Date.parse(`${today}T12:00:00Z`) - Date.parse(`${mileage.day}T12:00:00Z`)) / 86_400_000 : Infinity;
  if (mileage && !mileage.ambiguous && mileageAge >= 0 && mileageAge <= 30) {
    for (const reminder of reminders) {
      if (!reminder.plan.active || reminder.due.completed || reminder.due.needsMileage || reminder.due.odometer === null) continue;
      const remaining = reminder.due.odometer - mileage.odometer;
      if (remaining > 500) continue;
      mileageCards.push({ id: reminder.occurrence, tone: "warn", icon: "wrench",
        title: remaining < 0 ? `${reminder.plan.title}: הגיע הזמן` : remaining === 0 ? `${reminder.plan.title}: עכשיו` : `${reminder.plan.title} בעוד ${int(remaining)} ק״מ`,
        body: "לפי הקילומטראז׳ האחרון שנרשם.",
        target: { kind: "route", to: `/vehicle/reminders/${encodeURIComponent(reminder.plan.id)}` },
      });
    }
  }
  items.push(...groupedReminderSpotlights({ vehicle, today, reminders, mileageCards,
    documents: input.documents, dismissedIds: input.dismissedIds }));
  if (input.trip) items.push(plannedTripSpotlight(input.trip));
  // Stage 7 D2: per-litre consumption and price cards are meaningless for an EV recorded in litres.
  const ev = isEv(vehicle);
  const paid = paidPriceSpotlight({ now, ownerId: input.ownerId ?? null, vehicle,
    fillups: input.fillups ?? stats.fillups, prices, historyComplete: input.historyComplete });
  const sustained = sustainedConsumptionSpotlight({ now, stats, units, historyComplete: input.historyComplete });
  if (paid && !ev) items.push(paid);
  if (sustained && !ev) items.push(sustained);
  const last = stats.lastSegment;
  if (!ev && input.historyComplete !== false && last && stats.segments.length >= 3 && !stats.anomalies.some(anomaly => anomaly.fillupId === last.endId)
      && stats.segments.every(segment => segment.endId === last.endId || segment.kmPerLiter < last.kmPerLiter)) {
    const shown = consumption(last.kmPerLiter, units);
    items.push({ id: `best:${last.startId}:${last.endId}:${last.kmPerLiter}`, tone: "better", icon: "chart",
      title: "שיא אישי בצריכה", body: `${shown.value} ${shown.unit} במקטע האחרון. הכי חסכוני עד היום.`,
      target: { kind: "segment", endId: last.endId },
    });
  }
  const date = new Date(now);
  const previousDate = new Date(date.getFullYear(), date.getMonth(), 0, 23, 59, 59, 999);
  const previousMonth = monthKey(+previousDate);
  if (!hasUpcomingPrice) items.push(...pricesForVehicle);
  if (input.historyComplete !== false && date.getDate() <= 7) {
    const rows = ledger.filter(row => row.day.startsWith(previousMonth) && row.financial);
    const fuel = rows.filter(row => row.kind === "fuel"), services = rows.filter(row => row.kind === "service");
    if (fuel.length) {
      const energy = ev ? "חשמל" : "דלק";
      const fuelText = fuel.some(row => row.amountAgorot === null) ? `סכום ה${energy} חלקי` : `${shekel(fuel.reduce((sum, row) => sum + row.amountAgorot!, 0) / 100)} ${energy}`;
      const serviceText = !services.length ? "" : services.some(row => row.amountAgorot === null)
        ? " · עלות הטיפולים חלקית" : ` · ${shekel(services.reduce((sum, row) => sum + row.amountAgorot!, 0) / 100)} טיפולים`;
      items.push({ id: `month:${previousMonth}`, tone: "info", icon: "chart", title: `${monthYear(previousMonth)} בסיכום`,
        body: `${fuelText} · ${ev ? fuel.length === 1 ? "טעינה אחת" : `${int(fuel.length)} טעינות` : fuel.length === 1 ? "תדלוק אחד" : `${int(fuel.length)} תדלוקים`}${serviceText}`,
        target: { kind: "route", to: `/stats?tab=spend&month=${previousMonth}` },
      });
    }
  }
  return items;
}

export function visibleSpotlight(items: readonly SpotlightItem[], dismissed: ReadonlySet<string>) {
  return items.filter(item => item.sticky || !dismissed.has(item.id)).slice(0, 4);
}

export function readSpotlightDismissals(raw: string | null): string[] {
  try {
    const value: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string" && id.length <= 400).slice(-200) : [];
  } catch { return []; }
}
