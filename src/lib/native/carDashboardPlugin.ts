import { registerPlugin } from '@capacitor/core';

export const CarDashboard = registerPlugin<{
  publish(data: {scope: string; dashboard: object}): Promise<{shown?: boolean; navigated?: boolean}>;
  stops(data: {scope: string}): Promise<{items: unknown}>;
  finishStop(data: {scope: string; id: string}): Promise<void>;
}>('CarDashboard');
