import { useLayoutEffect, useRef } from 'react';
import { pinnedHeaders } from '../lib/native/platform';
import { Link } from 'react-router-dom';
import { useData } from '../context/DataContext';
import { useVehicleData } from '../context/VehicleDataContext';
import { FUEL_TYPE_SHORT, int, num, vehicleShort } from '../lib/format';
import { isEv, readBattery, readMotorKw } from '../lib/vehicle/v3Fields';
import { vehicleDay } from '../lib/vehicle/format';
import { Odometer, PlateXL } from './DesignPrimitives';
import { NumericText, NumRun } from './Fmt';

/** The sticky row belongs to the full page. Its one plate follows an empty
 * in-flow slot until it reaches the row, then remains beside the vehicle name. */
function useVehiclePlate(plate: string) {
  const slot = useRef<HTMLDivElement>(null);
  const header = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const bar = header.current, source = slot.current;
    if (!bar || !source) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    const paint = () => {
      frame = 0;
      const box = source.getBoundingClientRect();
      const row = bar.getBoundingClientRect();
      const offset = Math.max(0, box.top + box.height / 2 - row.top - row.height / 2);
      const travel = offset + Math.max(0, window.scrollY);
      // Narrow before crossing the name, including on small phones. The layout
      // slot never resizes, so scroll position does not depend on the animation.
      const remaining = reduced.matches ? Number(window.scrollY < 18) : offset / Math.max(1, travel);
      const size = remaining ** 3;
      const style = bar.style;
      style.setProperty('--plate-y', (remaining ? offset : 0) + 'px');
      style.setProperty('--plate-x', (box.right - row.right) * size + 'px');
      style.setProperty('--plate-width', 102 + (box.width - 102) * size + 'px');
      style.setProperty('--plate-height', 26 + (box.height - 26) * size + 'px');
      style.setProperty('--plate-size', String(size));
      style.setProperty('--name-inset', 110 * Math.min(1, (1 - remaining) * 1.65) + 'px');
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(paint); };
    paint();
    const observer = new ResizeObserver(schedule);
    observer.observe(source);
    observer.observe(bar);
    window.addEventListener('scroll', schedule, { passive: true });
    reduced.addEventListener('change', schedule);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('scroll', schedule);
      reduced.removeEventListener('change', schedule);
    };
  }, [plate]);
  return { slot, header };
}

export function VehicleOverview() {
  const { activeVehicle } = useData();
  const { currentMileage, edit } = useVehicleData();
  const plate = activeVehicle?.plateNumber?.replace(/\D/g, '') ?? '';
  const { header, slot } = useVehiclePlate(plate);
  if (!activeVehicle) return null;
  const name = vehicleShort(activeVehicle) || 'הרכב שלי';
  const update = () => edit({ collection: 'odometerReadings', odometerIntent: 'current' });
  // An EV has no tank or engine: show the battery, range and motor instead (v3 §7.4).
  const battery = readBattery(activeVehicle.battery), motorKw = readMotorKw(activeVehicle.motorKw);
  const meta = (isEv(activeVehicle)
    ? [activeVehicle.year, 'חשמלי', battery?.kwh ? `סוללה ${num(battery.kwh, 1)} kWh` : null, battery?.wltp ? `טווח ${int(battery.wltp)} ק״מ` : null, motorKw ? `${int(motorKw)} kW` : null]
    : [activeVehicle.year, FUEL_TYPE_SHORT[activeVehicle.fuelType],
      activeVehicle.tankLiters ? `מיכל ${activeVehicle.tankLiters} ל׳${activeVehicle.tankLitersSource === 'estimate' ? ' · הערכה' : ''}` : null]).filter(Boolean).join(' · ');
  return <>
    {pinnedHeaders && <header key={plate} ref={header} className="tm-vehicle-topline vehicle-sticky-header">
      {plate && <PlateXL value={plate}/>}
      <span className="tm-home-car-name" title={name}><NumericText>{name}</NumericText></span>
      <Link className="tm-vehicle-chip" to="/settings/vehicles">ניהול רכבים</Link>
    </header>}
    <section className="tm-vehicle-overview" aria-label="הרכב שלי">
      {pinnedHeaders ? (plate && <div ref={slot} className="vehicle-plate-slot" aria-hidden="true"/>) : <>
        <div className="tm-vehicle-topline"><span className="tm-vehicle-eyebrow"><NumericText>{activeVehicle.nickname || 'הרכב שלי'}</NumericText></span><Link className="tm-vehicle-chip" to="/settings/vehicles">ניהול רכבים</Link></div>
        <PlateXL value={activeVehicle.plateNumber ?? ''}/>
      </>}
      <div className="tm-vehicle-heading"><h1><NumericText>{`${activeVehicle.make} ${activeVehicle.model}`.trim() || 'הרכב שלי'}</NumericText></h1><p><NumericText>{meta}</NumericText></p></div>
      <div className="tm-vehicle-odometer">
        <div className="tm-vehicle-topline"><span className="tm-vehicle-eyebrow"><NumericText>{`קילומטראז׳${currentMileage ? ` · ${vehicleDay(currentMileage.day)}` : ''}`}</NumericText></span><button type="button" className="tm-vehicle-chip" onClick={update}>עדכון</button></div>
        <Odometer value={currentMileage?.ambiguous ? null : currentMileage?.odometer ?? null} onClick={update}/>
        {currentMileage?.ambiguous ? <p className="tm-vehicle-note">תועדו <NumRun>{`${int(currentMileage.minimum)}–${int(currentMileage.maximum)}`}</NumRun> ק״מ באותו יום. סדר הקריאות אינו ידוע.</p>
          : !currentMileage ? <p className="tm-vehicle-note">מוסיפים את הקריאה שמופיעה בלוח הקילומטרים.</p> : null}
      </div>
    </section>
  </>;
}
