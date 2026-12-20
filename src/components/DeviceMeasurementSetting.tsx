import { useSyncExternalStore, type ReactNode } from "react";
import { measurementEnabled, setMeasurement, subscribeMeasurement } from "../lib/monitoring/usage";
import { useToast } from "../context/ToastContext";
import { GroupRow } from "./DesignPrimitives";
import { Toggle } from "./Segmented";

export function DeviceMeasurementSetting({ info }: {info?: ReactNode} = {}) {
  const enabled = useSyncExternalStore(subscribeMeasurement, measurementEnabled, () => false);
  const { showToast } = useToast();
  const label = "שיתוף נתוני שימוש מהמכשיר הזה";
  const row = <GroupRow title={label}>
      {info}
      <Toggle checked={enabled} ariaLabel={label} onChange={next => { if (!setMeasurement(next)) showToast({tone:"error",title:"העדפת המדידה לא נשמרה במכשיר"}); }} />
    </GroupRow>;
  return info ? row : <div className="tm-group">{row}</div>;
}
