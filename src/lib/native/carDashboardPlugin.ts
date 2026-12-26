import { registerPlugin } from '@capacitor/core';

export const CarDashboard = registerPlugin<{
  publish(data: {scope: string; dashboard: {schemaVersion: number; scope:string; binding:number; generation:number; asOf:number; metrics:boolean}; remindersByDay: object}): Promise<{shown?: boolean; insightsShown?: boolean; receiptShown?: boolean; vehicleShown?: boolean; draftSaved?: number; quickShown?: number; mapShown?: boolean; navigated?: boolean; entryReminder?: boolean}>;
  entryReminder(data: {scope: string; enabled?: boolean}): Promise<{enabled: boolean}>;
  stops(data: {scope: string}): Promise<{items: unknown}>;
  finishStop(data: {scope: string; id: string}): Promise<void>;
}>('CarDashboard');
