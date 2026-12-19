import { NavLink, useLocation, useNavigate } from "react-router-dom";
import type { ReactElement } from "react";
import { useVehicleData } from "../context/VehicleDataContext";
import { useData } from "../context/DataContext";
import { isEv } from "../lib/vehicle/v3Fields";
import { int } from "../lib/format";
import { trackUsage } from "../lib/monitoring/usage";
import { NumRun } from "./Fmt";
import { BatteryIcon, ParkingIcon, TabCarIcon, TabHomeIcon, TabInsightsIcon, TabJournalIcon, TabPumpIcon } from "./icons";

const TABS = [
  { to: "/", label: "בית", Icon: TabHomeIcon },
  { to: "/history", label: "יומן", Icon: TabJournalIcon },
  { to: "/stats", label: "תובנות", Icon: TabInsightsIcon },
  { to: "/vehicle", label: "רכב", Icon: TabCarIcon },
];

/** The camera preference is consumed by the existing new-fill-up controller. */
export function TabBar({ canAddFillup }: { canAddFillup: boolean }) {
  const navigate = useNavigate();
  const home = useLocation().pathname === "/";
  const vehicle = useVehicleData();
  const electric = isEv(useData().activeVehicle);
  const action = electric ? "טענתי" : "תדלקתי";
  const EntryIcon = electric ? BatteryIcon : TabPumpIcon;
  const careCount = vehicle.notifications.reminders
    ? vehicle.reminders.filter(row => row.plan.active && ["due", "soon"].includes(row.status)).length : 0;
  const issueCount = vehicle.notifications.issues
    ? vehicle.extra.vehicleIssues.filter(row => row.importance === "important" && row.status !== "resolved").length : 0;

  return <nav aria-label="ניווט ראשי" className="tm-tabbar" data-testid="tab-bar">
    {TABS.slice(0, 2).map(tab => <Tab key={tab.to} {...tab} />)}
    {home && canAddFillup && vehicle.vehicleId ? <button type="button" className="tm-parking-fab" data-testid="parking-fab"
      aria-label="חניתי" onClick={() => { trackUsage("parking_entry_opened"); vehicle.edit({collection:"vehicleExpenses", initialExpense:"parking"}); }}>
      <ParkingIcon size={19} /><span>חניתי</span>
    </button> : null}
    <button type="button" className="tm-refuel-fab" data-testid="refuel-fab"
      aria-label={action} disabled={!canAddFillup} onClick={() => navigate("/fillup/new")}>
      <EntryIcon size={26} /><span>{action}</span>
    </button>
    {TABS.slice(2).map(tab => <Tab key={tab.to} {...tab} badge={tab.to === "/vehicle" ? careCount + issueCount : 0} />)}
  </nav>;
}

function Tab({ to, label, Icon, badge = 0 }: {
  to: string; label: string; Icon: (props: { size?: number }) => ReactElement; badge?: number;
}) {
  return <NavLink to={to} end={to === "/"} className="tm-tab-link" aria-label={`${label}${badge > 0 ? `, ${int(badge)} התראות` : ""}`}
    data-testid={`tab-${to === "/" ? "home" : to.slice(1)}`}>
    <span className="tm-tab-icon-pill"><Icon size={23} />
      {badge > 0 ? <span data-testid="vehicle-alert-count" className="vehicle-alert-count" aria-hidden="true"><NumRun>{int(badge)}</NumRun></span> : null}
    </span>
    <span>{label}</span>
  </NavLink>;
}
