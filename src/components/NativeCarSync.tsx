import { useEffect, useMemo, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useVehicleData } from '../context/VehicleDataContext';
import { useNavigate } from 'react-router-dom';
import { useToast } from '../context/ToastContext';
import { parkedStops } from '../lib/native/parkedStops';
import { isEv } from '../lib/vehicle/v3Fields';
import { useTankEstimate } from '../hooks/useTankEstimate';
import { carRange, carStations } from '../lib/native/carDashboard';
import { useTripSnapshot } from '../lib/native/trips';
import { measurementEnabled, trackUsage } from '../lib/monitoring/usage';
import { carReminderDays } from '../lib/native/carReminders';
import { CarDashboard } from '../lib/native/carDashboardPlugin';

let publication = 0;

export function NativeCarSync() {
  const {user,signingOut} = useAuth();
  const data = useData(), vehicle = useVehicleData();
  const scope = user && data.activeVehicle && !data.activeVehicle.sharedAccess ? user.uid+'/'+data.activeVehicle.id : '';
  const {estimate} = useTankEstimate();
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
  const stations = useMemo(()=>trips.privateFuel ? carStations(data.fillups,car?.fuelType ?? '95',data.fillupPriceKnown,vehicle.now) : [],
    [data.fillups,car?.fuelType,data.fillupPriceKnown,vehicle.now,trips.privateFuel]);
  useEffect(()=>{
    if (!trips.binding || trips.fictional || !Capacitor.isPluginAvailable('CarDashboard') || !scope || !car || !data.ready || signingOut || data.accountDeletionPending || data.demo) return;
    const remindersByDay = vehicle.incomplete ? {} : carReminderDays({
      vehicle: car, care: vehicle.care.data, states: vehicle.extra.notificationStates,
      fillups: data.fillups, observations: data.observations, settings: data.settings,
      today: vehicle.today, nameVehicle: false,
    }, trips.trips, vehicle.now);
    const electric = isEv(car);
    const incomplete = data.loadingFillups || !!data.fillupsError || data.malformedFillups.length > 0;
    const allowed = trips.privateFuel && !data.sharedOwnerVehicleIds?.has(car.id);
    const payload = {scope, dashboard:{schemaVersion:2,scope,binding:trips.binding,
      generation:++publication,asOf:vehicle.now,metrics:measurementEnabled(),
      ...(allowed ? {electric,stations:electric || incomplete ? [] : stations,
        range:electric || incomplete ? null : carRange(estimate,trips.trips)} : {})},
      // Existing phone notifications stay separate from the projection cache.
      remindersByDay};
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
  },[scope,car,data.sharedOwnerVehicleIds,data.ready,data.accountDeletionPending,data.demo,data.loadingFillups,data.fillupsError,data.fillups,data.observations,
    data.settings,signingOut,data.fillupPriceKnown,data.malformedFillups,vehicle.incomplete,vehicle.care.data,vehicle.extra.notificationStates,vehicle.today,vehicle.now,estimate,trips,stations]);
  return null;
}
