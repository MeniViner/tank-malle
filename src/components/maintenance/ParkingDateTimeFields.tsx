import { useId, useState } from 'react';
import { formatCivilDay, parseCivilDay } from '../../lib/civilDate';
import { localDay } from '../../lib/maintenance/model';
import { validParkingTime } from '../../lib/maintenance/parking';
import { Button } from '../Button';
import { Sheet } from '../Sheet';
import { CalendarIcon, ClockIcon } from '../icons';

const digits = (length: number) => Array.from({length},(_,i)=>String(i).padStart(2,'0'));
const hours=digits(24),minutes=digits(60);

export function ParkingDateTimeFields({day,time,onDay,onTime}:{day:string;time:string;onDay:(v:string)=>void;onTime:(v:string)=>void}) {
  const [pickTime,setPickTime]=useState(false);
  const dayId=useId(),timeId=useId();
  const iso= parseCivilDay(day) || '';
  const short=iso ? formatCivilDay(iso).replace(/\d{4}$/,year=>year.slice(2)) : '';
  const openDate=(element:HTMLInputElement)=>{try{element.showPicker?.();}catch{/* Browser falls back to its native input. */}};
  return <div className="care-parking-pair care-parking-datetime" data-testid="parking-datetime">
    <div className="care-parking-temporal-field">
      <label htmlFor={dayId}>תאריך</label>
      <div className="care-parking-temporal-control" data-testid="parking-date-control">
        <span className="care-parking-temporal-icon"><CalendarIcon size={18} aria-hidden="true"/></span>
        <bdi className="care-parking-temporal-value" data-testid="parking-short-date">{short || 'בחירה'}</bdi>
        <input id={dayId} type="date" className="care-parking-date-native" data-testid="care-day" required value={iso}
          min="1900-01-01" max={localDay()} aria-label="תאריך החניה" onClick={e=>openDate(e.currentTarget)}
          onKeyDown={e=>{if((e.key==='Enter'||e.key===' ')&&typeof e.currentTarget.showPicker==='function'){e.preventDefault();openDate(e.currentTarget);}}}
          onChange={e=>onDay(e.target.value?formatCivilDay(e.target.value):'')}/>
      </div>
    </div>
    <div className="care-parking-temporal-field">
      <span id={timeId}>שעה</span>
      <button type="button" className="care-parking-temporal-control" data-testid="parking-time" aria-labelledby={timeId} aria-haspopup="dialog" onClick={()=>setPickTime(true)}>
        <span className="care-parking-temporal-icon"><ClockIcon size={18} aria-hidden="true"/></span>
        <bdi className="care-parking-temporal-value">{validParkingTime(time)?time:'בחירה'}</bdi>
      </button>
    </div>
    {pickTime?<ParkingTimePicker initial={time} onClose={()=>setPickTime(false)} onApply={value=>{onTime(value);setPickTime(false);}}/>:null}
  </div>;
}

function ParkingTimePicker({initial,onApply,onClose}:{initial:string;onApply:(value:string)=>void;onClose:()=>void}) {
  const [hoursValue,setHours] = useState(()=>validParkingTime(initial)?initial.slice(0,2):'00');
  const [minutesValue,setMinutes] = useState(()=>validParkingTime(initial)?initial.slice(3):'00');
  return <Sheet open title="שעת החניה" onClose={onClose}>
    <div className="care-parking-time-picker">
      <label>שעה<select aria-label="שעות" value={hoursValue} onChange={e=>setHours(e.target.value)}>{hours.map(hour=><option key={hour}>{hour}</option>)}</select></label>
      <label>דקות<select aria-label="דקות" value={minutesValue} onChange={e=>setMinutes(e.target.value)}>{minutes.map(minute=><option key={minute}>{minute}</option>)}</select></label>
    </div>
    <Button full onClick={()=>onApply(`${hoursValue}:${minutesValue}`)}>בחירת שעה</Button>
    {initial?<Button full variant="ghost" onClick={()=>onApply('')}>ניקוי שעה</Button>:null}
  </Sheet>;
}
