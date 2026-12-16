import type { ReceiptState } from '../receipt';
import type { Origins, Origin } from './sampleStats';

// The receipt calculator owns authored status, including after station/date changes.
export function savedOrigins(receipt:ReceiptState,known:Partial<Origins>,fallback:Origin):Origins {
  const owns=(key:ReceiptState['authored'][number])=>receipt.authored.includes(key);
  return {
    total:owns('totalCost')?known.total??fallback:'derived',
    liters:owns('liters')?known.liters??fallback:'derived',
    price:owns('pricePerLiter')?known.price??fallback:owns('liters')&&owns('totalCost')?'derived':'suggested',
    odometer:known.odometer??fallback,
  };
}
