import { collection, getDocsFromServer, limit, orderBy, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { toSampleRow, type ScanSampleRow } from './sampleStats';

export type ScanWindow = { rows: ScanSampleRow[]; dropped: number; truncated: boolean };
export async function readScanWindow(from: number, to: number, maximum: number): Promise<ScanWindow> {
  const snapshot = await getDocsFromServer(query(collection(db, 'scanSamples'), where('createdAt', '>=', from),
    where('createdAt', '<=', to), orderBy('createdAt', 'desc'), limit(maximum + 1)));
  const docs = snapshot.docs.slice(0, maximum);
  const rows = docs.flatMap(d => { try { const row = toSampleRow(d.id, d.data()); return row ? [row] : []; } catch { return []; } });
  return { rows, dropped: docs.length - rows.length, truncated: snapshot.size > maximum };
}
