import {describe, expect, it} from 'vitest';
import {parkingReminderCalendar, parkingReminderTime, parseParkingReminder} from './parkingReminder';

describe('parking reminder times and calendar exports',()=>{
  const now = new Date(2026,11,17,15,20,0);
  it('adds whole timer minutes to the current instant and rejects invalid limits',()=>{
    expect(parkingReminderTime('timer','30',now)).toBe(+now + 30*60_000);
    for (const minutes of ['0','1441','-1','1.5','']) expect(parkingReminderTime('timer',minutes,now)).toBeNull();
  });
  it('uses the next device-local clock time without accepting invalid values',()=>{
    expect(parkingReminderTime('clock','15:21',now)).toBe(+new Date(2026,11,17,15,21));
    expect(parkingReminderTime('clock','15:20',now)).toBe(+new Date(2026,11,18,15,20));
    expect(parkingReminderTime('clock','24:00',now)).toBeNull();
  });
  it('stores explicit reached status and exports exactly one immediate calendar alarm without account data',()=>{
    expect(parseParkingReminder(JSON.stringify({id:'example-id',dueAt:+now,reached:false}))).toMatchObject({dueAt:+now,reached:false});
    expect(parseParkingReminder('{')).toBeNull();
    expect(parseParkingReminder(JSON.stringify({id:'example-id',dueAt:'12',reached:false}))).toBeNull();
    expect(parkingReminderCalendar({id:'example-id',dueAt:Date.UTC(2026,11,17,13,20)},now)).toContain('DTSTART:20261217T132000Z\r\n');
    expect(parkingReminderCalendar({id:'example-id',dueAt:+now},now)).toContain('BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:PT0M\r\n');
  });
});
