import { useMemo } from 'react';
import { parkingSummary, type ParkingGroup } from '../../lib/maintenance/parking';
import type { VehicleExpense } from '../../lib/maintenance/model';
import { int, monthYear } from '../../lib/format';
import { NumericText, NumRun } from '../Fmt';
import { InsightCard, InsightTable, LedgerAmount } from './InsightChart';

export function ParkingInsights({expenses, from, to, incomplete}: {
  expenses: VehicleExpense[]; from: string; to: string; incomplete: boolean;
}) {
  const summary = useMemo(()=>parkingSummary(expenses,from,to),[expenses,from,to]);
  if (!summary.count) return null;
  return <InsightCard label="חניה" title={<>הוצאות חניה <LedgerAmount value={summary.count===summary.unknown?null:summary.amount}/></>}>
    <p className="insights-note" data-testid="parking-insights-summary">
      <NumRun>{int(summary.count)}</NumRun> חניות · נכללות בעלות הרכב
      {summary.unknown ? <> · <NumRun>{int(summary.unknown)}</NumRun> ללא סכום ידוע</>:null}
      {incomplete?' · חלק מהרשומות עדיין אינן זמינות או מאושרות':null}
    </p>
    <ParkingTable rows={summary.cities} heading="לפי עיר" testId="parking-by-city"/>
    <ParkingTable rows={summary.places} heading="לפי חניון" testId="parking-by-place"/>
    <ParkingTable rows={summary.months.map(row=>({...row,label:monthYear(row.key)}))} heading="לפי חודש" testId="parking-by-month"/>
  </InsightCard>;
}
function ParkingTable({rows,heading,testId}:{rows:ParkingGroup[];heading:string;testId:string}) {
  return <><h3 className="insights-detail-title">{heading}</h3>
    <InsightTable testId={testId} caption={`הוצאות חניה ${heading}`}>
      <thead><tr><th scope="col">{heading}</th><th scope="col">חניות</th><th scope="col">סכום ידוע</th></tr></thead>
      <tbody>{rows.map(row=><tr key={row.key}>
        <th scope="row"><NumericText>{row.label}</NumericText>{row.unknown?<small><NumRun>{int(row.unknown)}</NumRun> ללא סכום</small>:null}</th>
        <td><NumRun>{int(row.count)}</NumRun></td><td><LedgerAmount value={row.knownCount?row.amount:null}/></td>
      </tr>)}</tbody>
    </InsightTable>
  </>;
}
