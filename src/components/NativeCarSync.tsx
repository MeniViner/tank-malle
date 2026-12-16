import { useEffect, useMemo, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useVehicleData } from '../context/VehicleDataContext';
import { useNavigate } from 'react-router-dom';
import { useToast } from '../context/ToastContext';
import { parkedStops } from '../lib/native/parkedStops';
import { useTco } from '../hooks/useTco';
import { isEv } from '../lib/vehicle/v3Fields';
import { carBriefs } from '../lib/native/carBriefs';
import { useStats } from '../hooks/useStats';
import { projectedCostPerKm } from '../lib/tco';
import { num } from '../lib/format';
import { useTankEstimate } from '../hooks/useTankEstimate';
import { carRange, carReceipts, carStations } from '../lib/native/carDashboard';
import { useTripSnapshot } from '../lib/native/trips';
import { measurementEnabled, trackUsage } from '../lib/monitoring/usage';
import { carReminderDays } from '../lib/native/carReminders';
import { CarDashboard } from '../lib/native/carDashboardPlugin';

export function NativeCarSync() {
  const {user,signingOut} = useAuth();
  const data = useData(), vehicle = useVehicleData();
  const scope = user && data.activeVehicle ? user.uid+'/'+data.activeVehicle.id : '';
  const {estimate} = useTankEstimate();
  const stats = useStats();
  const tco = useTco(estimate.mobility.kmPerDay);
  const trips = useTripSnapshot(scope);
  const car = data.activeVehicle;
  const {showToast} = useToast();
  const navigate = useNavigate();
  const lastNotice = useRef('');
  useEffect(()=>{
    if (!scope || signingOut || data.demo || data.accountDeletionPending) return;
    let active=true;
    const check=()=>{if (!document.hidden && location.pathname!=='/drive-stop') void parkedStops(scope).then(rows=>{
      const latest=rows.at(-1);
      if (!active || !latest || lastNotice.current===scope+latest.id) return;
      lastNotice.current=scope+latest.id;
      showToast({tone:'info',title:'יש רישום מהעצירה שממתין להשלמה',undoLabel:'לפתיחה',onUndo:()=>navigate('/drive-stop')});
    }).catch(()=>{});};
    check(); document.addEventListener('visibilitychange',check); window.addEventListener('focus',check);
    return ()=>{active=false;document.removeEventListener('visibilitychange',check);window.removeEventListener('focus',check);};
  },[scope,signingOut,data.demo,data.accountDeletionPending,navigate,showToast]);
  const stations = useMemo(()=>carStations(data.fillups,car?.fuelType ?? '95',data.fillupPriceKnown,vehicle.now),
    [data.fillups,car?.fuelType,data.fillupPriceKnown,vehicle.now]);
  useEffect(()=>{
    if (!Capacitor.isPluginAvailable('CarDashboard') || !scope || !car || !data.ready || signingOut || data.accountDeletionPending || data.demo) return;
    const remindersByDay = vehicle.incomplete ? {} : carReminderDays({
      vehicle: car, care: vehicle.care.data, states: vehicle.extra.notificationStates,
      fillups: data.fillups, observations: data.observations, settings: data.settings,
      today: vehicle.today, nameVehicle: false,
    }, trips.trips, vehicle.now);
    const segment = stats.lastSegment;
    const electric = isEv(car);
    const incomplete = data.loadingFillups || !!data.fillupsError || data.malformedFillups.length > 0;
    const briefs = incomplete || vehicle.incomplete ? null :
      carBriefs(data.fillups, data.fillupPriceKnown, vehicle.now, vehicle.today, electric, car.fuelType, tco);
    const lastResult = !electric && segment && segment.endId === estimate.lastRefuel?.fillupId && !vehicle.incomplete
      ? {at:segment.endDate, text:num(segment.kmPerLiter,1)+' ק״מ לליטר'+(stats.avgKmPerLiter ? ' · ממוצע '+num(stats.avgKmPerLiter,1) : '')} : null;
    const part = (id: string) => tco.parts.find(p => p.id === id)?.value ?? 0;
    const payload = {scope, dashboard:{scope,asOf:vehicle.now, day:vehicle.today,metrics:measurementEnabled(),name:car.nickname || [car.make,car.model].join(' '),
      stations, remindersByDay, electric, briefs, lastResult,
      split: briefs && tco.complete ? [part('fuel'), part('mandatory') + part('coverage'), part('service')] : null,
      perKm: briefs && tco.complete ? projectedCostPerKm(tco.perKm) : null,
      receipts: incomplete ? null : carReceipts(data.fillups, vehicle.now, data.fillupPriceKnown),
      range: electric || incomplete ? null : carRange(estimate,trips.trips)}};
    void CarDashboard.publish(payload).then(events => {
      if (events.entryReminder) trackUsage('car_entry_reminder_shown');
      if (events.shown) trackUsage('car_dashboard_seen');
      if (events.insightsShown) trackUsage('car_insights_seen');
      if (events.receiptShown) trackUsage('car_receipt_seen');
      if (events.vehicleShown) trackUsage('car_vehicle_seen');
      for (let i=0; i<Number(events.quickShown ?? 0); i++) trackUsage('car_quick_seen');
      for (let i=0; i<Number(events.draftSaved ?? 0); i++) trackUsage('car_draft_saved');
      if (events.mapShown) trackUsage('car_station_map_seen');
      if (events.navigated) trackUsage('car_station_navigated');
    }).catch(()=>{});
  },[scope,car,data.ready,data.accountDeletionPending,data.demo,data.loadingFillups,data.fillupsError,data.fillups,data.observations,
    data.settings,signingOut,tco,data.fillupPriceKnown,data.malformedFillups,vehicle.incomplete,vehicle.care.data,vehicle.extra.notificationStates,vehicle.today,vehicle.now,estimate,trips,stations,stats]);
  return null;
}
