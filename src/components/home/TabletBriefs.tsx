import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useData } from "../../context/DataContext";
import { useVehicleData } from "../../context/VehicleDataContext";
import { int } from "../../lib/format";
import { trackUsage } from "../../lib/monitoring/usage";
import { carBriefs, type CarBrief } from "../../lib/native/carBriefs";
import { carReceipts } from "../../lib/native/carDashboard";
import type { TcoResult } from "../../lib/tco";
import { readVehicleDocument, VEHICLE_DOC_KEYS, VEHICLE_DOC_TITLES } from "../../lib/vehicle/documents";
import { vehicleDay } from "../../lib/vehicle/format";
import { NumericText } from "../Fmt";
import { CarIcon, ChevronDown, ChevronEnd, ChevronStart, CoinIcon, DocumentIcon, GaugeIcon, PumpIcon,
  SwapIcon, TabInsightsIcon, TabJournalIcon, WarningIcon, WrenchIcon } from "../icons";
import { TcoBlock } from "../TcoBlock";
import { TabletStations } from "./TabletStations";

type Preview = CarBrief & { icon: typeof CarIcon; open: () => void; action: string };

export function TabletBriefs({ tco, electric, level, openTank, openSegment }: {
  tco: TcoResult; electric: boolean; level: number | null; openTank: () => void; openSegment: () => void;
}) {
  const data = useData(), vehicle = useVehicleData(), navigate = useNavigate();
  const [index, setIndex] = useState(0);
  const [browse, setBrowse] = useState(false);
  const car = data.activeVehicle;
  const { fillups, fillupPriceKnown } = data;
  const { today, now } = vehicle;
  const briefs = useMemo(() => carBriefs(fillups, fillupPriceKnown, now, today, electric, car?.fuelType ?? '95', tco),
    [fillups, fillupPriceKnown, now, today, electric, car?.fuelType, tco]);
  const receipt = useMemo(() => carReceipts(fillups, now, fillupPriceKnown)[0], [fillups, now, fillupPriceKnown]);
  const service = vehicle.reminders.filter(item => item.plan.active);
  const openIssues = vehicle.extra.vehicleIssues.filter(item => item.status !== 'resolved');
  const documents = VEHICLE_DOC_KEYS.map(key => readVehicleDocument(car?.docs, key, today));
  const go = (to: string) => () => navigate(to);
  const entry = vehicle.ledger.find(item => item.collection === 'fillups' && item.id === receipt?.id);
  const receiptUrl = entry ? '/history?' + new URLSearchParams({ entry: entry.key, owner: vehicle.uid, vehicle: vehicle.vehicleId }) : '/history';
  const incomplete = vehicle.incomplete || !!data.fillupsError || data.malformedFillups.length > 0;
  const summary = (item: CarBrief) => incomplete ? { title: item.title, value: 'נתונים חלקיים', rows: [] } : item;
  const cards: Preview[] = [
    { ...briefs.ownership, title: 'עלות הרכב', icon: CarIcon, action: 'לפירוט העלויות', open: go('/vehicle?tab=costs') },
    { ...summary(briefs.consumption), icon: TabInsightsIcon, action: 'לניתוח הצריכה', open: go('/stats?tab=cons') },
    { title: electric ? 'טעינה אחרונה' : 'מצב המכל', icon: GaugeIcon,
      value: electric ? receipt?.title ?? 'אין טעינות' : level === null ? 'אין אומדן עדכני' : 'כ־' + int(level * 100) + '%',
      rows: electric ? receipt?.rows.slice(0, 2) ?? [] : [{ title: 'מקור', body: 'לפי הרישומים והנסיעות' }],
      open: electric ? go(receiptUrl) : openTank, action: electric ? 'לפרטי הטעינה' : 'למצב המכל ולטווח הנסיעה' },
    { title: 'קבלה אחרונה', icon: TabJournalIcon, value: receipt?.title ?? 'אין עדיין קבלות',
      rows: receipt?.rows ?? [], open: go(receiptUrl), action: receipt ? 'לפתיחת הקבלה' : 'ליומן הרכב' },
    { ...summary(briefs.spend), icon: CoinIcon, action: 'לפירוט ההוצאות', open: go('/stats?tab=spend') },
    { ...summary(briefs.prices), icon: PumpIcon, action: 'למחירים לאורך זמן', open: go('/stats?tab=price') },
    { ...summary(briefs.distance), icon: CarIcon, action: 'למדידות ביומן', open: go('/history') },
    { title: 'טיפולים ותזכורות', icon: WrenchIcon,
      value: service[0]?.plan.title ?? (incomplete ? 'נתונים חלקיים' : 'אין תזכורות פעילות'),
      rows: service.slice(0, 3).map(({plan, due}) => ({title: plan.title, body: [due.day && vehicleDay(due.day),
        due.odometer !== null && int(due.odometer) + ' ק״מ'].filter(Boolean).join(' או ') || 'ללא מועד'})),
      open: go('/vehicle#vehicle-reminders-heading'), action: 'לכל הטיפולים' },
    { ...summary(briefs.segment), icon: GaugeIcon, action: 'לפרטי המדידה', open: electric ? go('/stats?tab=cons') : openSegment },
    { title: 'תקלות פתוחות', icon: WarningIcon, value: incomplete ? 'נתונים חלקיים' : int(openIssues.length),
      rows: openIssues.slice(0, 3).map(item => ({ title: item.title, body: vehicleDay(item.day) })),
      action: 'למעקב תקלות', open: go('/vehicle#vehicle-issues-heading') },
    { ...summary(briefs.compare), icon: SwapIcon, action: 'להשוואה', open: go('/stats?tab=community') },
    { title: 'מסמכי הרכב', icon: DocumentIcon, value: 'רישוי וביטוח', action: 'למסמכי הרכב', open: go('/vehicle#vehicle-documents-heading'),
      rows: documents.map(doc => ({ title: VEHICLE_DOC_TITLES[doc.key], body: doc.due ? vehicleDay(doc.due) : 'אין מועד מתועד' })) },
  ];
  const current = cards[index];
  function select(value: number) {
    setIndex((value + cards.length) % cards.length);
    if (!data.demo) trackUsage('tablet_brief_open');
  }
  const toolbar = <div className="brief-tools">
    <button type="button" aria-expanded={browse} onClick={() => setBrowse(!browse)}>
      {browse ? 'חזרה לבית' : 'כל התקצירים'}<ChevronDown size={16} /></button>
    <div className="brief-pager">
      <button type="button" aria-label="התקציר הקודם" onClick={() => select(index - 1)}><ChevronEnd size={20}/></button>
      <bdi dir="ltr" aria-live="polite">{index + 1} / {cards.length}</bdi>
      <button type="button" aria-label="התקציר הבא" onClick={() => select(index + 1)}><ChevronStart size={20}/></button>
    </div>
  </div>;
  return <div className="tablet-home-overview" data-browse={browse}>
    {browse && <section className="brief-list" aria-label="תקצירי הרכב">{cards.map(({title, icon: Icon}, i) =>
      <button key={i} type="button" aria-pressed={index === i} onClick={() => select(i)}>
        <Icon size={20} /><span>{title}</span>{index === i && <span aria-hidden="true">✓</span>}
      </button>)}</section>}
    {index === 0 && fillups.length ? <TcoBlock tco={tco} toolbar={toolbar} /> :
      <section className="brief-preview" data-testid="tablet-brief">{toolbar}
        <div className="brief-reading" aria-live="polite">
          <h2><current.icon size={20} />{current.title}</h2>
          <strong><NumericText>{current.value}</NumericText></strong>
          {current.rows.map((row, i) => <div key={i}><span><NumericText>{row.title}</NumericText></span><b><NumericText>{row.body}</NumericText></b></div>)}
        </div>
        <button type="button" className="brief-more" onClick={current.open}>{current.action}<ChevronStart size={18}/></button>
      </section>}
    {!browse && <TabletStations electric={electric}/>}
  </div>;
}
