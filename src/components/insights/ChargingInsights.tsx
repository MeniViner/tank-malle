import { Link } from "react-router-dom";
import { dayMonthShort, int, num } from "../../lib/format";
import { chargingPrice, type chargingConsumption } from "../../lib/vehicle/charging";
import type { Fillup } from "../../lib/stats";
import { InsightCard } from "./InsightChart";
import { Fact, FactsStrip } from "../FactsStrip";
import { NumericText, NumRun } from "../Fmt";

type Measurement = ReturnType<typeof chargingConsumption>;

export function ChargingConsumption({ measurement, period }: { measurement: Measurement; period: string }) {
  const { segments, per100, km, kwh } = measurement;
  const recent = segments.slice(-5).reverse();
  const peak = Math.max(1, ...recent.map(s => s.litersPer100));
  return <div className="insights-stack" data-powertrain="ev" data-testid="insights-panel-cons">
    <InsightCard label={<NumericText>{'צריכת חשמל · ' + period}</NumericText>}
      title={per100 === null ? "אין מדידה מלאה בתקופה הזו" : <span data-testid="insights-consumption-average">
        <NumRun>{num(per100, 1)}</NumRun> <small>קוט״ש ל־<bdi>100</bdi> ק״מ</small></span>}>
      <p className="insights-note">המדידה כוללת את האנרגיה שסיפקו העמדות בין שתי טעינות שהסתיימו ב־<bdi>100%</bdi>, כולל טעינות חלקיות בדרך.</p>
      {recent.length > 0 && <div className="charge-series"><h3>המדידות האחרונות בתקופה</h3>
        <ol>{recent.map(s => <li key={s.endId}><Link to={'/fillup/' + encodeURIComponent(s.endId)}
          aria-label={'הטעינה שסגרה את המדידה ב־' + dayMonthShort(s.endDate)}>
          <span><NumericText>{dayMonthShort(s.endDate)}</NumericText></span>
          <span className="charge-bar" aria-hidden="true"><i style={{ width: (100 * s.litersPer100 / peak) + '%' }} /></span>
          <bdi>{num(s.litersPer100, 1)}</bdi></Link></li>)}</ol></div>}
      <Link className="insights-text-action" to="/fillup/new">רישום טעינה</Link>
    </InsightCard>
    {per100 !== null && <FactsStrip label="בסיס המדידה">
      <Fact label="מרחק שנמדד" value={int(km)} unit="ק״מ" />
      <Fact label="אנרגיה מהעמדות" value={num(kwh, 1)} unit="קוט״ש" />
    </FactsStrip>}
  </div>;
}

export function ChargingPrices({ fills, period }: { fills: Fillup[]; period: string }) {
  const { priced, paid, kwh, perKwh } = chargingPrice(fills);
  return <div className="insights-stack" data-powertrain="ev" data-testid="insights-panel-price">
    <InsightCard label={<NumericText>{'מחיר החשמל · ' + period}</NumericText>}
      title={perKwh === null ? 'אין מחיר מדוד בתקופה הזו' : <span data-testid="insights-paid-average"><NumRun>{num(perKwh, 2)}</NumRun> <small>₪ לקוט״ש</small></span>}>
      <p className="insights-note">{perKwh === null ? 'רושמים כמה קוט״ש נוספו וכמה שילמתם. גם טעינה בחינם נכנסת לממוצע.' : 'סך התשלומים חלקי האנרגיה שנוספה בעמדות. החישוב כולל טעינות ללא תשלום.'}</p>
      <Link className="insights-text-action" to="/fillup/new">רישום טעינה</Link>
    </InsightCard>
    {priced.length > 0 && <FactsStrip label="בסיס המחיר">
      <Fact label="שולם על טעינות" value={num(paid, 2)} unit="₪" sub={int(priced.length) + ' טעינות עם סכום ידוע'} />
      <Fact label="אנרגיה שנרכשה" value={num(kwh, 1)} unit="קוט״ש" />
    </FactsStrip>}
  </div>;
}
