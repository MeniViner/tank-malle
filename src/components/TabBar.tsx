import { NavLink, useNavigate } from "react-router-dom";
import { useRef, useState, type CSSProperties, type ReactElement } from "react";
import { useVehicleData } from "../context/VehicleDataContext";
import { useData } from "../context/DataContext";
import { isEv } from "../lib/vehicle/v3Fields";
import { int } from "../lib/format";
import { trackUsage } from "../lib/monitoring/usage";
import { NumRun } from "./Fmt";
import { PinIcon, BatteryIcon, ParkingIcon, TabCarIcon, TabHomeIcon, TabInsightsIcon, TabJournalIcon, TabPumpIcon } from "./icons";

const TABS = [
  { to: "/", label: "בית", Icon: TabHomeIcon },
  { to: "/history", label: "יומן", Icon: TabJournalIcon },
  { to: "/stats", label: "תובנות", Icon: TabInsightsIcon },
  { to: "/vehicle", label: "רכב", Icon: TabCarIcon },
];

/** The camera preference is consumed by the existing new-fill-up controller. */
export function TabBar({ canAddFillup, tablet }: { canAddFillup: boolean; tablet?: boolean }) {
  const navigate = useNavigate();
  const vehicle = useVehicleData();
  const electric = isEv(useData().activeVehicle);
  const action = electric ? "טענתי" : "תדלקתי";
  const EntryIcon = electric ? BatteryIcon : TabPumpIcon;
  // The app shell only mounts this tab bar on its primary destinations.
  const shared = canAddFillup && Boolean(vehicle.vehicleId);
  const [selected, setSelected] = useState<"refuel" | "parking">("refuel");
  const parking = shared && selected === "parking";
  const [drag, setDrag] = useState<number | null>(null);
  const press = useRef<{x:number; y:number; id:number} | null>(null);
  const progress = drag ?? Number(parking);
  const swiped = useRef(false);
  const careCount = vehicle.notifications.reminders
    ? vehicle.reminders.filter(row => row.plan.active && ["due", "soon"].includes(row.status)).length : 0;
  const issueCount = vehicle.notifications.issues
    ? vehicle.extra.vehicleIssues.filter(row => row.importance === "important" && row.status !== "resolved").length : 0;

  return <nav aria-label="ניווט ראשי" className="tm-tabbar" data-testid="tab-bar">
    {TABS.slice(0, 2).map(tab => <Tab key={tab.to} {...tab} />)}
    {tablet && <Tab to="/stations" label="תחנות" Icon={PinIcon} />}
    {shared ? <div className="tm-entry-slot" data-testid="entry-switcher" data-selected={parking ? "parking" : "refuel"}
      data-dragging={drag !== null || undefined} style={{"--entry-progress":progress} as CSSProperties}>
      <button type="button" className={`tm-refuel-fab${parking ? " tm-entry-parking" : ""}`}
        data-testid={parking ? "parking-fab" : "refuel-fab"} aria-label={parking ? "חניתי" : action}
        onKeyDown={event => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault(); setSelected(event.key === "ArrowLeft" ? "parking" : "refuel");
        }}
        onPointerDown={event => {
          if (!event.isPrimary || event.button !== 0) return;
          press.current = {x:event.clientX,y:event.clientY,id:event.pointerId}; swiped.current = false;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={event => {
          const start = press.current;
          if (!start || start.id !== event.pointerId) return;
          const dx = event.clientX-start.x, dy = event.clientY-start.y;
          if (Math.abs(dx) < 5 || Math.abs(dx) < 1.5*Math.abs(dy)) return;
          swiped.current = true;
          setDrag(Math.max(0,Math.min(1,Number(parking)-dx/72)));
        }}
        onLostPointerCapture={event => {
          if (press.current?.id === event.pointerId) { press.current = null; setDrag(null); }
        }}
        onPointerCancel={event => {
          if (press.current?.id === event.pointerId) { press.current = null; setDrag(null); }
        }}
        onPointerUp={event => {
          const start = press.current;
          if (!start || start.id !== event.pointerId) return;
          press.current = null; setDrag(null);
          const dx = event.clientX-start.x, dy = event.clientY-start.y;
          if (Math.abs(dx) < 25 || Math.abs(dx) < 1.5*Math.abs(dy)) return;
          swiped.current = true;
          setSelected(dx < 0 ? "parking" : "refuel");
        }}
        onClick={event => {
          if (event.detail && swiped.current) { swiped.current = false; return; }
          if (parking) {
            trackUsage("parking_entry_opened");
            vehicle.edit({collection:"vehicleExpenses", initialExpense:"parking"});
          } else navigate("/fillup/new");
        }}>
        <span className="tm-entry-deck" aria-hidden="true">
          <span className="tm-entry-face tm-entry-face-refuel"><EntryIcon size={26}/><span>{action}</span></span>
          <span className="tm-entry-face tm-entry-face-parking"><ParkingIcon size={26}/><span>חניתי</span></span>
        </span>
      </button>
      <div className="tm-entry-pager">
        <div className="tm-entry-dots" data-testid="entry-dots" role="group" aria-label="בחירת פעולה מהירה">
          <button type="button" aria-label={`הצגת ${action}`} aria-pressed={!parking} onClick={() => setSelected("refuel")}><span /></button>
          <button type="button" aria-label="הצגת חניתי" aria-pressed={parking} onClick={() => setSelected("parking")}><span /></button>
        </div>
        <button type="button" className="tm-entry-swap" data-testid="entry-swap"
          aria-label={`מעבר ל${parking ? action : "חניתי"}`} onClick={() => setSelected(current => current === "parking" ? "refuel" : "parking")}>
          <svg width="20" height="14" viewBox="0 0 22 16" aria-hidden="true">
            <g><path className="tm-entry-arrow-top" d="M3.5 7.4C4.2 5 5.9 3.6 8.9 3.6h6.2V.9l6.3 4.6-6.3 4.6V7.4Z"/>
            <path className="tm-entry-arrow-bottom" d="M18.5 8.6c-.7 2.4-2.4 3.8-5.4 3.8H6.9v2.7L.6 10.5l6.3-4.6v2.7Z"/></g>
          </svg>
        </button>
      </div>
    </div> : <button type="button" className="tm-refuel-fab" data-testid="refuel-fab"
      aria-label={action} disabled={!canAddFillup} onClick={() => navigate("/fillup/new")}>
      <EntryIcon size={26} /><span>{action}</span>
    </button>}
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
