import { heMonthName, shekel } from '../format';
import type { LedgerRow } from '../vehicle/derived';
import { financialTotals } from '../vehicle/financial';
import { countsTowardOwnership } from '../vehicle/ownership';

export function previousCalendarMonth(today: string): string {
  const [year, month] = today.split('-').map(Number);
  return new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
}

export function recapInvitation(month: string) {
  const name = heMonthName(Number(month.slice(5)));
  return {
    id: `month:${month}`, title: `כמה עלה לך הרכב ב${name}?`,
    body: `סיכום ${name} מוכן. אפשר לפתוח ולראות לאן הלך הכסף.`,
    to: `/stats?tab=spend&month=${month}`,
  };
}

export function monthlyRecap(ledger: readonly LedgerRow[], month: string, ev: boolean) {
  const rows = ledger.filter(row => row.financial && row.day.slice(0, 7) === month && countsTowardOwnership(row));
  if (!rows.length) return null;
  const { fuel, maintenance, other, refunds, total, unknown } = financialTotals(rows);
  const invitation = recapInvitation(month);
  if (unknown) return { ...invitation,
    body: unknown === rows.length ? 'יש רישומים לחודש הזה, אבל עדיין חסרים בהם סכומים.'
      : `ברישומים עם סכום תועדו ${shekel(total / 100)} נטו. הסיכום עדיין חלקי.`,
    insight: null };
  const categories = [
    { name: ev ? 'חשמל' : 'דלק', amount: fuel },
    { name: 'טיפולים ותיקונים', amount: maintenance },
    { name: 'הוצאות אחרות', amount: other },
  ].filter(part => part.amount > 0).sort((a, b) => b.amount - a.amount);
  const largest = categories[0];
  const insight = largest && largest.amount !== categories[1]?.amount
    ? `${categories.length > 1 ? 'הסעיף הגדול החודש' : 'כל ההוצאות שתועדו החודש'} · ${largest.name}, ${shekel(largest.amount / 100)}.`
    : null;
  return { ...invitation,
    body: refunds > 0 ? `אחרי ההחזרים נרשמו ${shekel(total / 100)} נטו. לפירוט החודש` : `נרשמו הוצאות של ${shekel(total / 100)}. לפירוט החודש`,
    insight };
}
