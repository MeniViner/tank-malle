export interface EnergyCopy {
  /** Cost-category / chart-series name: "דלק" or "חשמל". */
  energy: string;
  /** Plural record noun: "תדלוקים" or "טעינות". */
  fills: string;
  /** Purchases of the energy: "רכישות דלק" or "טעינות". */
  purchases: string;
  /** "ב" + plural record noun ("בתדלוקים" / "בטעינות"). */
  inFills: string;
}

export const FUEL_COPY: EnergyCopy = { energy: "דלק", fills: "תדלוקים", purchases: "רכישות דלק", inFills: "בתדלוקים" };
export const EV_COPY: EnergyCopy = { energy: "חשמל", fills: "טעינות", purchases: "טעינות", inFills: "בטעינות" };

export const energyCopy = (ev: boolean): EnergyCopy => ev ? EV_COPY : FUEL_COPY;
