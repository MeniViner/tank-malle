import { registerPlugin } from '@capacitor/core';

export const CarDashboard = registerPlugin<{
  publish(data: {scope: string; dashboard: object}): Promise<{shown?: boolean; insightsShown?: boolean; receiptShown?: boolean; vehicleShown?: boolean; draftSaved?: boolean; quickShown?: boolean; mapShown?: boolean; navigated?: boolean; entryReminder?: boolean}>;
  entryReminder(data: {scope: string; enabled?: boolean}): Promise<{enabled: boolean}>;
  stops(data: {scope: string}): Promise<{items: unknown}>;
  finishStop(data: {scope: string; id: string}): Promise<void>;
}>('CarDashboard');
