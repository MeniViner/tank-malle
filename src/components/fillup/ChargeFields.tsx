import { Field } from "../Field";
import { Toggle } from "../Segmented";
import { FILLUP_LIMITS, type FieldError } from "../../lib/fillupSerializer";
import { int } from "../../lib/format";

interface ChargeProps {
  kwh: string; total: string; odometer: string; previous: number | null; station: string;
  full: boolean; gap: boolean; errors: Partial<Record<FieldError["field"], string>>; odometerError: string | null;
  onKwh: (value: string) => void; onTotal: (value: string) => void; onOdometer: (value: string) => void;
  onFull: (value: boolean) => void; onGap: (value: boolean) => void; onStation: (value: string) => void;
}

export function ChargeFields(props: ChargeProps) {
  return <section className="charge-fields" aria-label="פרטי הטעינה">
    <Field label="אנרגיה שנוספה" suffix="קוט״ש" hint="הכמות שמופיעה בסיכום הטעינה של העמדה"
      inputMode="decimal" placeholder="0.0" value={props.kwh} onChange={e => props.onKwh(e.target.value)}
      data-testid="fillup-liters" error={props.errors.liters && 'הזינו כמות גדולה מאפס ועד 500 קוט״ש'} />
    <Field label="כמה שילמתם?" suffix="₪" hint="בטעינה ללא תשלום מזינים 0"
      inputMode="decimal" placeholder="0.00" value={props.total} onChange={e => props.onTotal(e.target.value)}
      data-testid="fillup-total" error={props.errors.totalCost ?? (props.errors.pricePerLiter && props.kwh && props.total
        ? 'בדקו את הסכום והכמות שהוזנו' : undefined)} />
    <Field label="מד המרחק בטעינה" suffix="ק״מ" inputMode="numeric"
      placeholder={props.previous === null ? undefined : String(props.previous)} value={props.odometer}
      hint={props.previous !== null ? 'הקריאה הקודמת הייתה ' + int(props.previous) + ' ק״מ' : undefined}
      onChange={e => props.onOdometer(e.target.value)} data-testid="fillup-odometer" error={props.odometerError ?? props.errors.odometer} />
    <div className="v3-toggle-row"><span>הסוללה הגיעה ל־<bdi>100%</bdi><small>משמש למדידת הצריכה בין שתי טעינות מלאות</small></span>
      <Toggle checked={props.full} onChange={props.onFull} ariaLabel="הסוללה הגיעה למאה אחוז" /></div>
    <details className="charge-options"><summary>מיקום ורצף הטעינות</summary>
      <Field label="מיקום הטעינה" placeholder="למשל, העמדה בבית" maxLength={FILLUP_LIMITS.stationNameMax}
        value={props.station} onChange={e => props.onStation(e.target.value)} error={props.errors.station} />
      <div className="v3-toggle-row"><span>חסרה טעינה לפני זו<small>המדידה תתחיל מחדש מהטעינה המלאה הבאה</small></span>
        <Toggle checked={props.gap} onChange={props.onGap} ariaLabel="חסרה טעינה לפני זו" /></div>
    </details>
  </section>;
}
