import { useEffect, useMemo } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useVehicleData } from '../context/VehicleDataContext';
import { useTankEstimate } from '../hooks/useTankEstimate';
import { carRange, carStations } from '../lib/native/carDashboard';
import { useTripSnapshot } from '../lib/native/trips';
import { measurementEnabled, trackUsage } from '../lib/monitoring/usage';
import { pushDigest } from '../lib/push/digest';
const CarDashboard = registerPlugin<{publish(data:{scope:string;dashboard:object}):Promise<{shown?:boolean;navigated?:boolean}>}>('CarDashboard');

export function NativeCarSync() {
  const {user,signingOut} = useAuth();
  const data = useData(), vehicle = useVehicleData();
  const scope = user && data.activeVehicle ? user.uid+'/'+data.activeVehicle.id : '';
  const {estimate} = useTankEstimate();
  const trips = useTripSnapshot(scope);
  const car = data.activeVehicle;
  const stations = useMemo(()=>carStations(data.fillups,car?.fuelType ?? '95',data.fillupPriceKnown,vehicle.now),
    [data.fillups,car?.fuelType,data.fillupPriceKnown,vehicle.now]);
  useEffect(()=>{
    if (!Capacitor.isPluginAvailable('CarDashboard') || !scope || !car || !data.ready || signingOut || data.accountDeletionPending || data.demo) return;
    const reminders = vehicle.incomplete ? [] : pushDigest({vehicle:car,care:vehicle.care.data,states:vehicle.extra.notificationStates,
      fillups:data.fillups,observations:data.observations,settings:data.settings,today:vehicle.today,nameVehicle:false})
      .sort((a,b)=>Number(b.urgent)-Number(a.urgent)).slice(0,3).map(item=>({title:item.title,body:item.body}));
    const payload = {scope, dashboard:{scope,asOf:vehicle.now, day:vehicle.today,metrics:measurementEnabled(),name:car.nickname || [car.make,car.model].join(' '),
      stations,reminders,range: data.loadingFillups || data.fillupsError ? null : carRange(estimate,trips.trips)}};
    void CarDashboard.publish(payload).then(events => {
      if (events.shown) trackUsage('car_dashboard_seen');
      if (events.navigated) trackUsage('car_station_navigated');
    }).catch(()=>{});
  },[scope,car,data.ready,data.accountDeletionPending,data.demo,data.loadingFillups,data.fillupsError,data.fillups,data.observations,
    data.settings,signingOut,vehicle.incomplete,vehicle.care.data,vehicle.extra.notificationStates,vehicle.today,vehicle.now,estimate,trips,stations]);
  return null;
}
