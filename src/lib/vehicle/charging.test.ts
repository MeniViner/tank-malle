import { describe, expect, it } from "vitest";
import { fillupFromPayload, serializeFillup } from "../fillupSerializer";
import type { Fillup } from "../stats";
import type { DateRange } from "../periods";
import { chargingConsumption, chargingPrice } from "./charging";

function charge(date: number, odometer: number, kwh: number, partial = false): Fillup {
  return { id: String(date), date, odometer, liters: kwh, pricePerLiter: 2, totalCost: kwh * 2, energyUnit: "kWh", isFullTank: !partial };
}
const first = charge(1, 1000, 70);
const partial = charge(2, 1100, 12, true);
const end = charge(3, 1250, 28);
const next = charge(4, 1350, 20);
describe("electric charging measurements", () => {
  it("weights energy by measured distance and selects intervals by their closing date", () => {
    const range = { key: "all", from: 3, to: 4, label: "", compactLabel: "" } satisfies DateRange;
    expect(chargingConsumption([next, end, first, partial], range)).toMatchObject({ km: 350, kwh: 60, per100: 6000 / 350 });
  });
  it("never bridges unknown quantities, continuity breaks, or an odometer reset", () => {
    expect(chargingConsumption([first, { ...partial, energyUnit: undefined }, end, next])).toMatchObject({ km: 100, kwh: 20 });
    expect(chargingConsumption([first, { ...partial, continuityBreakBefore: true }, end]).per100).toBeNull();
    expect(chargingConsumption([first, charge(2, 850, 15), charge(3, 900, 10)])).toMatchObject({ km: 50, kwh: 10 });
    expect(chargingConsumption([first, charge(2, 1000, 15)]).per100).toBeNull();
  });
  it("includes free charges and excludes unknown costs and unspecified units", () => {
    const free = { ...partial, totalCost: 0 };
    expect(chargingPrice([first, free, { ...end, totalCostUnknown: true }, { ...next, energyUnit: undefined }]).perKwh).toBe(140 / 82);
    expect(chargingPrice([free]).perKwh).toBe(0);
    expect(chargingPrice([]).perKwh).toBeNull();
  });
  it("preserves explicit units through writes, retries and reads, including older records", () => {
    expect(fillupFromPayload(first.id, serializeFillup(first))?.energyUnit).toBe("kWh");
    expect(fillupFromPayload(first.id, serializeFillup({ ...first, energyUnit: undefined }))?.energyUnit).toBeUndefined();
  });
});
