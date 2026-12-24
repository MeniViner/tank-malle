import { Link } from 'react-router-dom';
import type { LedgerRow } from '../../lib/vehicle/derived';
import { vehicleDay, vehicleMoney } from '../../lib/vehicle/format';
import { int, num } from '../../lib/format';
import { unitPrice } from '../../lib/native/carBriefs';
import { useData } from '../../context/DataContext';
import { NumericText } from '../Fmt';
import { ChevronStart, DocumentIcon } from '../icons';

export function TabletEntry({ row, onOpen }: { row: LedgerRow; onOpen: () => void }) {
  const { fillupPriceKnown } = useData();
  const fill = 'pricePerLiter' in row.record ? row.record : null;
  const paid = fill && unitPrice(fill, fillupPriceKnown);
  return <aside className="car-panel entry-preview" aria-label="תצוגה מקדימה של הרשומה" aria-live="polite">
    <header><DocumentIcon size={20}/><span>{fill ? (fill.energyUnit === 'kWh' ? 'קבלת טעינה' : 'קבלת תדלוק') : 'פרטי הרשומה'}</span>
      <time dateTime={row.day}>{vehicleDay(row.day)}</time></header>
    <h2><NumericText>{row.title}</NumericText></h2>
    {row.creatorName?<p>נרשם על ידי {row.creatorName}</p>:null}
    <dl>
      {fill && fill.liters > 0 && <div><dt>כמות</dt><dd><NumericText>{num(fill.liters, 1) + (fill.energyUnit === 'kWh' ? ' קוט״ש' : ' ליטר')}</NumericText></dd></div>}
      {paid && <div><dt>מחיר ליחידה</dt><dd><NumericText>{paid}</NumericText></dd></div>}
      {row.odometer !== null && <div><dt>מד המרחק</dt><dd><NumericText>{int(row.odometer) + ' ק״מ'}</NumericText></dd></div>}
      {row.financial && <div className="entry-sum"><dt>{row.amountAgorot !== null && row.amountAgorot < 0 ? 'החזר' : 'סכום'}</dt>
        <dd><NumericText>{row.amountAgorot === null ? 'לא תועד' : vehicleMoney(row.amountAgorot)}</NumericText></dd></div>}
    </dl>
    <footer><button className="car-action primary" type="button" onClick={onOpen}>{fill ? 'לפתיחת הקבלה' : 'לרשומה המלאה'}<ChevronStart size={17}/></button>
      {fill?.station?.stationId && fill.energyUnit !== 'kWh' && <Link className="car-action" to={'/stations?' + new URLSearchParams({ id: fill.station.stationId })}>לפרטי התחנה</Link>}</footer>
  </aside>;
}
