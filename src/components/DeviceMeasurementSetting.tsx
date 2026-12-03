import { useSyncExternalStore } from "react";
import { measurementEnabled, setMeasurement, subscribeMeasurement } from "../lib/monitoring/usage";
import { GroupRow } from "./DesignPrimitives";
import { Toggle } from "./Segmented";

export function DeviceMeasurementSetting() {
  const enabled = useSyncExternalStore(subscribeMeasurement, measurementEnabled, () => false);
  const label = "שיתוף נתוני שימוש מהמכשיר הזה";
  return <div className="tm-group">
    <GroupRow title={label}>
      <Toggle checked={enabled} ariaLabel={label} onChange={setMeasurement} />
    </GroupRow>
  </div>;
}
